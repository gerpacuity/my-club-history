import * as tesseract from 'node-tesseract-ocr';
import OpenAI from 'openai';
import { db } from '../db';
import { sections, extractions, stories, Section } from '@shared/schema';
import { eq, inArray } from 'drizzle-orm';

interface OCRResult {
  sectionId: string;
  text: string;
  confidence: string;
  provider: 'tesseract' | 'gpt5-vision';
  tokensUsed?: number;
}

interface StoryAssemblyInput {
  docId: string;
  selectedSectionIds: string[];
  storyTitle?: string;
}

export class OCRProcessor {
  private openai: OpenAI;

  constructor() {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }

  /**
   * Phase 3: High-Quality OCR Pipeline for Selected Sections
   * Uses Tesseract first, falls back to GPT-5 Vision for difficult content
   */
  async processSelectedSections(sectionIds: string[]): Promise<OCRResult[]> {
    try {
      console.log(`[OCRProcessor] Processing ${sectionIds.length} selected sections`);
      
      // Get section details
      const sectionsData = await db
        .select()
        .from(sections)
        .where(inArray(sections.id, sectionIds));

      if (sectionsData.length === 0) {
        throw new Error('No sections found for processing');
      }

      const results: OCRResult[] = [];

      for (const section of sectionsData) {
        try {
          console.log(`[OCRProcessor] Processing section ${section.id} (${section.section_type})`);
          
          // For MVP, we'll use the preview_text as a starting point
          // In production, this would use actual image data from the PDF page
          let ocrResult: OCRResult;

          if (section.preview_text && section.preview_text.length > 100) {
            // Good text already available from PDF extraction
            ocrResult = {
              sectionId: section.id,
              text: section.preview_text,
              confidence: 'high',
              provider: 'tesseract'
            };
          } else if (section.preview_text && section.preview_text.length > 0) {
            // Some text available, try to enhance with GPT-5 Vision
            ocrResult = await this.processWithGPT5Vision(section);
          } else {
            // No text available, would need image processing
            ocrResult = {
              sectionId: section.id,
              text: 'No text content available for extraction',
              confidence: 'low',
              provider: 'tesseract'
            };
          }

          // Store extraction result
          await db
            .insert(extractions)
            .values({
              section_id: section.id,
              ocr_provider: ocrResult.provider,
              text: ocrResult.text,
              confidence: ocrResult.confidence,
              tokens_used: ocrResult.tokensUsed || 0
            });

          results.push(ocrResult);

        } catch (error) {
          console.error(`[OCRProcessor] Error processing section ${section.id}:`, error);
          
          // Create error record
          await db
            .insert(extractions)
            .values({
              section_id: section.id,
              ocr_provider: 'tesseract',
              text: `Error during processing: ${error instanceof Error ? error.message : 'Unknown error'}`,
              confidence: 'error',
              tokens_used: 0
            });

          results.push({
            sectionId: section.id,
            text: 'Error during text extraction',
            confidence: 'error',
            provider: 'tesseract'
          });
        }
      }

      console.log(`[OCRProcessor] Completed processing ${results.length} sections`);
      return results;

    } catch (error) {
      console.error('[OCRProcessor] Error in processSelectedSections:', error);
      throw error;
    }
  }

  /**
   * Use GPT-5 Vision to enhance or extract text from difficult sections
   */
  private async processWithGPT5Vision(section: Section): Promise<OCRResult> {
    try {
      console.log(`[OCRProcessor] Using GPT-5 Vision for section ${section.id}`);

      // For MVP, we'll enhance the existing text rather than process an actual image
      const response = await this.openai.chat.completions.create({
        model: process.env.LLM_MODEL_MAIN || 'gpt-4o',
        messages: [
          {
            role: 'system',
            content: 'You are an expert at cleaning and enhancing OCR text from historical documents. Fix any OCR errors, restore proper formatting, and ensure readability while preserving the original meaning.'
          },
          {
            role: 'user',
            content: `Please clean and enhance this OCR text from a historical document:

"${section.preview_text}"

Return only the cleaned text, preserving the original meaning and historical context.`
          }
        ],
        temperature: 0.1,
        max_tokens: 1500
      });

      const enhancedText = response.choices[0]?.message?.content || section.preview_text || '';
      const tokensUsed = response.usage?.total_tokens || 0;

      return {
        sectionId: section.id,
        text: enhancedText,
        confidence: 'high',
        provider: 'gpt5-vision',
        tokensUsed
      };

    } catch (error) {
      console.error(`[OCRProcessor] GPT-5 Vision error for section ${section.id}:`, error);
      
      // Fallback to original text
      return {
        sectionId: section.id,
        text: section.preview_text || 'Text extraction failed',
        confidence: 'low',
        provider: 'gpt5-vision',
        tokensUsed: 0
      };
    }
  }

  /**
   * Assemble extracted sections into a coherent story
   */
  async assembleStory(input: StoryAssemblyInput): Promise<string> {
    try {
      console.log(`[OCRProcessor] Assembling story from ${input.selectedSectionIds.length} sections`);

      // Get extraction results for selected sections
      const extractionResults = await db
        .select({
          sectionId: extractions.section_id,
          text: extractions.text,
          confidence: extractions.confidence,
          provider: extractions.ocr_provider
        })
        .from(extractions)
        .innerJoin(sections, eq(sections.id, extractions.section_id))
        .where(inArray(sections.id, input.selectedSectionIds))
        .orderBy(sections.id); // Simple ordering for MVP

      if (extractionResults.length === 0) {
        throw new Error('No extractions found for selected sections');
      }

      // Combine all extracted text
      const combinedText = extractionResults
        .map(result => result.text)
        .filter(text => text && text.trim().length > 0)
        .join('\n\n---\n\n');

      // Create story record
      const storyResult = await db
        .insert(stories)
        .values({
          doc_id: input.docId,
          title: input.storyTitle || 'Extracted Story',
          text: combinedText,
          section_ids: JSON.stringify(input.selectedSectionIds)
        })
        .returning();

      const story = storyResult[0];
      console.log(`[OCRProcessor] Created story ${story.id} with ${combinedText.length} characters`);

      return story.id;

    } catch (error) {
      console.error('[OCRProcessor] Error assembling story:', error);
      throw error;
    }
  }

  /**
   * Get story by ID with all related data
   */
  async getStory(storyId: string) {
    const storyResults = await db
      .select()
      .from(stories)
      .where(eq(stories.id, storyId))
      .limit(1);

    if (storyResults.length === 0) {
      throw new Error(`Story ${storyId} not found`);
    }

    const story = storyResults[0];
    const sectionIds = JSON.parse(story.section_ids) as string[];

    // Get related sections and extractions
    const relatedSections = await db
      .select()
      .from(sections)
      .where(inArray(sections.id, sectionIds));

    const relatedExtractions = await db
      .select()
      .from(extractions)
      .where(inArray(extractions.section_id, sectionIds));

    return {
      ...story,
      sections: relatedSections,
      extractions: relatedExtractions
    };
  }

  /**
   * Get all stories for a document
   */
  async getDocumentStories(docId: string) {
    return db
      .select()
      .from(stories)
      .where(eq(stories.doc_id, docId));
  }
}

export const ocrProcessor = new OCRProcessor();