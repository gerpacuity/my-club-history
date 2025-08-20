import { synthesizeChapter } from './openai';
import { db } from '../db';
import { submissions } from '@shared/schema';
import { eq } from 'drizzle-orm';

export interface ChapterSynthesisInput {
  submissionId: string;
  transcription: string;
  metadata: {
    title: string;
    location?: string;
    timePeriod?: string;
    notes?: string;
  };
}

export async function createChapterDraft(input: ChapterSynthesisInput): Promise<string> {
  try {
    // Synthesize chapter using AI
    const synthesis = await synthesizeChapter(
      input.transcription,
      input.metadata
    );

    // Update submission with chapter draft
    await db.update(submissions)
      .set({ 
        chapter_draft: synthesis,
        status: 'pending_review',
        updated_at: new Date()
      })
      .where(eq(submissions.id, input.submissionId));

    console.log(`Chapter draft created for submission ${input.submissionId}`);
    return input.submissionId;
  } catch (error) {
    console.error('Chapter synthesis error:', error);
    
    // Update submission status to error
    await db.update(submissions)
      .set({ 
        status: 'error',
        updated_at: new Date()
      })
      .where(eq(submissions.id, input.submissionId));
    
    throw error;
  }
}

export async function getSubmissionWithDraft(submissionId: string) {
  try {
    const [submission] = await db.select()
      .from(submissions)
      .where(eq(submissions.id, submissionId));

    if (!submission) {
      throw new Error('Submission not found');
    }

    return submission;
  } catch (error) {
    console.error('Error fetching submission:', error);
    throw error;
  }
}