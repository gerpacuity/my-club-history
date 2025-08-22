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
import { useCreateSubmission, useCreateItem, useUploadUrl } from '@/hooks/use-submissions';
import { insertSubmissionSchema } from '@shared/schema';
import { Upload, Info, Shield, X, CloudUpload, Music2 } from 'lucide-react';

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

  const onSubmit = async (data: UploadFormData) => {
    if (uploadedFiles.length === 0) {
      toast({
        title: "No Files",
        description: "Please upload at least one audio file",
        variant: "destructive"
      });
      return;
    }

    setIsSubmitting(true);

    try {
      // Create submissions for each uploaded file
      for (const file of uploadedFiles) {
        const submissionData = {
          ...data,
          audioFileURL: file.url,
          audio_file_path: file.url,
          userEmail: 'user@herobooks.local' // Simple email for development
        };

        console.log('Creating submission with data:', submissionData);
        
        await createSubmission.mutateAsync(submissionData);
      }

      toast({
        title: "Story Submitted!",
        description: "Your story has been uploaded and will be transcribed soon.",
        variant: "default"
      });

      // Reset form
      form.reset();
      setUploadedFiles([]);
    } catch (error) {
      console.error('Submission error:', error);
      toast({
        title: "Submission Failed", 
        description: "There was an error submitting your story. Please try again.",
        variant: "destructive"
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const removeFile = (index: number) => {
    setUploadedFiles(prev => prev.filter((_, i) => i !== index));
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      <div className="container mx-auto px-4 py-8 max-w-6xl">
        {/* Header */}
        <div className="text-center mb-12">
          <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">
            Share Your Community Story
          </h1>
          <p className="text-xl text-gray-600 max-w-3xl mx-auto leading-relaxed">
            Upload your audio recordings to contribute to our community's living history. 
            Your stories will be transcribed and preserved for future generations.
          </p>
        </div>

        <div className="grid lg:grid-cols-2 gap-8">
          {/* Upload Section */}
          <div className="space-y-6">
            {/* Audio Upload */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center">
                  <Music2 className="mr-3 h-5 w-5 text-primary" />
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

            {/* Photos & Documents Upload */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center">
                  <Upload className="mr-3 h-5 w-5 text-primary" />
                  Photos & Documents
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ObjectUploader
                  maxNumberOfFiles={10}
                  maxFileSize={50 * 1024 * 1024} // 50MB
                  onGetUploadParameters={handleFileUpload}
                  onComplete={handleUploadComplete}
                  buttonClassName="w-full h-24 border-2 border-dashed border-gray-300 hover:border-primary transition-colors"
                >
                  <div className="text-center">
                    <Upload className="h-8 w-8 text-gray-400 mb-2 mx-auto" />
                    <p className="text-sm font-medium text-gray-900 mb-1">Upload supporting materials</p>
                    <p className="text-xs text-gray-500">Photos, documents, or other files</p>
                  </div>
                </ObjectUploader>
                <div className="mt-3 text-xs text-gray-500 flex items-center">
                  <Info className="mr-1 h-3 w-3" />
                  Supported: JPG, PNG, PDF, DOC, TXT (max 50MB each)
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
                          <Music2 className="h-4 w-4 text-primary" />
                          <span className="text-sm font-medium">{file.name}</span>
                        </div>
                        <Button 
                          variant="ghost" 
                          size="sm"
                          onClick={() => removeFile(index)}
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
                      name="credit_name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Credit As</FormLabel>
                          <FormControl>
                            <Input 
                              placeholder="How should we credit you? (optional)" 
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
                      name="notes"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Additional Notes</FormLabel>
                          <FormControl>
                            <Textarea 
                              placeholder="Any additional context or notes..." 
                              className="min-h-20"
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

                {/* Consent & Submit */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center">
                      <Shield className="mr-3 h-5 w-5 text-green-600" />
                      Rights & Consent
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <FormField
                      control={form.control}
                      name="has_consent"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                          <FormControl>
                            <Checkbox
                              checked={field.value}
                              onCheckedChange={field.onChange}
                              data-testid="checkbox-consent"
                            />
                          </FormControl>
                          <div className="space-y-1 leading-none">
                            <FormLabel className="text-sm font-medium">
                              I have permission to share this story *
                            </FormLabel>
                            <p className="text-xs text-gray-500">
                              I confirm that I have the right to share this content and that all contributors 
                              have given consent for their stories to be transcribed and included in the community history project.
                            </p>
                            <FormMessage />
                          </div>
                        </FormItem>
                      )}
                    />

                    <Button 
                      type="submit" 
                      size="lg" 
                      className="w-full" 
                      disabled={isSubmitting || uploadedFiles.length === 0}
                      data-testid="button-submit-story"
                    >
                      {isSubmitting ? (
                        <>
                          <Upload className="mr-2 h-4 w-4 animate-spin" />
                          Uploading Story...
                        </>
                      ) : (
                        <>
                          <Upload className="mr-2 h-4 w-4" />
                          Submit Story
                        </>
                      )}
                    </Button>
                  </CardContent>
                </Card>
              </form>
            </Form>
          </div>
        </div>
      </div>
    </div>
  );
}