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

      // Use frontend-detected file type if available, otherwise fall back to extension detection
      let fileType = submission.file_type;
      
      if (!fileType) {
        // Fallback to extension-based detection for backward compatibility
        const getFileExtension = (filename: string | null | undefined): string | undefined => {
          if (!filename || !filename.includes('.')) return undefined;
          return filename.split('.').pop()?.toLowerCase();
        };
        
        const fileExtension = getFileExtension(submission.title) || getFileExtension(submission.audio_file_path);
        console.log(`No frontend file type, detecting from extension: ${fileExtension || 'none'}`);
        
        if (['mp3', 'wav', 'm4a', 'flac', 'webm', 'aac', 'ogg'].includes(fileExtension || '')) {
          fileType = 'audio';
        } else if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'bmp'].includes(fileExtension || '')) {
          fileType = 'photo';
        } else if (fileExtension) {
          fileType = 'document';
        } else {
          fileType = 'audio'; // Default assumption for files without extension
        }
      }

      // Only process audio files for transcription
      if (fileType !== 'audio') {
        console.log(`Skipping transcription for ${submission.id} - file type: ${fileType}`);
        
        // Set appropriate status based on file type
        let finalStatus: string;
        if (fileType === 'photo' || fileType === 'image') {
          finalStatus = 'uploaded'; // Images are ready when uploaded
        } else {
          finalStatus = 'transcribed'; // Documents/other files still marked as transcribed
        }
        
        await db.update(submissions)
          .set({ 
            status: finalStatus,
            updated_at: new Date()
          })
          .where(eq(submissions.id, submission.id));
        continue;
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
        
        console.log(`Processing file: ${submission.title}, detected type: ${fileType}`);
        
        const shouldAnalyzeAsImage = fileType === 'photo';
        
        if (shouldAnalyzeAsImage) {
          console.log(`Analyzing image for attribution: ${submission.id} (detected as image)`);
          attributionMetadata = await attributionService.analyzeImage(audioBuffer, submission.title || submission.audio_file_path || '');
          attributionSummary = attributionService.generateAttributionSummary(attributionMetadata);
        } else if (fileType === 'document') {
          console.log(`Analyzing document for attribution: ${submission.id}`);
          // For documents, we'd need to extract text first - simplified for now
          const textContent = audioBuffer.toString('utf8'); // This is a simplification
          attributionMetadata = await attributionService.analyzeDocument(textContent, submission.title || submission.audio_file_path || '');
          attributionSummary = attributionService.generateAttributionSummary(attributionMetadata);
        }

        let transcript = '';
        // Only transcribe audio files (not images or documents)
        if (fileType === 'audio') {
          console.log(`Transcribing audio file: ${submission.id}`);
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