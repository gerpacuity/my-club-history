import { db } from '../db';
import { submissions } from '@shared/schema';
import { eq } from 'drizzle-orm';
import { gladiaService } from './gladia';
import { ObjectStorageService } from '../objectStorage';
import { attributionService, type AttributionMetadata } from './attributionService';

interface ProcessingState {
  [submissionId: string]: boolean;
}

const processingSubmissions: ProcessingState = {};

export async function startEventLoop(): Promise<void> {
  console.log('Starting event handler loop...');
  
  // Process submissions every 30 seconds
  setInterval(async () => {
    try {
      await processUploadedSubmissions();
      await processTranscribedSubmissions();
    } catch (error) {
      console.error('Event loop error:', error);
    }
  }, 30000);
}

async function processUploadedSubmissions(): Promise<void> {
  try {
    // Find uploaded submissions that need transcription
    const uploadedSubmissions = await db.select()
      .from(submissions)
      .where(eq(submissions.status, 'uploaded'));

    for (const submission of uploadedSubmissions) {
      if (processingSubmissions[submission.id] || !submission.audio_file_path) {
        continue; // Skip if already processing or no audio file
      }

      console.log(`Starting transcription for submission ${submission.id}`);
      processingSubmissions[submission.id] = true;

      try {
        // Update status to transcribing
        await db.update(submissions)
          .set({ 
            status: 'transcribing',
            updated_at: new Date()
          })
          .where(eq(submissions.id, submission.id));

        // Download audio file from object storage and transcribe
        const objectStorage = new ObjectStorageService();
        const audioFile = await objectStorage.getObjectEntityFile(submission.audio_file_path);
        
        // Get audio file content for Gladia transcription
        const stream = audioFile.createReadStream();
        const chunks: Buffer[] = [];
        
        for await (const chunk of stream) {
          chunks.push(chunk);
        }
        
        const audioBuffer = Buffer.concat(chunks);
        
        let attributionMetadata: AttributionMetadata | null = null;
        let attributionSummary: string | null = null;

        // For non-audio files, perform attribution analysis
        // Try to detect file type from filename or content
        const getFileExtension = (filename: string | null | undefined): string | undefined => {
          if (!filename || !filename.includes('.')) return undefined;
          return filename.split('.').pop()?.toLowerCase();
        };
        
        const fileExtension = getFileExtension(submission.title) || getFileExtension(submission.audio_file_path);
        console.log(`Processing file: ${submission.title}, path: ${submission.audio_file_path}, detected extension: ${fileExtension || 'none'}`);
        
        const isImageFile = ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp'].includes(fileExtension || '');
        const isDocumentFile = ['pdf', 'doc', 'docx', 'txt', 'rtf'].includes(fileExtension || '');
        
        // Also try to detect from file content (magic bytes)
        const isImageByContent = audioBuffer.length > 4 && (
          // JPEG
          (audioBuffer[0] === 0xFF && audioBuffer[1] === 0xD8) ||
          // PNG
          (audioBuffer[0] === 0x89 && audioBuffer[1] === 0x50 && audioBuffer[2] === 0x4E && audioBuffer[3] === 0x47) ||
          // GIF
          (audioBuffer[0] === 0x47 && audioBuffer[1] === 0x49 && audioBuffer[2] === 0x46)
        );
        
        const shouldAnalyzeAsImage = isImageFile || isImageByContent;
        
        if (shouldAnalyzeAsImage) {
          console.log(`Analyzing image for attribution: ${submission.id} (detected as image)`);
          attributionMetadata = await attributionService.analyzeImage(audioBuffer, submission.title || submission.audio_file_path || '');
          attributionSummary = attributionService.generateAttributionSummary(attributionMetadata);
        } else if (isDocumentFile) {
          console.log(`Analyzing document for attribution: ${submission.id}`);
          // For documents, we'd need to extract text first - simplified for now
          const textContent = audioBuffer.toString('utf8'); // This is a simplification
          attributionMetadata = await attributionService.analyzeDocument(textContent, submission.title || submission.audio_file_path || '');
          attributionSummary = attributionService.generateAttributionSummary(attributionMetadata);
        }

        let transcript = '';
        // Only transcribe audio files (not images or documents)
        const isAudioFile = ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'].includes(fileExtension || '');
        
        // If no clear file type detected from extension and it's not an image/document, assume it's audio
        const assumeAudio = !fileExtension && !shouldAnalyzeAsImage && !isDocumentFile;
        
        if ((isAudioFile || assumeAudio) && !shouldAnalyzeAsImage && !isDocumentFile) {
          console.log(`Transcribing ${isAudioFile ? 'audio' : 'unknown type (assuming audio)'} file: ${submission.id}`);
          // Transcribe using Gladia (no chunking needed - handles large files directly)
          transcript = await gladiaService.transcribeAudio(audioBuffer, `submission-${submission.id}.audio`);
        }

        // Update submission with transcription/attribution - final status is 'transcribed' (ready for manual chapter creation)
        await db.update(submissions)
          .set({ 
            transcript: transcript || null,
            attribution_metadata: attributionMetadata ? JSON.stringify(attributionMetadata) : null,
            attribution_summary: attributionSummary,
            status: 'transcribed',
            updated_at: new Date()
          })
          .where(eq(submissions.id, submission.id));

        if (transcript) {
          console.log(`Audio transcription completed for submission ${submission.id}`);
        }
        if (attributionSummary) {
          console.log(`Attribution analysis completed for submission ${submission.id}: ${attributionSummary}`);
        }
      } catch (error) {
        console.error(`Error processing submission ${submission.id}:`, error);
        await db.update(submissions)
          .set({ 
            status: 'error',
            updated_at: new Date()
          })
          .where(eq(submissions.id, submission.id));
      } finally {
        delete processingSubmissions[submission.id];
      }
    }
  } catch (error) {
    console.error('Error processing uploaded submissions:', error);
  }
}

async function processTranscribedSubmissions(): Promise<void> {
  // Removed: No automatic chapter synthesis
  // Interviews remain in 'transcribed' status as source material for manual chapter creation
}