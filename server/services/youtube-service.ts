import ytdl from 'ytdl-core';
import { ObjectStorageService } from '../objectStorage.js';

interface YouTubeExtraction {
  success: boolean;
  audioPath?: string;
  title: string;
  description?: string;
  duration?: string;
  uploader?: string;
  uploadDate?: string;
  error?: string;
}

export class YouTubeService {
  private objectStorage: ObjectStorageService;

  constructor() {
    this.objectStorage = new ObjectStorageService();
  }

  /**
   * Check if a URL is a YouTube URL
   */
  isYouTubeUrl(url: string): boolean {
    try {
      const urlObj = new URL(url);
      return ytdl.validateURL(url) && 
             (urlObj.hostname.includes('youtube.com') || 
              urlObj.hostname.includes('youtu.be'));
    } catch {
      return false;
    }
  }

  /**
   * Extract audio from YouTube video and upload to object storage
   */
  async extractAudio(youtubeUrl: string): Promise<YouTubeExtraction> {
    try {
      console.log('Starting YouTube audio extraction for:', youtubeUrl);

      // Validate YouTube URL
      if (!ytdl.validateURL(youtubeUrl)) {
        return {
          success: false,
          title: 'Invalid YouTube URL',
          error: 'The provided URL is not a valid YouTube video'
        };
      }

      // Get video info first
      const info = await ytdl.getInfo(youtubeUrl);
      const videoDetails = info.videoDetails;

      console.log('YouTube video info:', {
        title: videoDetails.title,
        duration: videoDetails.lengthSeconds,
        uploader: videoDetails.author?.name
      });

      // Check video duration (limit to reasonable length - 2 hours max)
      const durationMinutes = parseInt(videoDetails.lengthSeconds) / 60;
      if (durationMinutes > 120) {
        return {
          success: false,
          title: videoDetails.title,
          error: `Video is too long (${Math.round(durationMinutes)} minutes). Please use videos under 2 hours.`
        };
      }

      // Get the best audio quality stream
      const audioStream = ytdl(youtubeUrl, {
        quality: 'highestaudio',
        filter: 'audioonly',
        requestOptions: {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
          }
        }
      });

      // Generate filename for audio
      const sanitizedTitle = videoDetails.title
        .replace(/[^a-zA-Z0-9\s\-_]/g, '')
        .replace(/\s+/g, '-')
        .toLowerCase()
        .substring(0, 50);
      
      const fileName = `youtube-${sanitizedTitle}-${Date.now()}.m4a`;

      console.log('Uploading YouTube audio to object storage...');

      // Get upload URL from object storage
      const uploadUrl = await this.objectStorage.getObjectEntityUploadURL();
      
      // Convert stream to buffer for upload
      const chunks: Buffer[] = [];
      
      return new Promise((resolve, reject) => {
        audioStream.on('data', (chunk) => {
          chunks.push(chunk);
        });

        audioStream.on('end', async () => {
          try {
            const audioBuffer = Buffer.concat(chunks);
            console.log(`YouTube audio buffer created: ${audioBuffer.length} bytes`);

            // Upload to object storage
            const uploadResponse = await fetch(uploadUrl, {
              method: 'PUT',
              body: audioBuffer,
              headers: {
                'Content-Type': 'audio/mp4',
              }
            });

            if (!uploadResponse.ok) {
              throw new Error('Failed to upload audio to object storage');
            }

            // Extract object path from upload URL
            const urlObj = new URL(uploadUrl);
            const objectPath = urlObj.pathname.replace(/.*\.private\//, '/objects/');

            console.log('YouTube audio uploaded successfully:', objectPath);

            resolve({
              success: true,
              audioPath: objectPath,
              title: videoDetails.title,
              description: videoDetails.description?.substring(0, 500) + ((videoDetails.description?.length || 0) > 500 ? '...' : ''),
              duration: this.formatDuration(parseInt(videoDetails.lengthSeconds)),
              uploader: videoDetails.author?.name || 'Unknown',
              uploadDate: videoDetails.uploadDate || 'Unknown'
            });
          } catch (uploadError) {
            console.error('YouTube upload error:', uploadError);
            reject({
              success: false,
              title: videoDetails.title,
              error: 'Failed to upload extracted audio'
            });
          }
        });

        audioStream.on('error', (error) => {
          console.error('YouTube stream error:', error);
          reject({
            success: false,
            title: 'Unknown',
            error: 'Failed to extract audio from YouTube video. The video may be private, age-restricted, or unavailable.'
          });
        });
      });

    } catch (error) {
      console.error('YouTube extraction error:', error);
      return {
        success: false,
        title: 'Extraction Failed',
        error: error instanceof Error ? error.message : 'Unknown error occurred during YouTube processing'
      };
    }
  }

  /**
   * Format duration from seconds to readable format
   */
  private formatDuration(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;

    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
    } else {
      return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
    }
  }

  /**
   * Extract text content from web page (for non-YouTube URLs)
   */
  async extractWebContent(url: string): Promise<{ success: boolean; title: string; content?: string; error?: string }> {
    try {
      // Try multiple approaches for better compatibility
      let response;
      let fetchError;
      
      // Try with minimal headers first
      try {
        response = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; ClubHistoryBot/1.0)',
          },
        });
      } catch (error) {
        fetchError = error;
      }

      // If that fails, try with more complete headers
      if (!response || !response.ok) {
        try {
          response = await fetch(url, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
              'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
              'Accept-Language': 'en-US,en;q=0.9',
              'Accept-Encoding': 'gzip, deflate, br',
              'DNT': '1',
              'Connection': 'keep-alive',
              'Upgrade-Insecure-Requests': '1',
            },
          });
        } catch (error) {
          fetchError = error;
        }
      }

      if (!response || !response.ok) {
        const statusText = response?.statusText || 'Network error';
        const status = response?.status || 'Unknown';
        
        // For certain error codes, provide more helpful messages
        if (status === 520 || status === 403 || status === 429) {
          return {
            success: false,
            title: 'Website Access Blocked',
            error: `This website (${status}: ${statusText}) appears to block automated access. Try copying and pasting the content manually, or look for an alternative URL like a PDF version or cached page.`
          };
        }
        
        return {
          success: false,
          title: 'Website Access Failed',
          error: `Unable to access website (${status}: ${statusText}). The site may be blocking automated access or temporarily unavailable.`
        };
      }

      const html = await response.text();
      
      // Use cheerio to extract text content - import dynamically
      const cheerio = await import('cheerio');
      const $ = cheerio.load(html);
      
      // Remove scripts and styles
      $('script, style').remove();
      
      // Extract title
      const title = $('title').text().trim() || $('h1').first().text().trim() || 'Web Import';
      
      // Extract main content
      const content = $('main, article, .content, .post, .entry, body')
        .first()
        .text()
        .trim()
        .replace(/\s+/g, ' ')
        .substring(0, 5000); // Limit to 5000 characters

      return {
        success: true,
        title,
        content
      };
    } catch (error) {
      console.error('Web content extraction error:', error);
      return {
        success: false,
        title: 'Web Import Failed',
        error: error instanceof Error ? error.message : 'Failed to extract content from web page'
      };
    }
  }
}