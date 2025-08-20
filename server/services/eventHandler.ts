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
        
        // For now, we'll use a simple approach - in production you'd stream the file
        const transcription = await transcribeWithFallback(submission.audio_file_path);

        // Update submission with transcription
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
  try {
    // Find transcribed submissions that need chapter generation
    const transcribedSubmissions = await db.select()
      .from(submissions)
      .where(eq(submissions.status, 'transcribed'));

    for (const submission of transcribedSubmissions) {
      if (processingSubmissions[submission.id] || !submission.transcription) {
        continue; // Skip if already processing or no transcription
      }

      console.log(`Starting chapter synthesis for submission ${submission.id}`);
      processingSubmissions[submission.id] = true;

      try {
        // Update status to drafting
        await db.update(submissions)
          .set({ 
            status: 'drafting',
            updated_at: new Date()
          })
          .where(eq(submissions.id, submission.id));

        // Create chapter draft
        await createChapterDraft({
          submissionId: submission.id,
          transcription: submission.transcription,
          metadata: {
            title: submission.title,
            location: submission.location || undefined,
            timePeriod: submission.time_period || undefined,
            notes: submission.notes || undefined,
          }
        });

        console.log(`Chapter synthesis completed for submission ${submission.id}`);
      } catch (error) {
        console.error(`Error synthesizing chapter for submission ${submission.id}:`, error);
      } finally {
        delete processingSubmissions[submission.id];
      }
    }
  } catch (error) {
    console.error('Error processing transcribed submissions:', error);
  }
}