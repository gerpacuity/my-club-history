import { useState } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Upload, FileAudio, Loader2 } from "lucide-react";

interface ObjectUploaderProps {
  maxFileSize?: number;
  onUploadComplete: (uploadURL: string) => void;
  onUploadError?: (error: string) => void;
  buttonClassName?: string;
  children?: ReactNode;
  accept?: string;
}

/**
 * A file upload component for audio files using Replit Object Storage
 */
export function ObjectUploader({
  maxFileSize = 20 * 1024 * 1024, // 20MB default
  onUploadComplete,
  onUploadError,
  buttonClassName,
  children,
  accept = "audio/*"
}: ObjectUploaderProps) {
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Validate file size
    if (file.size > maxFileSize) {
      const sizeMB = Math.round(maxFileSize / 1024 / 1024);
      onUploadError?.(`File size must be less than ${sizeMB}MB`);
      return;
    }

    try {
      setUploading(true);
      setUploadProgress(0);

      // Get upload URL from backend
      const urlResponse = await fetch('/api/upload/url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });

      if (!urlResponse.ok) {
        throw new Error('Failed to get upload URL');
      }

      const { uploadURL } = await urlResponse.json();

      // Upload file directly to object storage
      const uploadResponse = await fetch(uploadURL, {
        method: 'PUT',
        body: file,
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
        }
      });

      if (!uploadResponse.ok) {
        throw new Error('Failed to upload file');
      }

      setUploadProgress(100);
      onUploadComplete(uploadURL);
    } catch (error) {
      console.error('Upload error:', error);
      onUploadError?.(error instanceof Error ? error.message : 'Upload failed');
    } finally {
      setUploading(false);
      setUploadProgress(0);
      // Reset file input
      event.target.value = '';
    }
  };

  return (
    <div>
      <input
        type="file"
        accept={accept}
        onChange={handleFileSelect}
        style={{ display: 'none' }}
        id="audio-file-input"
        disabled={uploading}
      />
      <label htmlFor="audio-file-input">
        <Button
          type="button"
          disabled={uploading}
          className={buttonClassName}
          asChild
        >
          <div className="cursor-pointer">
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Uploading... {uploadProgress}%
              </>
            ) : children ? (
              children
            ) : (
              <>
                <FileAudio className="h-4 w-4 mr-2" />
                Select Audio File
              </>
            )}
          </div>
        </Button>
      </label>
    </div>
  );
}