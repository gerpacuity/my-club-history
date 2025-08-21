import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { ObjectUploader } from '@/components/ObjectUploader';
import { AudioRecorder } from '@/components/AudioRecorder';
import { useCreateSubmission, useCreateItem, useUploadUrl } from '@/hooks/use-submissions';
import { insertSubmissionSchema } from '@shared/schema';
import { Upload, Music, Info, Camera, FileText, Shield, X, CloudUpload } from 'lucide-react';

const uploadFormSchema = insertSubmissionSchema.extend({
  has_consent: z.boolean().refine(val => val === true, {
    message: "You must provide consent to continue"
  }),
  time_period: z.string().optional(),
  location: z.string().optional(),
  notes: z.string().optional()
});

type UploadFormData = z.infer<typeof uploadFormSchema>;

export default function UploadPage() {
  const [uploadedFiles, setUploadedFiles] = useState<Array<{ url: string; type: string; name: string }>>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  const { toast } = useToast();
  const createSubmission = useCreateSubmission();
  const createItem = useCreateItem();
  const getUploadUrl = useUploadUrl();

  const form = useForm<UploadFormData>({
    resolver: zodResolver(uploadFormSchema),
    defaultValues: {
      title: '',
      contributor_name: '',
      credit_name: '',
      time_period: '',
      location: '',
      notes: '',
      has_consent: false
    }
  });

  const handleFileUpload = async () => {
    try {
      const response = await getUploadUrl.mutateAsync({ 
        fileName: `upload-${Date.now()}`,
        fileType: 'audio/*'
      });
      
      console.log('Upload URL response:', response);
      
      if (!response || !response.uploadUrl) {
        throw new Error('No upload URL received from server');
      }
      
      const result = {
        method: 'PUT' as const,
        url: response.uploadUrl
      };
      
      console.log('Returning upload parameters:', result);
      return result;
    } catch (error) {
      console.error('Upload URL error:', error);
      toast({
        title: "Upload Error",
        description: "Failed to get upload URL",
        variant: "destructive"
      });
      throw error;
    }
  };

  const handleUploadComplete = async (result: any) => {
    try {
      const file = result.successful[0];
      if (file) {
        // Extract the clean URL from the signed URL (remove query parameters for storage)
        const signedUrl = result.successful[0]?.response?.uploadURL;
        const cleanUrl = signedUrl ? signedUrl.split('?')[0] : '';
        
        // Create object entity path format: /objects/uploads/[uuid]
        const objectPath = cleanUrl.replace(/.*\.private\//, '/objects/');
        
        const fileInfo = {
          url: objectPath,
          type: 'audio',
          name: file.name
        };
        
        console.log('Processed upload:', { signedUrl, cleanUrl, objectPath, fileInfo });
        
        setUploadedFiles(prev => [...prev, fileInfo]);
        
        toast({
          title: "File Uploaded",
          description: `${file.name} uploaded successfully`
        });
      }
    } catch (error) {
      console.error('Upload completion error:', error);
      toast({
        title: "Upload Error",
        description: "Failed to process uploaded file",
        variant: "destructive"
      });
    }
  };

  const handleRecordingComplete = async (audioBlob: Blob) => {
    try {
      const fileName = `recording-${Date.now()}.webm`;
      
      // Get upload URL
      const { uploadUrl } = await getUploadUrl.mutateAsync({ 
        fileName,
        fileType: 'audio/webm'
      });

      // Upload the blob
      const response = await fetch(uploadUrl, {
        method: 'PUT',
        body: audioBlob,
        headers: {
          'Content-Type': 'audio/webm'
        }
      });

      if (!response.ok) {
        throw new Error('Upload failed');
      }

      const fileInfo = {
        url: uploadUrl.split('?')[0], // Remove query params to get clean URL
        type: 'audio',
        name: fileName
      };
      
      setUploadedFiles(prev => [...prev, fileInfo]);
      
      toast({
        title: "Recording Saved",
        description: "Your audio recording has been uploaded successfully"
      });
    } catch (error) {
      console.error('Recording upload error:', error);
      toast({
        title: "Upload Error",
        description: "Failed to upload recording",
        variant: "destructive"
      });
    }
  };

  const onSubmit = async (data: UploadFormData) => {
    if (uploadedFiles.length === 0) {
      toast({
        title: "No Files",
        description: "Please upload at least one audio file or recording",
        variant: "destructive"
      });
      return;
    }

    setIsSubmitting(true);

    try {
      // Create submission with required fields
      const submissionData = {
        ...data,
        userEmail: `${data.contributor_name.toLowerCase().replace(/\s+/g, '.')}@herobooks.local`, // Create a valid email format
        audioFileURL: uploadedFiles[0]?.url, // Primary audio file
        audio_file_path: uploadedFiles[0]?.url // For the database schema
      };
      
      console.log('Creating submission with data:', submissionData);
      
      const submission = await createSubmission.mutateAsync(submissionData);
      
      toast({
        title: "Submission Created",
        description: `"${data.title}" has been submitted and will be processed shortly.`
      });

      // Reset form
      form.reset();
      setUploadedFiles([]);
      
    } catch (error) {
      console.error('Submission error:', error);
      toast({
        title: "Submission Error", 
        description: "Failed to create submission. Please try again.",
        variant: "destructive"
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center space-x-3 mb-6">
        <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center">
          <Upload className="h-5 w-5 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Upload Your Story</h1>
          <p className="text-sm text-gray-600">Share your community memories through audio, photos, and stories</p>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-8">
        {/* Upload Section */}
        <div className="space-y-6">
          {/* Audio Upload */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center">
                <Music className="mr-3 h-5 w-5 text-primary" />
                Upload Audio Recording
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ObjectUploader
                maxNumberOfFiles={5}
                maxFileSize={100 * 1024 * 1024} // 100MB
                onGetUploadParameters={handleFileUpload}
                onComplete={handleUploadComplete}
                buttonClassName="w-full h-32 border-2 border-dashed border-gray-300 hover:border-primary transition-colors"
              >
                <div className="text-center">
                  <CloudUpload className="h-12 w-12 text-gray-400 mb-4 mx-auto" />
                  <p className="text-lg font-medium text-gray-900 mb-2">Drop your audio file here</p>
                  <p className="text-sm text-gray-500 mb-4">or click to browse (max 100MB)</p>
                </div>
              </ObjectUploader>
              <div className="mt-4 text-xs text-gray-500 flex items-center">
                <Info className="mr-1 h-3 w-3" />
                Supported formats: MP3, WAV, M4A, FLAC, WebM
              </div>
            </CardContent>
          </Card>

          {/* Audio Recorder */}
          <AudioRecorder 
            onRecordingComplete={handleRecordingComplete}
            maxDuration={1200}
          />

          {/* Additional Content */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center">
                <Camera className="mr-3 h-5 w-5 text-accent" />
                Photos & Documents
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-4">
                <Button variant="outline" className="h-16 flex flex-col" data-testid="button-upload-photos">
                  <Camera className="h-8 w-8 text-gray-400 mb-2" />
                  <span className="text-sm font-medium">Upload Photos</span>
                </Button>
                <Button variant="outline" className="h-16 flex flex-col" data-testid="button-upload-documents">
                  <FileText className="h-8 w-8 text-gray-400 mb-2" />
                  <span className="text-sm font-medium">Upload Documents</span>
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Uploaded Files */}
          {uploadedFiles.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Uploaded Files</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {uploadedFiles.map((file, index) => (
                    <div key={index} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                      <div className="flex items-center space-x-3">
                        <Music className="h-4 w-4 text-primary" />
                        <span className="text-sm font-medium">{file.name}</span>
                      </div>
                      <Button 
                        variant="ghost" 
                        size="sm"
                        onClick={() => setUploadedFiles(prev => prev.filter((_, i) => i !== index))}
                        data-testid={`button-remove-file-${index}`}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Form Section */}
        <div className="space-y-6">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              {/* Story Details */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center">
                    <Info className="mr-3 h-5 w-5 text-primary" />
                    Story Details
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <FormField
                    control={form.control}
                    name="title"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Story Title *</FormLabel>
                        <FormControl>
                          <Input 
                            placeholder="What is this story about?" 
                            {...field} 
                            data-testid="input-story-title"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="contributor_name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Contributors *</FormLabel>
                        <FormControl>
                          <Input 
                            placeholder="Who told this story?" 
                            {...field} 
                            data-testid="input-contributor-name"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="time_period"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Time Period</FormLabel>
                        <FormControl>
                          <Input 
                            placeholder="When did this take place?" 
                            {...field} 
                            data-testid="input-time-period"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="location"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Location</FormLabel>
                        <FormControl>
                          <Input 
                            placeholder="Where did this happen?" 
                            {...field} 
                            data-testid="input-location"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="notes"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Additional Notes</FormLabel>
                        <FormControl>
                          <Textarea 
                            placeholder="Any additional context or details..." 
                            rows={3}
                            {...field} 
                            data-testid="textarea-notes"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </CardContent>
              </Card>

              {/* Rights & Consent */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center">
                    <Shield className="mr-3 h-5 w-5 text-secondary" />
                    Rights & Attribution
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <FormField
                    control={form.control}
                    name="credit_name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Credit Name *</FormLabel>
                        <FormControl>
                          <Input 
                            placeholder="How should we credit you?" 
                            {...field} 
                            data-testid="input-credit-name"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="has_consent"
                    render={({ field }) => (
                      <FormItem>
                        <div className="bg-blue-50 p-4 rounded-lg">
                          <div className="flex items-start space-x-3">
                            <FormControl>
                              <Checkbox 
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                data-testid="checkbox-consent"
                              />
                            </FormControl>
                            <div className="grid gap-1.5 leading-none">
                              <FormLabel className="text-sm text-gray-700 cursor-pointer">
                                <span className="font-medium">I confirm that:</span> I own or have permission to share this content, and I consent to Hero Books using it to create community history chapters. I understand I can delete my submission at any time.
                              </FormLabel>
                            </div>
                          </div>
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </CardContent>
              </Card>

              {/* Submit Button */}
              <Button 
                type="submit" 
                className="w-full bg-primary hover:bg-blue-700" 
                disabled={isSubmitting}
                data-testid="button-submit-story"
              >
                {isSubmitting ? (
                  <>
                    <i className="fas fa-spinner fa-spin mr-2"></i>
                    Submitting...
                  </>
                ) : (
                  <>
                    <i className="fas fa-upload mr-2"></i>
                    Submit Story
                  </>
                )}
              </Button>

              {/* GDPR Notice */}
              <div className="text-xs text-gray-500 text-center">
                <p>By submitting, you agree to our data retention policy. <a href="#" className="text-primary underline">Learn more</a></p>
              </div>
            </form>
          </Form>
        </div>
      </div>
    </div>
  );
}
