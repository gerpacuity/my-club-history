import { promises as fs } from 'fs';
import { exec } from 'child_process';
import { promisify } from 'util';
import path from 'path';
import { tmpdir } from 'os';

const execAsync = promisify(exec);

export interface AudioChunk {
  filePath: string;
  startTime: number;
  endTime: number;
  chunkIndex: number;
}

export class AudioProcessor {
  private tempDir: string;

  constructor() {
    this.tempDir = tmpdir();
  }

  /**
   * Split audio file into chunks suitable for Whisper processing
   * @param inputPath Path to the input audio file
   * @param chunkDurationMinutes Duration of each chunk in minutes (default: 20 minutes)
   * @returns Array of audio chunks with metadata
   */
  async splitAudioIntoChunks(
    inputPath: string,
    chunkDurationMinutes: number = 5  // Reduced to 5 minutes to avoid OpenAI 25MB limit
  ): Promise<AudioChunk[]> {
    const chunkDurationSeconds = chunkDurationMinutes * 60;
    const chunks: AudioChunk[] = [];
    
    try {
      // Get audio duration using ffprobe
      const durationResult = await execAsync(
        `ffprobe -v quiet -show_entries format=duration -of csv=p=0 "${inputPath}"`
      );
      
      const totalDurationSeconds = parseFloat(durationResult.stdout.trim());
      const numChunks = Math.ceil(totalDurationSeconds / chunkDurationSeconds);

      console.log(`Processing audio file: ${totalDurationSeconds}s total, splitting into ${numChunks} chunks`);

      // Create chunks
      for (let i = 0; i < numChunks; i++) {
        const startTime = i * chunkDurationSeconds;
        const endTime = Math.min((i + 1) * chunkDurationSeconds, totalDurationSeconds);
        
        const chunkFileName = `chunk_${i.toString().padStart(3, '0')}.wav`;
        const chunkPath = path.join(this.tempDir, chunkFileName);

        // Extract chunk using ffmpeg with normalization and compression
        await execAsync(
          `ffmpeg -y -i "${inputPath}" -ss ${startTime} -t ${endTime - startTime} ` +
          `-ar 16000 -ac 1 -c:a pcm_s16le -ab 64k "${chunkPath}"`
        );

        // Verify chunk was created successfully
        const stats = await fs.stat(chunkPath);
        if (stats.size === 0) {
          throw new Error(`Chunk ${i} created with 0 bytes`);
        }

        chunks.push({
          filePath: chunkPath,
          startTime,
          endTime,
          chunkIndex: i
        });

        console.log(`Created chunk ${i + 1}/${numChunks}: ${startTime}s-${endTime}s`);
      }

      return chunks;

    } catch (error) {
      console.error('Error splitting audio:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      throw new Error(`Failed to split audio file: ${errorMessage}`);
    }
  }

  /**
   * Download audio file from object storage to temp directory
   */
  async downloadAudioFile(objectPath: string): Promise<string> {
    try {
      // If it's already a full URL, use it directly
      let fileUrl = objectPath;
      
      // If it's an object path, convert it to a signed URL
      if (objectPath.startsWith('/objects/')) {
        const { ObjectStorageService } = await import('../objectStorage');
        const objectStorageService = new ObjectStorageService();
        const objectFile = await objectStorageService.getObjectEntityFile(objectPath);
        
        // Create a temporary signed URL for download
        fileUrl = await this.createDownloadUrl(objectFile);
      }
      
      const response = await fetch(fileUrl);
      if (!response.ok) {
        throw new Error(`Failed to download audio file: ${response.status}`);
      }

      const buffer = await response.arrayBuffer();
      const fileName = `audio_${Date.now()}.tmp`;
      const tempPath = path.join(this.tempDir, fileName);
      
      await fs.writeFile(tempPath, Buffer.from(buffer));
      return tempPath;

    } catch (error) {
      console.error('Error downloading audio file:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      throw new Error(`Failed to download audio file: ${errorMessage}`);
    }
  }

  /**
   * Create a signed download URL for an object file
   */
  private async createDownloadUrl(objectFile: any): Promise<string> {
    try {
      // For Replit object storage, we need to use the internal service URL
      const bucketName = objectFile.bucket.name;
      const fileName = objectFile.name;
      
      // Create signed URL using Replit's object storage service
      const signedUrl = await this.signObjectURL({
        bucketName,
        objectName: fileName,
        method: 'GET',
        ttlSec: 900 // 15 minutes
      });
      
      return signedUrl;
    } catch (error) {
      console.error('Error creating signed URL:', error);
      throw new Error('Failed to create download URL');
    }
  }

  /**
   * Generate signed URL using Replit's object storage service
   */
  private async signObjectURL({
    bucketName,
    objectName,
    method,
    ttlSec,
  }: {
    bucketName: string;
    objectName: string;
    method: 'GET' | 'PUT' | 'DELETE' | 'HEAD';
    ttlSec: number;
  }): Promise<string> {
    const REPLIT_SIDECAR_ENDPOINT = "http://127.0.0.1:1106";
    
    const request = {
      bucket_name: bucketName,
      object_name: objectName,
      method,
      expires_at: new Date(Date.now() + ttlSec * 1000).toISOString(),
    };
    
    const response = await fetch(
      `${REPLIT_SIDECAR_ENDPOINT}/object-storage/signed-object-url`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(request),
      }
    );
    
    if (!response.ok) {
      throw new Error(`Failed to sign object URL: ${response.status}`);
    }

    const { signed_url: signedURL } = await response.json();
    return signedURL;
  }

  /**
   * Clean up temporary files
   */
  async cleanup(filePaths: string[]): Promise<void> {
    try {
      await Promise.all(
        filePaths.map(async (filePath) => {
          try {
            await fs.unlink(filePath);
          } catch (error) {
            console.warn(`Failed to delete temp file: ${filePath}`, error);
          }
        })
      );
    } catch (error) {
      console.warn('Error during cleanup:', error);
    }
  }

  /**
   * Get optimal chunk duration based on file size and estimated processing time
   */
  getOptimalChunkDuration(fileSizeBytes: number): number {
    // Larger files get smaller chunks to prevent timeout issues
    if (fileSizeBytes > 50 * 1024 * 1024) { // > 50MB
      return 15; // 15 minutes
    } else if (fileSizeBytes > 20 * 1024 * 1024) { // > 20MB
      return 20; // 20 minutes
    } else {
      return 25; // 25 minutes
    }
  }
}

export const audioProcessor = new AudioProcessor();