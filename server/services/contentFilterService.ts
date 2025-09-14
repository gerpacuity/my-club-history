import { AnthropicService } from './anthropic';
import { db } from '../db';
import { documents, pages, extractions, bookProjects } from '@shared/schema';
import { eq, and, inArray } from 'drizzle-orm';

interface FilterCriteria {
  subject: string;
  context?: string;
  keywords?: string[];
  excludeKeywords?: string[];
}

interface PageContent {
  pageId: string;
  pageNumber: number;
  text: string;
  preFilterScore: number; // 0-100, keyword matching score
}

interface FilteredContent {
  pageId: string;
  pageNumber: number;
  text: string;
  relevanceScore: number; // 1-10 from Claude
  reasoning: string;
  confidence: 'high' | 'medium' | 'low';
  originalLength: number;
  filteredLength: number;
  extractionId?: string; // ID from database after storing
}

interface FilterResponse {
  documentId: string;
  totalPages: number;
  processedPages: number;
  filteredPages: PageContent[];
  results: FilteredContent[];
  tokensUsed: number;
  costEstimate: string;
  preFilterStats: {
    pagesBeforeFilter: number;
    pagesAfterKeywordFilter: number;
    pagesAfterLLMFilter: number;
  };
}

export class ContentFilterService {
  private anthropicService: AnthropicService;

  constructor() {
    this.anthropicService = new AnthropicService();
  }

  /**
   * Filter document content by subject/context using AI analysis
   */
  async filterDocumentContent(
    documentId: string,
    criteria: FilterCriteria,
    projectId?: string
  ): Promise<FilterResponse> {
    try {
      console.log(`[ContentFilterService] Starting content filtering for document ${documentId}`);
      
      // Get document info
      const document = await db
        .select()
        .from(documents)
        .where(eq(documents.id, documentId))
        .limit(1);

      if (document.length === 0) {
        throw new Error(`Document ${documentId} not found`);
      }

      // Get project context if projectId provided
      let projectContext = '';
      if (projectId) {
        // First, try to use projectId directly as bookProject.id
        let project = await db
          .select()
          .from(bookProjects)
          .where(eq(bookProjects.id, projectId))
          .limit(1);
        
        // If not found, try to resolve projectId as submission_id
        if (project.length === 0) {
          const submission = await db
            .select({ book_project_id: submissions.book_project_id })
            .from(submissions)
            .where(eq(submissions.id, projectId))
            .limit(1);
          
          if (submission.length > 0 && submission[0].book_project_id) {
            project = await db
              .select()
              .from(bookProjects)
              .where(eq(bookProjects.id, submission[0].book_project_id))
              .limit(1);
          }
        }
        
        if (project.length > 0) {
          projectContext = project[0].context || '';
          // Merge project keywords with criteria keywords
          const projectKeywords = project[0].keywords || [];
          criteria.keywords = [...(criteria.keywords || []), ...projectKeywords];
          console.log(`[ContentFilterService] Using project context from: ${project[0].title}`);
        }
      }

      // Get all full-document extractions for this document
      const fullDocExtractions = await db
        .select({
          extraction: extractions,
          page: pages
        })
        .from(extractions)
        .leftJoin(pages, and(
          eq(pages.doc_id, extractions.doc_id),
          eq(pages.page_num, extractions.page_number)
        ))
        .where(
          and(
            eq(extractions.doc_id, documentId),
            eq(extractions.extraction_type, 'ocr_full')
          )
        );

      if (fullDocExtractions.length === 0) {
        throw new Error(`No full-document OCR extractions found for document ${documentId}`);
      }

      console.log(`[ContentFilterService] Found ${fullDocExtractions.length} page extractions`);

      // Convert to PageContent format
      const allPages: PageContent[] = fullDocExtractions
        .filter(ext => ext.extraction.text && ext.extraction.text.trim().length > 50) // Skip pages with minimal text
        .map(ext => ({
          pageId: ext.page?.id || `page-${ext.extraction.page_number}`,
          pageNumber: ext.extraction.page_number || 0,
          text: ext.extraction.text || '',
          preFilterScore: 0
        }));

      // Phase 1: Keyword pre-filtering to reduce LLM costs
      const keywordFilteredPages = this.applyKeywordPreFilter(allPages, criteria);
      
      console.log(`[ContentFilterService] Keyword filtering: ${allPages.length} → ${keywordFilteredPages.length} pages`);

      // Phase 2: LLM-based content filtering
      const llmFilteredResults = await this.applyLLMContentFilter(
        keywordFilteredPages, 
        criteria, 
        projectContext,
        document[0]
      );

      // Phase 3: Store filtered results in database
      await this.storeFilteredResults(documentId, llmFilteredResults);

      const response: FilterResponse = {
        documentId,
        totalPages: allPages.length,
        processedPages: keywordFilteredPages.length,
        filteredPages: keywordFilteredPages,
        results: llmFilteredResults,
        tokensUsed: this.estimateTokenUsage(keywordFilteredPages),
        costEstimate: this.calculateCostEstimate(keywordFilteredPages),
        preFilterStats: {
          pagesBeforeFilter: allPages.length,
          pagesAfterKeywordFilter: keywordFilteredPages.length,
          pagesAfterLLMFilter: llmFilteredResults.length
        }
      };

      console.log(`[ContentFilterService] Filtering complete: ${llmFilteredResults.length} relevant sections found`);
      return response;

    } catch (error) {
      console.error('[ContentFilterService] Error filtering document content:', error);
      throw error;
    }
  }

  /**
   * Phase 1: Keyword-based pre-filtering to reduce LLM token usage
   */
  private applyKeywordPreFilter(pages: PageContent[], criteria: FilterCriteria): PageContent[] {
    if (!criteria.keywords || criteria.keywords.length === 0) {
      // No keywords provided, pass all pages to LLM
      return pages.map(page => ({ ...page, preFilterScore: 50 }));
    }

    return pages
      .map(page => {
        const text = page.text.toLowerCase();
        let score = 0;

        // Positive keyword matching
        if (criteria.keywords) {
          const keywordMatches = criteria.keywords.filter(keyword => 
            text.includes(keyword.toLowerCase())
          ).length;
          score += (keywordMatches / criteria.keywords.length) * 70;
        }

        // Subject matching (higher weight)
        if (criteria.subject) {
          const subjectWords = criteria.subject.toLowerCase().split(' ');
          const subjectMatches = subjectWords.filter(word => 
            word.length > 2 && text.includes(word)
          ).length;
          score += (subjectMatches / subjectWords.length) * 30;
        }

        // Negative keyword penalty
        if (criteria.excludeKeywords) {
          const excludeMatches = criteria.excludeKeywords.filter(keyword => 
            text.includes(keyword.toLowerCase())
          ).length;
          score -= excludeMatches * 20;
        }

        return { ...page, preFilterScore: Math.max(0, Math.min(100, score)) };
      })
      .filter(page => page.preFilterScore >= 25) // Only pass pages with reasonable keyword relevance
      .sort((a, b) => b.preFilterScore - a.preFilterScore); // Process highest-scoring pages first
  }

  /**
   * Phase 2: LLM-based intelligent content filtering using Claude
   */
  private async applyLLMContentFilter(
    pages: PageContent[], 
    criteria: FilterCriteria, 
    projectContext: string,
    document: typeof documents.$inferSelect
  ): Promise<FilteredContent[]> {
    
    const prompt = this.buildFilteringPrompt(criteria, projectContext, document);
    const results: FilteredContent[] = [];

    // Process pages in batches to manage API costs and token limits
    const batchSize = 3; // Process 3 pages at a time
    
    for (let i = 0; i < pages.length; i += batchSize) {
      const batch = pages.slice(i, i + batchSize);
      console.log(`[ContentFilterService] Processing batch ${Math.floor(i/batchSize) + 1}/${Math.ceil(pages.length/batchSize)}`);
      
      try {
        const batchPrompt = prompt + this.formatPagesForPrompt(batch);
        const response = await this.callClaudeForFiltering(batchPrompt);
        const batchResults = this.parseFilteringResponse(response, batch);
        results.push(...batchResults);
        
        // Small delay between batches to avoid rate limits
        if (i + batchSize < pages.length) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      } catch (error) {
        console.error(`[ContentFilterService] Error processing batch ${i}-${i+batchSize}:`, error);
        // Continue with next batch rather than failing entire operation
      }
    }

    return results.filter(result => result.relevanceScore >= 6); // Only return relevant content
  }

  private buildFilteringPrompt(
    criteria: FilterCriteria, 
    projectContext: string, 
    document: typeof documents.$inferSelect
  ): string {
    return `# Document Content Filtering Task

You are filtering historical document content to extract only passages relevant to a specific subject for a community history project.

## Project Context
**Document**: ${document.title}
**Period**: ${document.period || 'Unknown'}
**Location**: ${document.location || 'Unknown'}
**Project Context**: ${projectContext}

## Filtering Criteria
**Subject**: ${criteria.subject}
**Additional Context**: ${criteria.context || 'None provided'}
**Keywords**: ${criteria.keywords?.join(', ') || 'None specified'}
${criteria.excludeKeywords ? `**Exclude**: ${criteria.excludeKeywords.join(', ')}` : ''}

## Task Instructions
For each page of text provided, extract ONLY the passages that are directly relevant to the subject "${criteria.subject}". 

**What to include:**
- Direct mentions of the subject or closely related topics
- Names, dates, events, or activities related to the subject
- Contextual information that provides background to the subject
- Stories, anecdotes, or descriptions involving the subject

**What to exclude:**
- Advertisements unrelated to the subject
- General news not connected to the subject
- Administrative notices unrelated to the subject
- Content that only tangentially mentions the subject

For each page, provide:
1. **Relevance Score** (1-10): How relevant the content is to "${criteria.subject}"
2. **Filtered Text**: Only the relevant passages (maintain original wording)
3. **Reasoning**: Brief explanation of why this content is relevant
4. **Confidence**: High/Medium/Low confidence in the relevance assessment

## Output Format
For each page, respond in this exact format:

PAGE [NUMBER]: SCORE [X]/10
CONFIDENCE: [High/Medium/Low]
REASONING: [Brief explanation]
FILTERED_TEXT_START
[Only the relevant extracted text here]
FILTERED_TEXT_END

If a page has no relevant content, respond:
PAGE [NUMBER]: SCORE 0/10 - No relevant content found

## Pages to Analyze:
`;
  }

  private formatPagesForPrompt(pages: PageContent[]): string {
    return pages.map(page => `
--- PAGE ${page.pageNumber} ---
${page.text}
`).join('\n');
  }

  private async callClaudeForFiltering(prompt: string): Promise<string> {
    // Use the existing Anthropic service, but we need to create a mock submission
    // to use the existing infrastructure. This is a bit of a workaround.
    try {
      // Direct call to Anthropic API since we can't easily adapt the existing method
      const Anthropic = require('@anthropic-ai/sdk');
      const anthropic = new Anthropic({
        apiKey: process.env.ANTHROPIC_API_KEY,
      });

      const message = await anthropic.messages.create({
        max_tokens: 8000,
        messages: [{ role: 'user', content: prompt }],
        model: "claude-3-sonnet-20240229", // Use sonnet for better filtering accuracy
      });

      const content = message.content[0];
      if (content.type === 'text') {
        return content.text;
      } else {
        throw new Error('Unexpected response format from Anthropic');
      }
    } catch (error) {
      console.error('[ContentFilterService] Anthropic API error:', error);
      throw new Error(`Failed to filter content: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  private parseFilteringResponse(response: string, pages: PageContent[]): FilteredContent[] {
    const results: FilteredContent[] = [];
    const sections = response.split(/PAGE \d+:/);

    for (let i = 1; i < sections.length; i++) {
      const section = sections[i];
      const pageNumber = pages[i-1]?.pageNumber || i;
      const originalPage = pages.find(p => p.pageNumber === pageNumber);
      
      if (!originalPage) continue;

      try {
        // Extract score
        const scoreMatch = section.match(/SCORE (\d+)\/10/);
        const score = scoreMatch ? parseInt(scoreMatch[1], 10) : 0;

        if (score === 0) {
          continue; // Skip pages with no relevant content
        }

        // Extract confidence
        const confidenceMatch = section.match(/CONFIDENCE: (High|Medium|Low)/i);
        const confidence = (confidenceMatch?.[1]?.toLowerCase() || 'medium') as 'high' | 'medium' | 'low';

        // Extract reasoning
        const reasoningMatch = section.match(/REASONING: (.+?)(?:\n|FILTERED_TEXT_START|$)/);
        const reasoning = reasoningMatch?.[1]?.trim() || 'No reasoning provided';

        // Extract filtered text
        const textMatch = section.match(/FILTERED_TEXT_START\s*([\s\S]*?)\s*FILTERED_TEXT_END/);
        const filteredText = textMatch?.[1]?.trim() || '';

        if (filteredText && score >= 6) {
          results.push({
            pageId: originalPage.pageId,
            pageNumber: pageNumber,
            text: filteredText,
            relevanceScore: score,
            reasoning: reasoning,
            confidence: confidence,
            originalLength: originalPage.text.length,
            filteredLength: filteredText.length
          });
        }

      } catch (error) {
        console.error(`[ContentFilterService] Error parsing response for page ${pageNumber}:`, error);
      }
    }

    return results;
  }

  /**
   * Store filtered results in the extractions table and update results with extractionIds
   */
  private async storeFilteredResults(documentId: string, results: FilteredContent[]): Promise<void> {
    if (results.length === 0) return;

    const insertData = results.map(result => ({
      doc_id: documentId,
      page_number: result.pageNumber,
      ocr_provider: 'claude-content-filter',
      text: result.text,
      confidence: `${result.relevanceScore}/10 (${result.confidence})`,
      tokens_used: Math.ceil(result.text.length / 4), // Rough token estimate
      extraction_type: 'subject_filtered'
    }));

    const insertedExtractions = await db.insert(extractions).values(insertData).returning();
    
    // Update results with extractionIds
    insertedExtractions.forEach((extraction, index) => {
      if (results[index]) {
        results[index].extractionId = extraction.id;
      }
    });

    console.log(`[ContentFilterService] Stored ${insertData.length} filtered extractions in database`);
  }

  private estimateTokenUsage(pages: PageContent[]): number {
    const totalChars = pages.reduce((sum, page) => sum + page.text.length, 0);
    return Math.ceil(totalChars / 4); // Rough estimate: 4 chars per token
  }

  private calculateCostEstimate(pages: PageContent[]): string {
    const tokens = this.estimateTokenUsage(pages);
    const costPerMToken = 3.00; // Claude Sonnet pricing per million tokens (approximate)
    const estimatedCost = (tokens / 1000000) * costPerMToken;
    return `$${estimatedCost.toFixed(4)}`;
  }

  /**
   * Get previously filtered content for a document
   */
  async getFilteredContent(documentId: string): Promise<FilteredContent[]> {
    const filteredExtractions = await db
      .select()
      .from(extractions)
      .where(
        and(
          eq(extractions.doc_id, documentId),
          eq(extractions.extraction_type, 'subject_filtered')
        )
      );

    return filteredExtractions.map(extraction => ({
      pageId: `page-${extraction.page_number}`,
      pageNumber: extraction.page_number || 0,
      text: extraction.text || '',
      relevanceScore: this.parseScoreFromConfidence(extraction.confidence),
      reasoning: 'Stored from previous filtering',
      confidence: this.parseConfidenceFromString(extraction.confidence),
      originalLength: 0, // Not stored
      filteredLength: extraction.text?.length || 0
    }));
  }

  private parseScoreFromConfidence(confidenceStr: string | null): number {
    if (!confidenceStr) return 6;
    const match = confidenceStr.match(/(\d+)\/10/);
    return match ? parseInt(match[1], 10) : 6;
  }

  private parseConfidenceFromString(confidenceStr: string | null): 'high' | 'medium' | 'low' {
    if (!confidenceStr) return 'medium';
    if (confidenceStr.toLowerCase().includes('high')) return 'high';
    if (confidenceStr.toLowerCase().includes('low')) return 'low';
    return 'medium';
  }
}

export const contentFilterService = new ContentFilterService();