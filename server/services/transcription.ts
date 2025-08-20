import { transcribeAudio, cleanupTranscript } from './openai';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

export interface AudioProcessingOptions {
  normalize?: boolean;
  maxDuration?: number; // in seconds
}

export async function processAudioFile(
  inputPath: string,
  options: AudioProcessingOptions = {}
): Promise<string> {
  const { normalize = true, maxDuration = 1200 } = options; // 20 minutes max
  
  try {
    // Check if ffmpeg is available
    try {
      execSync('ffmpeg -version', { stdio: 'ignore' });
    } catch {
      console.warn('ffmpeg not available, skipping audio preprocessing');
      return inputPath;
    }

    const outputPath = path.join(
      path.dirname(inputPath),
      `processed_${path.basename(inputPath, path.extname(inputPath))}.wav`
    );

    let ffmpegCommand = `ffmpeg -i "${inputPath}"`;
    
    // Normalize and downsample to mono 16kHz
    if (normalize) {
      ffmpegCommand += ` -ac 1 -ar 16000 -acodec pcm_s16le`;
    }
    
    // Limit duration if specified
    if (maxDuration) {
      ffmpegCommand += ` -t ${maxDuration}`;
    }
    
    ffmpegCommand += ` -y "${outputPath}"`;

    execSync(ffmpegCommand, { stdio: 'ignore' });

    // Clean up original file if processing succeeded
    if (fs.existsSync(outputPath)) {
      return outputPath;
    }
    
    return inputPath;
  } catch (error) {
    console.error('Audio processing error:', error);
    return inputPath; // Return original if processing fails
  }
}

export async function transcribeAndCleanup(
  audioPath: string,
  options: AudioProcessingOptions = {}
): Promise<{ transcript: string; cleanedTranscript: string; duration?: number }> {
  try {
    // Process audio file
    const processedPath = await processAudioFile(audioPath, options);
    
    // Transcribe
    const result = await transcribeAudio(processedPath);
    
    // Cleanup transcript
    const cleanedTranscript = await cleanupTranscript(result.text);
    
    // Clean up processed file if it's different from original
    if (processedPath !== audioPath) {
      try {
        fs.unlinkSync(processedPath);
      } catch (error) {
        console.warn('Failed to cleanup processed audio file:', error);
      }
    }
    
    return {
      transcript: result.text,
      cleanedTranscript,
      duration: result.duration,
    };
  } catch (error) {
    console.error('Transcription and cleanup error:', error);
    throw error;
  }
}

// Fallback to local whisper if needed
export async function transcribeWithFallback(
  audioPath: string,
  options: AudioProcessingOptions = {}
): Promise<{ transcript: string; cleanedTranscript: string; provider: string }> {
  try {
    const result = await transcribeAndCleanup(audioPath, options);
    return {
      ...result,
      provider: 'openai-whisper'
    };
  } catch (error) {
    console.error('OpenAI transcription failed, attempting fallback:', error);
    
    try {
      // Attempt local whisper fallback (if whisper-node is available)
      const { transcript } = await transcribeAudio(audioPath);
      const cleanedTranscript = await cleanupTranscript(transcript);
      
      return {
        transcript,
        cleanedTranscript,
        provider: 'local-whisper'
      };
    } catch (fallbackError) {
      console.error('Local whisper fallback failed:', fallbackError);
      throw new Error('All transcription methods failed');
    }
  }
}
