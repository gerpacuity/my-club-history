import { db } from '../db';
import { submissions } from '@shared/schema';
import { eq } from 'drizzle-orm';
import { transcribeWithFallback } from './transcription';
import { createChapterDraft } from './synthesis';
import { ObjectStorageService } from '../objectStorage';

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
        
        // Transcribe the audio file
        const { transcription } = await transcribeWithFallback(submission.audio_file_path);

        // Update submission with transcription - final status is 'transcribed' (ready for manual chapter creation)
        await db.update(submissions)
          .set({ 
            transcription,
            status: 'transcribed',
            updated_at: new Date()
          })
          .where(eq(submissions.id, submission.id));

        console.log(`Transcription completed for submission ${submission.id}`);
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
  // No longer automatically processing transcribed submissions into chapters
  // Chapters will be manually created from multiple interviews when ready
  // Transcribed interviews remain in 'transcribed' status for manual selection
}