// Google Cloud services - keeping only Document AI for future use
import { DocumentProcessorServiceClient } from '@google-cloud/documentai';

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

// Vision API client removed - using external OCR workflow now

// OCR interfaces removed - using external OCR workflow now


// PDF conversion functions removed - using external OCR workflow now

// Document layout analysis removed - using external OCR workflow now

// Image cropping function removed - using external OCR workflow now

// Text extraction function removed - using external OCR workflow now


// Bounding box normalization removed - using external OCR workflow now

// OCR usage tracking removed - using external OCR workflow now

// Bounding box scaling removed - using external OCR workflow now