/**
 * PDF Text Extraction Service
 * Optimized service for directly extracting text from text-based PDFs before falling back to OCR
 */

export interface PDFTextResult {
  success: boolean;
  text: string;
  pageCount: number;
  isTextBased: boolean;
  extractionTime: number;
  wordCount: number;
  confidence: 'high' | 'medium' | 'low';
  provider: 'pdf-text-extraction';
}

export interface PDFPageResult {
  pageNumber: number;
  text: string;
  wordCount: number;
  isTextBased: boolean;
}

export class PDFTextExtractionService {
  private readonly MIN_TEXT_THRESHOLD = 100; // Minimum characters to consider text-based
  private readonly MIN_WORD_THRESHOLD = 10;  // Minimum words to consider meaningful

  constructor() {}

  /**
   * Attempt to extract text directly from PDF using pdf-parse
   * Returns whether the PDF is text-based and the extracted content
   */
  async extractTextFromPDF(pdfBuffer: Buffer): Promise<PDFTextResult> {
    const startTime = Date.now();
    
    try {
      console.log(`[PDFTextExtraction] Starting text extraction from PDF (${pdfBuffer.length} bytes)`);
      
      // Lazy import pdf-parse to avoid module side effects
      let pdf: any;
      try {
        const pdfParseLib = await import('pdf-parse/lib/pdf-parse.js');
        pdf = pdfParseLib.default;
      } catch {
        const pdfParse = await import('pdf-parse');
        pdf = pdfParse.default;
      }

      // Parse PDF with minimal processing for speed
      const data = await pdf(pdfBuffer, {
        // Optimize for speed - we just need to determine if text exists
        max: 20, // Limit to first 20 pages for detection
        version: 'v1.10.100' // Use stable version
      });

      const extractionTime = Date.now() - startTime;
      const text = data.text || '';
      const pageCount = data.numpages || 0;
      const wordCount = this.countWords(text);

      console.log(`[PDFTextExtraction] Extraction completed: ${text.length} chars, ${wordCount} words, ${pageCount} pages in ${extractionTime}ms`);

      // Determine if this is a text-based PDF
      const isTextBased = this.isTextBasedPDF(text, wordCount);
      const confidence = this.determineConfidence(text, wordCount, isTextBased);

      return {
        success: true,
        text,
        pageCount,
        isTextBased,
        extractionTime,
        wordCount,
        confidence,
        provider: 'pdf-text-extraction'
      };

    } catch (error) {
      console.error('[PDFTextExtraction] Failed to extract text from PDF:', error);
      
      return {
        success: false,
        text: '',
        pageCount: 0,
        isTextBased: false,
        extractionTime: Date.now() - startTime,
        wordCount: 0,
        confidence: 'low',
        provider: 'pdf-text-extraction'
      };
    }
  }

  /**
   * Extract text with page-by-page breakdown (when needed for large documents)
   * Note: pdf-parse doesn't provide per-page text, so this splits by logical breaks
   */
  async extractTextByPages(pdfBuffer: Buffer): Promise<{
    success: boolean;
    pages: PDFPageResult[];
    totalText: string;
    totalWordCount: number;
    isTextBased: boolean;
    extractionTime: number;
  }> {
    const result = await this.extractTextFromPDF(pdfBuffer);
    
    if (!result.success) {
      return {
        success: false,
        pages: [],
        totalText: '',
        totalWordCount: 0,
        isTextBased: false,
        extractionTime: result.extractionTime
      };
    }

    // Since pdf-parse doesn't give us per-page text, we'll split by form feeds or estimate
    const pages = this.splitTextIntoPages(result.text, result.pageCount);

    return {
      success: true,
      pages,
      totalText: result.text,
      totalWordCount: result.wordCount,
      isTextBased: result.isTextBased,
      extractionTime: result.extractionTime
    };
  }

  /**
   * Determine if PDF is text-based (has extractable text vs scanned images)
   */
  private isTextBasedPDF(text: string, wordCount: number): boolean {
    // Multiple criteria for determining if PDF is text-based:
    // 1. Must have minimum amount of text
    if (text.length < this.MIN_TEXT_THRESHOLD || wordCount < this.MIN_WORD_THRESHOLD) {
      return false;
    }

    // 2. Text should have reasonable word-to-character ratio (not just random chars)
    const avgWordLength = text.length / Math.max(wordCount, 1);
    if (avgWordLength > 15 || avgWordLength < 2) { // Too long or too short suggests garbled text
      return false;
    }

    // 3. Should have some punctuation and spaces (signs of real text)
    const spaceRatio = (text.match(/\s/g) || []).length / text.length;
    if (spaceRatio < 0.1 || spaceRatio > 0.8) { // Too few or too many spaces
      return false;
    }

    // 4. Should have some alphabetic characters
    const alphaRatio = (text.match(/[a-zA-Z]/g) || []).length / text.length;
    if (alphaRatio < 0.3) { // Less than 30% letters suggests non-text content
      return false;
    }

    console.log(`[PDFTextExtraction] Text-based detection: ${text.length} chars, ${wordCount} words, avgWordLen: ${avgWordLength.toFixed(1)}, spaceRatio: ${spaceRatio.toFixed(2)}, alphaRatio: ${alphaRatio.toFixed(2)}`);
    
    return true;
  }

  /**
   * Determine confidence level based on text quality
   */
  private determineConfidence(text: string, wordCount: number, isTextBased: boolean): 'high' | 'medium' | 'low' {
    if (!isTextBased) {
      return 'low';
    }

    // High confidence: lots of clean text
    if (text.length > 1000 && wordCount > 100) {
      return 'high';
    }

    // Medium confidence: moderate amount of text
    if (text.length > 200 && wordCount > 20) {
      return 'medium';
    }

    return 'low';
  }

  /**
   * Count words in text (simple whitespace-based counting)
   */
  private countWords(text: string): number {
    return text.trim().split(/\s+/).filter(word => word.length > 0).length;
  }

  /**
   * Split text into estimated pages (since pdf-parse doesn't provide per-page text)
   */
  private splitTextIntoPages(text: string, estimatedPageCount: number): PDFPageResult[] {
    const pages: PDFPageResult[] = [];
    
    // Try to split by form feed characters first
    let textSegments = text.split('\f').filter(segment => segment.trim().length > 0);
    
    // If no form feeds, try to split by multiple line breaks
    if (textSegments.length === 1) {
      textSegments = text.split(/\n\s*\n\s*\n/).filter(segment => segment.trim().length > 0);
    }
    
    // If still one segment or too many, distribute evenly
    if (textSegments.length === 1 || textSegments.length > estimatedPageCount * 2) {
      const charsPerPage = Math.ceil(text.length / Math.max(estimatedPageCount, 1));
      textSegments = [];
      for (let i = 0; i < text.length; i += charsPerPage) {
        textSegments.push(text.slice(i, i + charsPerPage));
      }
    }

    // Create page results
    for (let i = 0; i < Math.max(textSegments.length, estimatedPageCount); i++) {
      const pageText = textSegments[i] || '';
      const wordCount = this.countWords(pageText);
      
      pages.push({
        pageNumber: i + 1,
        text: pageText,
        wordCount,
        isTextBased: wordCount > 5 // Page has meaningful text if > 5 words
      });
    }

    return pages;
  }

  /**
   * Get cost estimate for text extraction (much lower than OCR)
   */
  getCostEstimate(pageCount: number): {
    estimatedCost: number;
    costPerPage: number;
    currency: string;
  } {
    // Text extraction is much cheaper than OCR
    const costPerPage = 0.001; // $0.001 per page vs ~$0.02+ for OCR
    const estimatedCost = pageCount * costPerPage;
    
    return {
      estimatedCost: Math.round(estimatedCost * 1000) / 1000, // Round to 3 decimal places
      costPerPage,
      currency: 'USD'
    };
  }
}

// Export singleton instance
export const pdfTextExtractionService = new PDFTextExtractionService();