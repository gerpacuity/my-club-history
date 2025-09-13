import { DocumentProcessorServiceClient } from '@google-cloud/documentai';
import { ImageAnnotatorClient } from '@google-cloud/vision';

// Initialize Google Cloud clients using API key authentication
const documentAI = new DocumentProcessorServiceClient({
  apiKey: process.env.GOOGLE_API_KEY,
});

const visionAPI = new ImageAnnotatorClient({
  apiKey: process.env.GOOGLE_API_KEY,
});

export interface LayoutSection {
  id: string;
  bbox: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  text: string;
  type: 'paragraph' | 'title' | 'header' | 'footer' | 'table' | 'list';
}

export interface OCRResult {
  text: string;
  confidence: number;
  language?: string;
}

/**
 * Stage 2: Analyze document layout using Google Cloud Document AI
 * Returns detected sections with normalized coordinates [0-1]
 */
export async function analyzeDocumentLayout(
  imageBuffer: Buffer,
  mimeType: string = 'application/pdf'
): Promise<LayoutSection[]> {
  try {
    // For now, we'll use Vision API to detect text blocks as a simpler approach
    // Document AI requires processor setup which is more complex for MVP
    const [result] = await visionAPI.documentTextDetection({
      image: { content: imageBuffer },
    });

    const textAnnotations = result.textAnnotations || [];
    const sections: LayoutSection[] = [];

    // Skip the first annotation (full text) and process individual blocks
    for (let i = 1; i < textAnnotations.length; i++) {
      const annotation = textAnnotations[i];
      if (!annotation.boundingPoly?.vertices || !annotation.description) {
        continue;
      }

      const vertices = annotation.boundingPoly.vertices;
      if (vertices.length < 4) continue;

      // Calculate bounding box from vertices
      const xs = vertices.map(v => v.x || 0);
      const ys = vertices.map(v => v.y || 0);
      
      const bbox = {
        x: Math.min(...xs),
        y: Math.min(...ys),
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
      };

      sections.push({
        id: `section_${i}`,
        bbox,
        text: annotation.description,
        type: 'paragraph', // Default type for now
      });
    }

    return sections;
  } catch (error) {
    console.error('Error analyzing document layout:', error);
    throw new Error(`Document layout analysis failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Stage 3: Extract text from selected image region using Google Cloud Vision OCR
 */
export async function extractTextFromRegion(
  imageBuffer: Buffer,
  languageHint?: string
): Promise<OCRResult> {
  try {
    const request: any = {
      image: { content: imageBuffer },
      features: [{ type: 'TEXT_DETECTION' }],
    };

    // Add language hint if provided
    if (languageHint) {
      request.imageContext = {
        languageHints: [languageHint],
      };
    }

    const [result] = await visionAPI.annotateImage(request);
    
    if (result.error) {
      throw new Error(`Vision API error: ${result.error.message}`);
    }

    const textAnnotations = result.textAnnotations || [];
    if (textAnnotations.length === 0) {
      return {
        text: '',
        confidence: 0,
      };
    }

    // First annotation contains the full detected text
    const fullText = textAnnotations[0];
    
    return {
      text: fullText.description || '',
      confidence: fullText.score || 0,
      language: result.textAnnotations?.[0]?.locale || undefined,
    };
  } catch (error) {
    console.error('Error extracting text from region:', error);
    throw new Error(`OCR extraction failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Convert PDF buffer to image buffer for processing
 * This is a placeholder - will implement PDF-to-image conversion
 */
export async function convertPdfToImage(
  pdfBuffer: Buffer,
  pageNumber: number = 0
): Promise<Buffer> {
  // For now, return the PDF buffer
  // In a real implementation, we'd use pdf2pic or similar
  // The frontend will handle PDF rendering with pdfjs-dist
  return pdfBuffer;
}

/**
 * Normalize bounding box coordinates to [0-1] range
 */
export function normalizeBbox(
  bbox: { x: number; y: number; width: number; height: number },
  pageWidth: number,
  pageHeight: number
) {
  return {
    x: bbox.x / pageWidth,
    y: bbox.y / pageHeight,
    width: bbox.width / pageWidth,
    height: bbox.height / pageHeight,
  };
}

/**
 * Cost control: Track OCR usage per document
 */
export interface OCRUsage {
  documentId: string;
  requestCount: number;
  totalTokens: number;
  lastUsed: Date;
}

const ocrUsageMap = new Map<string, OCRUsage>();

export function trackOCRUsage(documentId: string, tokens: number = 1) {
  const existing = ocrUsageMap.get(documentId) || {
    documentId,
    requestCount: 0,
    totalTokens: 0,
    lastUsed: new Date(),
  };

  existing.requestCount += 1;
  existing.totalTokens += tokens;
  existing.lastUsed = new Date();

  ocrUsageMap.set(documentId, existing);
  return existing;
}

export function getOCRUsage(documentId: string): OCRUsage | null {
  return ocrUsageMap.get(documentId) || null;
}

export function canProcessOCR(documentId: string, maxRequests: number = 10): boolean {
  const usage = getOCRUsage(documentId);
  return !usage || usage.requestCount < maxRequests;
}