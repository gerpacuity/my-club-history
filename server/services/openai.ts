import OpenAI from "openai";
import fs from "fs";
import path from "path";

// the newest OpenAI model is "gpt-5" which was released August 7, 2025. do not change this unless explicitly requested by the user
const openai = new OpenAI({ 
  apiKey: process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY_ENV_VAR || "default_key"
});

export interface TranscriptionResult {
  text: string;
  duration?: number;
}

export interface SynthesisResult {
  title: string;
  content: string;
  paragraphs: Array<{
    text: string;
    source: string;
    confidence: number;
  }>;
}

export async function transcribeAudio(audioFilePathOrUrl: string): Promise<TranscriptionResult> {
  const { audioProcessor } = await import('./audioProcessor');
  let tempFiles: string[] = [];
  
  try {
    console.log(`Starting transcription for: ${audioFilePathOrUrl}`);
    
    // Download the audio file (handles both URLs and object paths)
    const downloadedPath = await audioProcessor.downloadAudioFile(audioFilePathOrUrl);
    tempFiles.push(downloadedPath);
    
    // Split into chunks for processing
    const chunks = await audioProcessor.splitAudioIntoChunks(downloadedPath);
    tempFiles.push(...chunks.map(chunk => chunk.filePath));
    
    console.log(`Processing ${chunks.length} audio chunks`);
    
    // Transcribe each chunk
    const transcriptions: Array<{ text: string; startTime: number; chunkIndex: number }> = [];
    
    for (const chunk of chunks) {
      try {
        // Verify chunk file exists and has content
        const stats = fs.statSync(chunk.filePath);
        if (stats.size === 0) {
          throw new Error(`Chunk file is empty: ${chunk.filePath}`);
        }
        
        const audioFile = fs.createReadStream(chunk.filePath);
        
        const transcription = await openai.audio.transcriptions.create({
          file: audioFile,
          model: 'whisper-1',
          response_format: 'json'
        });

        transcriptions.push({
          text: transcription.text.trim(),
          startTime: chunk.startTime,
          chunkIndex: chunk.chunkIndex
        });

        console.log(`Completed chunk ${chunk.chunkIndex + 1}/${chunks.length}`);
        
      } catch (chunkError) {
        console.error(`Error processing chunk ${chunk.chunkIndex}:`, chunkError);
        // Continue with other chunks, but note the error
        transcriptions.push({
          text: `[Error transcribing chunk ${chunk.chunkIndex + 1}: ${chunkError.message}]`,
          startTime: chunk.startTime,
          chunkIndex: chunk.chunkIndex
        });
      }
    }
    
    // Combine transcriptions in order
    const combinedTranscription = transcriptions
      .sort((a, b) => a.chunkIndex - b.chunkIndex)
      .map(t => t.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    console.log('Transcription completed successfully');
    return {
      text: combinedTranscription,
      duration: chunks.reduce((total, chunk) => total + (chunk.endTime - chunk.startTime), 0)
    };
    
  } catch (error) {
    console.error('Transcription error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    throw new Error(`Failed to transcribe audio: ${errorMessage}`);
  } finally {
    // Clean up temporary files
    if (tempFiles.length > 0) {
      await audioProcessor.cleanup(tempFiles);
    }
  }
}

export async function cleanupTranscript(rawTranscript: string): Promise<string> {
  try {
    const response = await openai.chat.completions.create({
      model: "gpt-4o", // the newest OpenAI model is "gpt-4o" which was released May 13, 2024. do not change this unless explicitly requested by the user
      messages: [
        {
          role: "system",
          content: `You are an expert editor specializing in cleaning up audio transcripts for community history books. 
          Clean up the following transcript by:
          1. Removing filler words (um, uh, you know, etc.)
          2. Correcting grammar while preserving the speaker's voice and dialect
          3. Handling Irish accents and expressions appropriately
          4. Maintaining authentic speech patterns
          5. Adding proper punctuation
          
          Preserve the original meaning and storytelling style. Return only the cleaned transcript.`
        },
        {
          role: "user",
          content: rawTranscript
        }
      ],
    });

    return response.choices[0].message.content || rawTranscript;
  } catch (error) {
    console.error("Transcript cleanup error:", error);
    return rawTranscript; // Return original if cleanup fails
  }
}

export async function synthesizeChapter(
  transcription: string,
  metadata: {
    title: string;
    location?: string;
    timePeriod?: string;
    notes?: string;
  }
): Promise<string> {
  try {
    // Load Hero Books style prompt
    const stylePromptPath = path.join(process.cwd(), 'prompts', 'hero-books-style.txt');
    let stylePrompt = '';
    
    try {
      stylePrompt = fs.readFileSync(stylePromptPath, 'utf-8');
    } catch {
      stylePrompt = `Write in the style of community history books: narrative, engaging, 
      preserving authentic voices while crafting coherent stories that honor contributors.`;
    }

    const prompt = `${stylePrompt}

Create a chapter for a community history book based on the following:

Title: ${metadata.title}
${metadata.location ? `Location: ${metadata.location}` : ''}
${metadata.timePeriod ? `Time Period: ${metadata.timePeriod}` : ''}
${metadata.notes ? `Additional Context: ${metadata.notes}` : ''}

Source Transcript:
${transcription}

Requirements:
1. Create an engaging narrative that weaves together the source material
2. Preserve authentic voices through direct quotes where appropriate  
3. Structure as 4-6 paragraphs suitable for a community history book
4. Maintain factual accuracy based on the provided source
5. Return only the chapter text, no JSON formatting needed`;

    const response = await openai.chat.completions.create({
      model: "gpt-4o", // Using gpt-4o as the latest available model
      messages: [
        { role: "user", content: prompt }
      ],
    });

    return response.choices[0].message.content || '';
  } catch (error) {
    console.error("Chapter synthesis error:", error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    throw new Error(`Failed to synthesize chapter: ${errorMessage}`);
  }
}
