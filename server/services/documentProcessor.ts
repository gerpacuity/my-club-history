import { db } from '../db';
import { documents, pages, sections, Document, NewDocument, NewPage, NewSection } from '@shared/schema';
import { eq } from 'drizzle-orm';

interface ProcessingResult {
  docId: string;
  pages: Array<{
    pageNum: number;
    content: string;
    sections: Array<{
      bbox: { x: number; y: number; width: number; height: number };
      text: string;
      type: 'text' | 'header' | 'article' | 'caption';
    }>;
  }>;
}

interface SectionBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export class DocumentProcessor {
  constructor() {}

  /**
   * Phase 1: PDF Ingestion and Section Detection
   * Extracts text and creates logical sections for relevance scoring
   */
  async processDocument(
    documentBuffer: Buffer,
    metadata: {
      title: string;
      period?: string;
      location?: string;
      contributor?: string;
      submissionId?: string;
    }
  ): Promise<ProcessingResult> {
    try {
      console.log(`[DocumentProcessor] Starting processing of ${metadata.title} (${documentBuffer.length} bytes)`);
      
      // Create document record
      const docResult = await db
        .insert(documents)
        .values({
          submission_id: metadata.submissionId,
          title: metadata.title,
          period: metadata.period,
          location: metadata.location,
          contributor: metadata.contributor,
          status: 'processing'
        })
        .returning();

      const document = docResult[0];
      console.log(`[DocumentProcessor] Created document record: ${document.id}`);

      // Parse PDF directly from buffer with lazy import
      let data;
      try {
        // Lazy import pdf-parse to avoid module side effects
        let pdf: any;
        try {
          ({ default: pdf } = await import('pdf-parse/lib/pdf-parse.js'));
        } catch {
          ({ default: pdf } = await import('pdf-parse'));
        }

        data = await pdf(documentBuffer);
        console.log(`[DocumentProcessor] PDF parsed: ${data.numpages} pages, ${data.text.length} characters`);
      } catch (pdfError) {
        console.error(`[DocumentProcessor] Failed to parse PDF: ${pdfError instanceof Error ? pdfError.message : 'Unknown error'}`);
        
        // Update document status to error
        await db
          .update(documents)
          .set({ status: 'error' })
          .where(eq(documents.id, document.id));
          
        throw new Error(`Failed to parse PDF document: ${pdfError instanceof Error ? pdfError.message : 'Unknown error'}`);
      }

      // Process each page
      const processedPages = [];
      
      // For MVP, we'll treat the entire PDF as one page since pdf-parse doesn't give us per-page text
      // This can be enhanced later with more sophisticated PDF libraries
      const pageContent = data.text;
      
      // Create page record
      const pageResult = await db
        .insert(pages)
        .values({
          doc_id: document.id,
          page_num: 1,
          thumb_url: null // Will be added in future enhancement
        })
        .returning();

      const page = pageResult[0];

      // Detect sections using simple heuristics
      const detectedSections = this.detectSections(pageContent);
      console.log(`[DocumentProcessor] Detected ${detectedSections.length} sections`);

      // Create section records
      const sectionPromises = detectedSections.map(async (section, index) => {
        const bbox = {
          x: 0,
          y: index * 100, // Simple vertical stacking for MVP
          width: 100,
          height: 100
        };

        return db
          .insert(sections)
          .values({
            doc_id: document.id,
            page_id: page.id,
            bbox: JSON.stringify(bbox),
            preview_text: section.text.substring(0, 200) + (section.text.length > 200 ? '...' : ''),
            section_type: section.type,
            relevance_score: null, // Will be filled in Phase 2
            selected: false
          })
          .returning();
      });

      const sectionResults = await Promise.all(sectionPromises);
      
      // Update document status
      await db
        .update(documents)
        .set({ status: 'processed' })
        .where(eq(documents.id, document.id));

      console.log(`[DocumentProcessor] Processing complete for document ${document.id}`);

      return {
        docId: document.id,
        pages: [{
          pageNum: 1,
          content: pageContent,
          sections: detectedSections.map((section, index) => ({
            bbox: {
              x: 0,
              y: index * 100,
              width: 100,
              height: 100
            },
            text: section.text,
            type: section.type
          }))
        }]
      };

    } catch (error) {
      console.error('[DocumentProcessor] Error processing document:', error);
      throw error;
    }
  }

  /**
   * Simple section detection using text patterns
   * This is a basic implementation that can be enhanced with more sophisticated analysis
   */
  private detectSections(text: string): Array<{ text: string; type: 'text' | 'header' | 'article' | 'caption' }> {
    const sections = [];
    
    // Split text into paragraphs
    const paragraphs = text.split(/\n\s*\n/).filter(p => p.trim().length > 0);
    
    for (const paragraph of paragraphs) {
      const trimmed = paragraph.trim();
      
      // Skip very short paragraphs (likely noise)
      if (trimmed.length < 20) continue;
      
      let type: 'text' | 'header' | 'article' | 'caption' = 'text';
      
      // Detect headers (short, uppercase, or title case)
      if (trimmed.length < 100 && (
        trimmed === trimmed.toUpperCase() ||
        this.isTitleCase(trimmed) ||
        /^[A-Z][A-Z\s]+$/.test(trimmed)
      )) {
        type = 'header';
      }
      // Detect potential articles (longer content with sentences)
      else if (trimmed.length > 100 && this.countSentences(trimmed) >= 2) {
        type = 'article';
      }
      // Detect captions (short descriptive text)
      else if (trimmed.length < 150 && this.hasDescriptiveWords(trimmed)) {
        type = 'caption';
      }
      
      sections.push({
        text: trimmed,
        type
      });
    }
    
    console.log(`[DocumentProcessor] Section detection: ${sections.length} sections found`);
    console.log(`[DocumentProcessor] Types: ${sections.map(s => s.type).join(', ')}`);
    
    return sections;
  }

  private isTitleCase(text: string): boolean {
    const words = text.split(/\s+/);
    if (words.length === 0) return false;
    
    const titleCaseWords = words.filter(word => 
      word.length > 0 && 
      word[0] === word[0].toUpperCase() && 
      word.slice(1) === word.slice(1).toLowerCase()
    );
    
    return titleCaseWords.length / words.length > 0.7;
  }

  private countSentences(text: string): number {
    return (text.match(/[.!?]+/g) || []).length;
  }

  private hasDescriptiveWords(text: string): boolean {
    const descriptiveWords = [
      'shows', 'depicts', 'features', 'pictured', 'left', 'right', 'center',
      'above', 'below', 'caption', 'photo', 'image', 'figure', 'taken',
      'circa', 'date', 'location', 'building', 'street', 'club', 'members'
    ];
    
    const lowerText = text.toLowerCase();
    return descriptiveWords.some(word => lowerText.includes(word));
  }

  /**
   * Get document with all its pages and sections
   */
  async getDocument(docId: string) {
    const document = await db
      .select()
      .from(documents)
      .where(eq(documents.id, docId))
      .limit(1);

    if (document.length === 0) {
      throw new Error(`Document ${docId} not found`);
    }

    const documentPages = await db
      .select()
      .from(pages)
      .where(eq(pages.doc_id, docId))
      .orderBy(pages.page_num);

    const documentSections = await db
      .select()
      .from(sections)
      .where(eq(sections.doc_id, docId));

    return {
      ...document[0],
      pages: documentPages,
      sections: documentSections
    };
  }

  /**
   * Update section selection status
   */
  async updateSectionSelection(sectionId: string, selected: boolean) {
    await db
      .update(sections)
      .set({ selected })
      .where(eq(sections.id, sectionId));
  }
}

export const documentProcessor = new DocumentProcessor();