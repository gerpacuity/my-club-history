import { useState, useRef, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Card, CardContent } from '@/components/ui/card';

interface AudioRecorderProps {
  onRecordingComplete: (audioBlob: Blob) => void;
  maxDuration?: number; // in seconds
  className?: string;
}

export function AudioRecorder({ 
  onRecordingComplete, 
  maxDuration = 1200, // 20 minutes default
  className 
}: AudioRecorderProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const startRecording = useCallback(async () => {
    try {
      setError(null);
      
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: 16000
        } 
      });
      
      streamRef.current = stream;
      chunksRef.current = [];

      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: 'audio/webm;codecs=opus'
      });
      
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(chunksRef.current, { type: 'audio/webm' });
        onRecordingComplete(audioBlob);
        cleanup();
      };

      mediaRecorder.start(1000); // Collect data every second
      setIsRecording(true);
      setDuration(0);

      // Start duration counter
      intervalRef.current = setInterval(() => {
        setDuration(prev => {
          const newDuration = prev + 1;
          
          // Auto-stop at max duration
          if (newDuration >= maxDuration) {
            stopRecording();
            return maxDuration;
          }
          
          return newDuration;
        });
      }, 1000);

    } catch (err) {
      console.error('Error accessing microphone:', err);
      setError('Unable to access microphone. Please check permissions.');
    }
  }, [maxDuration, onRecordingComplete]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  }, [isRecording]);

  const cleanup = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    
    mediaRecorderRef.current = null;
    setDuration(0);
  }, []);

  const formatDuration = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const progressPercentage = (duration / maxDuration) * 100;

  return (
    <Card className={className}>
      <CardContent className="pt-6">
        <div className="text-center space-y-4">
          {error && (
            <div className="text-sm text-red-600 bg-red-50 p-3 rounded-lg">
              {error}
            </div>
          )}
          
          <div className="flex flex-col items-center space-y-4">
            <div 
              className={`w-24 h-24 rounded-full flex items-center justify-center cursor-pointer transition-all duration-200 ${
                isRecording 
                  ? 'bg-red-500 hover:bg-red-600 animate-pulse' 
                  : 'bg-gray-100 hover:bg-gray-200'
              }`}
              onClick={isRecording ? stopRecording : startRecording}
              data-testid={isRecording ? "button-stop-recording" : "button-start-recording"}
            >
              <i className={`fas ${isRecording ? 'fa-stop' : 'fa-microphone'} text-3xl ${
                isRecording ? 'text-white' : 'text-gray-600'
              }`}></i>
            </div>

            {isRecording ? (
              <div className="space-y-3 w-full">
                <div className="flex items-center justify-center space-x-4">
                  <div className="flex space-x-1">
                    {[...Array(4)].map((_, i) => (
                      <div 
                        key={i}
                        className="w-1 bg-red-500 rounded animate-pulse"
                        style={{
                          height: `${12 + Math.random() * 16}px`,
                          animationDelay: `${i * 0.1}s`
                        }}
                      />
                    ))}
                  </div>
                  <span className="text-lg font-medium text-gray-700" data-testid="text-recording-duration">
                    {formatDuration(duration)}
                  </span>
                </div>
                
                <Progress value={progressPercentage} className="w-full" />
                
                <p className="text-sm text-gray-600">
                  Recording... Click to stop
                </p>
                
                {duration > maxDuration * 0.9 && (
                  <p className="text-sm text-amber-600">
                    ⚠️ Approaching maximum duration
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-gray-600">
                  Click to start recording
                </p>
                <div className="text-xs text-gray-500 bg-yellow-50 p-3 rounded-lg">
                  <i className="fas fa-lightbulb mr-1"></i>
                  <strong>Tip:</strong> Quiet room, phone 6–10 inches from mouth, speak steadily
                </div>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
