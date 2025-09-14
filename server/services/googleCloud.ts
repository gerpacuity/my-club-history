import { DocumentProcessorServiceClient } from '@google-cloud/documentai';
import { ImageAnnotatorClient } from '@google-cloud/vision';
import { fromPath } from 'pdf2pic';
import { writeFileSync, unlinkSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// Initialize Google Cloud clients using service account credentials
let credentials;
try {
  // Parse the JSON credentials from the environment variable
  credentials = JSON.parse(process.env.GOOGLE_APPLICATION_CREDENTIALS || '{}');
} catch (error) {
  console.error('Failed to parse Google Cloud credentials:', error);
  credentials = {};
}

const documentAI = new DocumentProcessorServiceClient({
  credentials,
  projectId: process.env.GOOGLE_CLOUD_PROJECT_ID,
});

const visionAPI = new ImageAnnotatorClient({
  credentials,
  projectId: process.env.GOOGLE_CLOUD_PROJECT_ID,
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
 * Enhanced OCR result for Stage 3 processing
 */
export interface EnhancedOCRResult extends OCRResult {
  tokensUsed?: number;
  provider?: string;
  sectionId?: string;
  pageNumber?: number;
}

/**
 * Convert PDF buffer to image for Vision API processing (first page only)
 */
export async function convertPdfToImage(pdfBuffer: Buffer): Promise<Buffer> {
  return convertPdfPageToImage(pdfBuffer, 1);
}

/**
 * Convert specific PDF page to image for Vision API processing
 */
export async function convertPdfPageToImage(pdfBuffer: Buffer, pageNumber: number): Promise<Buffer> {
  console.log(`[PDF Conversion] Starting conversion - PDF buffer size: ${pdfBuffer.length} bytes, Page: ${pageNumber}`);
  
  // Validate PDF buffer
  if (!pdfBuffer || pdfBuffer.length === 0) {
    throw new Error('Invalid PDF buffer: empty or null');
  }
  
  try {
    // Use pdfjs-dist for reliable PDF rendering
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const Canvas = await import('canvas');
    
    console.log(`[PDF Conversion] Using pdfjs-dist for page ${pageNumber} rendering`);
    
    const loadingTask = pdfjsLib.getDocument({ 
      data: new Uint8Array(pdfBuffer),
      useSystemFonts: true,
      useWorkerFetch: false,
      isEvalSupported: false,
      disableFontFace: true
    });
    
    const pdf = await loadingTask.promise;
    
    if (pageNumber > pdf.numPages) {
      throw new Error(`Page ${pageNumber} does not exist. Document has ${pdf.numPages} pages.`);
    }
    
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 2.0 }); // 2x scale for better quality
    
    // Create canvas
    const canvas = Canvas.createCanvas(viewport.width, viewport.height);
    const context = canvas.getContext('2d');
    
    const renderContext = {
      canvasContext: context,
      viewport: viewport,
    };
    
    await page.render(renderContext).promise;
    
    // Convert canvas to PNG buffer
    const imageBuffer = canvas.toBuffer('image/png');
    
    console.log(`[PDF Conversion] pdfjs-dist conversion successful - Image buffer size: ${imageBuffer.length} bytes`);
    
    if (imageBuffer.length === 0) {
      throw new Error('PDF conversion failed: empty image buffer from pdfjs-dist');
    }
    
    return imageBuffer;
    
  } catch (error) {
    console.error(`[PDF Conversion] pdfjs-dist failed, trying pdf2pic fallback: ${error instanceof Error ? error.message : 'Unknown error'}`);
    
    // Fallback to pdf2pic if pdfjs-dist fails
    const tempPdfPath = join(tmpdir(), `pdf_${Date.now()}_${pageNumber}.pdf`);
    
    try {
      writeFileSync(tempPdfPath, pdfBuffer);
      console.log(`[PDF Conversion] PDF written to temp file for pdf2pic fallback: ${tempPdfPath}`);

      const convert = fromPath(tempPdfPath, {
        density: 200,
        saveFilename: "page",
        savePath: tmpdir(),
        format: "png",
        width: 2000,
        height: 2800,
      });

      console.log(`[PDF Conversion] Starting pdf2pic fallback conversion for page ${pageNumber}`);
      
      const result = await convert(pageNumber, { responseType: "buffer" });
      
      if (!result || !result.buffer || (result.buffer as Buffer).length === 0) {
        throw new Error('Both pdfjs-dist and pdf2pic conversion failed');
      }
      
      const imageBuffer = result.buffer as Buffer;
      console.log(`[PDF Conversion] pdf2pic fallback successful - Image buffer size: ${imageBuffer.length} bytes`);
      
      unlinkSync(tempPdfPath);
      return imageBuffer;
      
    } catch (fallbackError) {
      try { unlinkSync(tempPdfPath); } catch {}
      console.error(`[PDF Conversion] Both conversion methods failed:`, fallbackError);
      throw new Error(`PDF to image conversion failed with both methods: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
}

/**
 * Stage 2: Analyze document layout using Google Cloud Vision API
 * Handles both PDFs (converts to image) and direct images
 */
export async function analyzeDocumentLayout(
  fileBuffer: Buffer,
  mimeType: string = 'application/pdf'
): Promise<LayoutSection[]> {
  try {
    let imageBuffer: Buffer;
    
    // Convert PDF to image if necessary
    if (mimeType === 'application/pdf') {
      imageBuffer = await convertPdfToImage(fileBuffer);
    } else {
      imageBuffer = fileBuffer;
    }

    const [result] = await visionAPI.documentTextDetection({
      image: { content: imageBuffer },
    });

    const textAnnotations = result.textAnnotations || [];
    const sections: LayoutSection[] = [];

    console.log(`Document AI Analysis: Found ${textAnnotations.length} text annotations`);
    console.log('First annotation (full text):', textAnnotations[0]?.description?.substring(0, 100));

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
 * Crop a specific region from an image buffer using Canvas
 */
export async function cropImageRegion(
  imageBuffer: Buffer, 
  bbox: { x: number; y: number; width: number; height: number }
): Promise<Buffer> {
  try {
    // Static import to avoid dynamic import issues
    const { createCanvas, loadImage } = require('canvas');
    
    // Load the image
    const image = await loadImage(imageBuffer);
    
    // Validate and clamp coordinates to image bounds
    const actualWidth = image.width;
    const actualHeight = image.height;
    
    const clampedBbox = {
      x: Math.max(0, Math.min(bbox.x, actualWidth - 1)),
      y: Math.max(0, Math.min(bbox.y, actualHeight - 1)),
      width: Math.max(1, Math.min(bbox.width, actualWidth - bbox.x)),
      height: Math.max(1, Math.min(bbox.height, actualHeight - bbox.y))
    };
    
    console.log(`Cropping region: (${clampedBbox.x}, ${clampedBbox.y}, ${clampedBbox.width}x${clampedBbox.height}) from image ${actualWidth}x${actualHeight}`);
    
    // Create canvas for cropped region
    const canvas = createCanvas(clampedBbox.width, clampedBbox.height);
    const ctx = canvas.getContext('2d');
    
    // Draw the cropped region
    ctx.drawImage(
      image,
      clampedBbox.x, clampedBbox.y, clampedBbox.width, clampedBbox.height, // Source rectangle
      0, 0, clampedBbox.width, clampedBbox.height                         // Destination rectangle
    );
    
    // Return cropped image as buffer
    return canvas.toBuffer('image/png');
  } catch (error) {
    console.error('Error cropping image region:', error);
    throw new Error(`Image cropping failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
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

/**
 * Scale bounding box coordinates from one dimension to another
 */
export function scaleBbox(
  bbox: { x: number; y: number; width: number; height: number },
  fromDimensions: { width: number; height: number },
  toDimensions: { width: number; height: number }
) {
  const scaleX = toDimensions.width / fromDimensions.width;
  const scaleY = toDimensions.height / fromDimensions.height;
  
  return {
    x: Math.round(bbox.x * scaleX),
    y: Math.round(bbox.y * scaleY),
    width: Math.round(bbox.width * scaleX),
    height: Math.round(bbox.height * scaleY)
  };
}