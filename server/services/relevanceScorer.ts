import OpenAI from 'openai';
import { db } from '../db';
import { sections, bookProjects } from '@shared/schema';
import { eq, inArray } from 'drizzle-orm';

interface RelevanceInput {
  sectionId: string;
  sectionText: string;
  sectionType: string;
  documentTitle: string;
  period?: string;
  location?: string;
}

interface ScoringContext {
  projectKeywords: string[];
  projectContext: string;
  projectTitle: string;
}

interface RelevanceResult {
  sectionId: string;
  score: number; // 1-10 scale
  reasoning: string;
  confidence: 'high' | 'medium' | 'low';
}

export class RelevanceScorer {
  private openai: OpenAI;

  constructor() {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }

  /**
   * Phase 2: GPT-5 Mini Relevance Scoring
   * Score sections based on project context and keywords
   */
  async scoreSections(
    sectionInputs: RelevanceInput[],
    projectId: string,
    threshold: number = 6
  ): Promise<RelevanceResult[]> {
    try {
      console.log(`[RelevanceScorer] Scoring ${sectionInputs.length} sections for project ${projectId}`);
      
      // Get project context
      const project = await db
        .select()
        .from(bookProjects)
        .where(eq(bookProjects.id, projectId))
        .limit(1);

      if (project.length === 0) {
        throw new Error(`Project ${projectId} not found`);
      }

      const context: ScoringContext = {
        projectKeywords: project[0].keywords || [],
        projectContext: project[0].context || '',
        projectTitle: project[0].title
      };

      // Score sections in batches to manage API costs
      const batchSize = 5;
      const results: RelevanceResult[] = [];

      for (let i = 0; i < sectionInputs.length; i += batchSize) {
        const batch = sectionInputs.slice(i, i + batchSize);
        const batchResults = await this.scoreBatch(batch, context);
        results.push(...batchResults);
        
        // Add small delay between batches to avoid rate limits
        if (i + batchSize < sectionInputs.length) {
          await new Promise(resolve => setTimeout(resolve, 500));
        }
      }

      // Update database with scores
      await this.updateSectionScores(results);

      // Filter by threshold
      const relevantSections = results.filter(r => r.score >= threshold);
      console.log(`[RelevanceScorer] ${relevantSections.length}/${results.length} sections above threshold ${threshold}`);

      return results;

    } catch (error) {
      console.error('[RelevanceScorer] Error scoring sections:', error);
      throw error;
    }
  }

  private async scoreBatch(
    batch: RelevanceInput[],
    context: ScoringContext
  ): Promise<RelevanceResult[]> {
    const prompt = this.buildScoringPrompt(batch, context);
    
    console.log(`[RelevanceScorer] Sending batch of ${batch.length} sections to GPT-5 Mini`);

    try {
      const response = await this.openai.chat.completions.create({
        model: process.env.LLM_MODEL_MINI || 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: 'You are an expert at evaluating historical document relevance for community history projects. Score each section based on how relevant it is to the project goals.'
          },
          {
            role: 'user',
            content: prompt
          }
        ],
        temperature: 0.1, // Low temperature for consistent scoring
        max_tokens: 2000
      });

      const responseText = response.choices[0]?.message?.content;
      if (!responseText) {
        throw new Error('No response from GPT-5 Mini');
      }

      return this.parseResults(responseText, batch);

    } catch (error) {
      console.error('[RelevanceScorer] API error:', error);
      // Fallback: assign medium scores to all sections
      return batch.map(section => ({
        sectionId: section.sectionId,
        score: 5,
        reasoning: 'API error occurred, assigned neutral score',
        confidence: 'low' as const
      }));
    }
  }

  private buildScoringPrompt(batch: RelevanceInput[], context: ScoringContext): string {
    const keywordsText = context.projectKeywords.length > 0 
      ? `Keywords: ${context.projectKeywords.join(', ')}`
      : 'No specific keywords provided';

    return `
# Project Context
**Title**: ${context.projectTitle}
**Description**: ${context.projectContext}
**${keywordsText}**

# Task
Score each section below on a scale of 1-10 for relevance to this community history project:
- 1-3: Not relevant (ads, unrelated content, filler)
- 4-6: Potentially relevant (general community info, background)
- 7-8: Relevant (directly related to project themes)
- 9-10: Highly relevant (key stories, important events, named individuals)

For each section, provide:
1. Score (1-10)
2. Brief reasoning (1-2 sentences)
3. Confidence (high/medium/low)

# Sections to Score

${batch.map((section, index) => `
## Section ${index + 1}
**ID**: ${section.sectionId}
**Type**: ${section.sectionType}
**Document**: ${section.documentTitle}
**Period**: ${section.period || 'Unknown'}
**Location**: ${section.location || 'Unknown'}
**Text**: ${section.sectionText.substring(0, 500)}${section.sectionText.length > 500 ? '...' : ''}
`).join('\n')}

# Output Format
For each section, respond in this exact format:
Section [ID]: [Score]/10 - [Reasoning] - Confidence: [high/medium/low]
`;
  }

  private parseResults(responseText: string, batch: RelevanceInput[]): RelevanceResult[] {
    const results: RelevanceResult[] = [];
    const lines = responseText.split('\n').filter(line => line.trim().length > 0);

    for (const line of lines) {
      // Look for pattern: "Section [ID]: [Score]/10 - [Reasoning] - Confidence: [level]"
      const match = line.match(/Section\s+([^:]+):\s*(\d+)\/10\s*-\s*(.+?)\s*-\s*Confidence:\s*(high|medium|low)/i);
      
      if (match) {
        const [, sectionId, scoreStr, reasoning, confidence] = match;
        const score = parseInt(scoreStr, 10);
        
        if (score >= 1 && score <= 10) {
          results.push({
            sectionId: sectionId.trim(),
            score,
            reasoning: reasoning.trim(),
            confidence: confidence.toLowerCase() as 'high' | 'medium' | 'low'
          });
        }
      }
    }

    // For any sections not parsed, assign default scores
    const parsedIds = new Set(results.map(r => r.sectionId));
    for (const section of batch) {
      if (!parsedIds.has(section.sectionId)) {
        results.push({
          sectionId: section.sectionId,
          score: 5,
          reasoning: 'Could not parse AI response, assigned neutral score',
          confidence: 'low'
        });
      }
    }

    return results;
  }

  private async updateSectionScores(results: RelevanceResult[]) {
    const updates = results.map(result => 
      db
        .update(sections)
        .set({ relevance_score: result.score })
        .where(eq(sections.id, result.sectionId))
    );

    await Promise.all(updates);
    console.log(`[RelevanceScorer] Updated ${results.length} section scores in database`);
  }

  /**
   * Get sections above threshold for a document
   */
  async getRelevantSections(docId: string, threshold: number = 6) {
    return db
      .select()
      .from(sections)
      .where(eq(sections.doc_id, docId))
      .then(results => results.filter(section => 
        section.relevance_score !== null && section.relevance_score >= threshold
      ));
  }

  /**
   * Manually set section as selected/unselected
   */
  async setSectionSelected(sectionId: string, selected: boolean) {
    await db
      .update(sections)
      .set({ selected })
      .where(eq(sections.id, sectionId));
    
    console.log(`[RelevanceScorer] Section ${sectionId} ${selected ? 'selected' : 'unselected'}`);
  }
}

export const relevanceScorer = new RelevanceScorer();