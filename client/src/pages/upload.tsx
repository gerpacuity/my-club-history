import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useLocation } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { useToast } from '@/hooks/use-toast';
import { ObjectUploader } from '@/components/ObjectUploader';
import { useCreateSubmission, useCreateItem, useUploadUrl } from '@/hooks/use-submissions';
import { insertSubmissionSchema } from '@shared/schema';
import { 
  Upload, Info, Shield, X, CloudUpload, Music2, Camera, FileText, 
  CheckCircle, ArrowRight, Plus, Edit3, Users, MapPin, Calendar
} from 'lucide-react';

const uploadFormSchema = insertSubmissionSchema.extend({
  has_consent: z.boolean().refine(val => val === true, {
    message: "You must provide consent to continue"
  }),
  time_period: z.string().optional(),
  location: z.string().optional(),
  notes: z.string().optional()
});

type UploadFormData = z.infer<typeof uploadFormSchema>;

interface FileWithMetadata {
  url: string;
  type: 'audio' | 'photo' | 'document';
  name: string;
  metadata?: {
    caption?: string;
    dateTaken?: string;
    location?: string;
    peopleInPhoto?: string;
    documentType?: string;
    documentDate?: string;
    documentAuthor?: string;
    documentDescription?: string;
    relationToStory?: string;
  };
}

export default function UploadPage() {
  const [location] = useLocation();
  const urlParams = new URLSearchParams(location.split('?')[1] || '');
  const projectParam = urlParams.get('project');
  
  const [uploadedFiles, setUploadedFiles] = useState<FileWithMetadata[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedFileForMetadata, setSelectedFileForMetadata] = useState<number | null>(null);
  const [currentStep, setCurrentStep] = useState(projectParam ? 2 : 1); // 1: Select Project, 2: Upload, 3: Details, 4: Review
  const [selectedProject, setSelectedProject] = useState<string>(projectParam || '');
  
  // Fetch project details if project is pre-selected
  const { data: projectData } = useQuery({
    queryKey: ['/api/book-projects', selectedProject],
    enabled: !!selectedProject
  });
  
  // Fetch all projects for selection
  const { data: projectsData } = useQuery({
    queryKey: ['/api/book-projects']
  });
  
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
      
      if (!response || !response.uploadUrl) {
        throw new Error('No upload URL received from server');
      }
      
      return {
        method: 'PUT' as const,
        url: response.uploadUrl
      };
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

  const determineFileType = (fileName: string, mimeType?: string): 'audio' | 'photo' | 'document' => {
    const ext = fileName.toLowerCase().split('.').pop() || '';
    const mime = mimeType?.toLowerCase() || '';
    
    if (['mp3', 'wav', 'm4a', 'flac', 'webm', 'aac', 'ogg'].includes(ext) || mime.startsWith('audio/')) {
      return 'audio';
    }
    
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'bmp'].includes(ext) || mime.startsWith('image/')) {
      return 'photo';
    }
    
    return 'document';
  };

  const handleUploadComplete = async (result: any) => {
    try {
      const file = result.successful[0];
      if (file) {
        const signedUrl = result.successful[0]?.response?.uploadURL;
        const cleanUrl = signedUrl ? signedUrl.split('?')[0] : '';
        const objectPath = cleanUrl.replace(/.*\.private\//, '/objects/');
        const fileType = determineFileType(file.name, file.meta?.type);
        
        const fileInfo: FileWithMetadata = {
          url: objectPath,
          type: fileType,
          name: file.name
        };
        
        setUploadedFiles(prev => [...prev, fileInfo]);
        
        if (fileType !== 'audio') {
          setSelectedFileForMetadata(uploadedFiles.length);
        }
        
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
      for (const file of uploadedFiles) {
        const submissionData = {
          ...data,
          audioFileURL: file.url,
          audio_file_path: file.url,
          userEmail: 'user@herobooks.local'
        };

        await createSubmission.mutateAsync(submissionData);
      }

      toast({
        title: "Story Submitted!",
        description: "Your story has been uploaded and will be transcribed soon.",
        variant: "default"
      });

      form.reset();
      setUploadedFiles([]);
      setCurrentStep(1);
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
    if (selectedFileForMetadata === index) {
      setSelectedFileForMetadata(null);
    }
  };

  const updateFileMetadata = (index: number, metadata: FileWithMetadata['metadata']) => {
    setUploadedFiles(prev => prev.map((file, i) => 
      i === index ? { ...file, metadata } : file
    ));
  };

  const getFileIcon = (type: string) => {
    switch (type) {
      case 'audio': return <Music2 className="h-5 w-5 text-indigo-600" />;
      case 'photo': return <Camera className="h-5 w-5 text-emerald-600" />;
      case 'document': return <FileText className="h-5 w-5 text-blue-600" />;
      default: return <Upload className="h-5 w-5 text-gray-600" />;
    }
  };

  const stepProgress = Math.round((currentStep / 3) * 100);
  const hasAudioFiles = uploadedFiles.some(f => f.type === 'audio');

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-purple-50">
      {/* Hero Section */}
      <div className="bg-white border-b border-gray-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="text-center">
            <div className="inline-flex items-center px-4 py-2 rounded-full bg-indigo-100 text-indigo-800 text-sm font-medium mb-6">
              <Plus className="h-4 w-4 mr-2" />
              Share Your Story
            </div>
            <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">
              Preserve Community History
            </h1>
            <p className="text-xl text-gray-600 max-w-2xl mx-auto">
              Upload audio recordings and supporting materials to create lasting documentation of our shared experiences.
            </p>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Progress Steps */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center space-x-2">
              <h2 className="text-lg font-semibold text-gray-900">Upload Progress</h2>
              <Badge variant={currentStep === 3 ? "default" : "secondary"}>
                Step {currentStep} of 3
              </Badge>
            </div>
            <div className="text-sm text-gray-500">
              {stepProgress}% complete
            </div>
          </div>
          <Progress value={stepProgress} className="h-2" />
          
          <div className="flex justify-between mt-3 text-sm">
            <div className={`flex items-center ${currentStep >= 1 ? 'text-indigo-600' : 'text-gray-400'}`}>
              {currentStep > 1 ? <CheckCircle className="h-4 w-4 mr-1" /> : <div className="w-4 h-4 rounded-full border-2 border-current mr-1" />}
              Upload Files
            </div>
            <div className={`flex items-center ${currentStep >= 2 ? 'text-indigo-600' : 'text-gray-400'}`}>
              {currentStep > 2 ? <CheckCircle className="h-4 w-4 mr-1" /> : <div className="w-4 h-4 rounded-full border-2 border-current mr-1" />}
              Story Details
            </div>
            <div className={`flex items-center ${currentStep >= 3 ? 'text-indigo-600' : 'text-gray-400'}`}>
              <div className="w-4 h-4 rounded-full border-2 border-current mr-1" />
              Review & Submit
            </div>
          </div>
        </div>

        {/* Step 1: File Upload */}
        {currentStep === 1 && (
          <div className="grid md:grid-cols-2 gap-6">
            {/* Primary Audio Upload */}
            <Card className="border-2 border-indigo-200 bg-indigo-50/30">
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center text-indigo-900">
                  <Music2 className="mr-3 h-6 w-6 text-indigo-600" />
                  Audio Recording
                  <Badge className="ml-auto bg-indigo-600">Required</Badge>
                </CardTitle>
                <p className="text-sm text-indigo-700">Upload your main story recording</p>
              </CardHeader>
              <CardContent>
                <ObjectUploader
                  maxNumberOfFiles={3}
                  maxFileSize={100 * 1024 * 1024}
                  onGetUploadParameters={handleFileUpload}
                  onComplete={handleUploadComplete}
                  buttonClassName="w-full h-40 border-2 border-dashed border-indigo-300 hover:border-indigo-400 bg-white hover:bg-indigo-50/50 transition-all duration-200 rounded-xl"
                >
                  <div className="text-center">
                    <CloudUpload className="h-16 w-16 text-indigo-400 mb-4 mx-auto" />
                    <p className="text-lg font-semibold text-indigo-900 mb-2">Drop audio files here</p>
                    <p className="text-sm text-indigo-600">or click to browse • Max 100MB</p>
                    <div className="mt-3 text-xs text-indigo-500">
                      MP3, WAV, M4A, FLAC, WebM supported
                    </div>
                  </div>
                </ObjectUploader>
              </CardContent>
            </Card>

            {/* Supporting Materials */}
            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center">
                  <Upload className="mr-3 h-6 w-6 text-gray-600" />
                  Supporting Materials
                  <Badge variant="outline" className="ml-auto">Optional</Badge>
                </CardTitle>
                <p className="text-sm text-gray-600">Photos, documents, and other files</p>
              </CardHeader>
              <CardContent>
                <ObjectUploader
                  maxNumberOfFiles={10}
                  maxFileSize={50 * 1024 * 1024}
                  onGetUploadParameters={handleFileUpload}
                  onComplete={handleUploadComplete}
                  buttonClassName="w-full h-32 border-2 border-dashed border-gray-300 hover:border-gray-400 bg-gray-50 hover:bg-gray-100 transition-all duration-200 rounded-xl"
                >
                  <div className="text-center">
                    <Plus className="h-12 w-12 text-gray-400 mb-3 mx-auto" />
                    <p className="text-sm font-medium text-gray-700 mb-1">Add supporting files</p>
                    <p className="text-xs text-gray-500">Photos, PDFs, documents • Max 50MB each</p>
                  </div>
                </ObjectUploader>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Uploaded Files Preview */}
        {uploadedFiles.length > 0 && (
          <Card className="mt-6">
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>Uploaded Files ({uploadedFiles.length})</span>
                <Badge variant={hasAudioFiles ? "default" : "destructive"}>
                  {hasAudioFiles ? "Ready to proceed" : "Audio required"}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3">
                {uploadedFiles.map((file, index) => (
                  <div key={index}>
                    <div className="flex items-center justify-between p-4 bg-white rounded-lg border border-gray-200 hover:border-gray-300 transition-colors">
                      <div className="flex items-center space-x-4">
                        <div className="flex-shrink-0">
                          {getFileIcon(file.type)}
                        </div>
                        <div className="flex-grow min-w-0">
                          <p className="font-medium text-gray-900 truncate">{file.name}</p>
                          <div className="flex items-center mt-1 text-sm text-gray-500">
                            <Badge variant="outline" className="text-xs capitalize">
                              {file.type}
                            </Badge>
                            {file.metadata && (
                              <Badge variant="secondary" className="ml-2 text-xs">
                                Details added
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center space-x-2">
                        {(file.type === 'photo' || file.type === 'document') && (
                          <Button 
                            variant="ghost" 
                            size="sm"
                            onClick={() => setSelectedFileForMetadata(
                              selectedFileForMetadata === index ? null : index
                            )}
                            data-testid={`button-metadata-file-${index}`}
                          >
                            <Edit3 className="h-4 w-4" />
                          </Button>
                        )}
                        <Button 
                          variant="ghost" 
                          size="sm"
                          onClick={() => removeFile(index)}
                          data-testid={`button-remove-file-${index}`}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                    
                    {selectedFileForMetadata === index && (
                      <div className="mt-3 ml-4">
                        <FileMetadataForm 
                          file={file}
                          onSave={(metadata) => {
                            updateFileMetadata(index, metadata);
                            setSelectedFileForMetadata(null);
                          }}
                          onCancel={() => setSelectedFileForMetadata(null)}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Step Navigation */}
        <div className="flex justify-between items-center mt-8">
          <div>
            {currentStep > 1 && (
              <Button variant="outline" onClick={() => setCurrentStep(currentStep - 1)}>
                Back
              </Button>
            )}
          </div>
          <div>
            {currentStep === 1 && hasAudioFiles && (
              <Button onClick={() => setCurrentStep(2)} className="bg-indigo-600 hover:bg-indigo-700">
                Continue to Details
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        {/* Step 2: Story Details Form */}
        {currentStep === 2 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center">
                <Edit3 className="mr-3 h-6 w-6 text-indigo-600" />
                Story Details
              </CardTitle>
              <p className="text-sm text-gray-600">Tell us about your story and the people involved</p>
            </CardHeader>
            <CardContent>
              <Form {...form}>
                <form className="space-y-6">
                  <div className="grid md:grid-cols-2 gap-6">
                    <FormField
                      control={form.control}
                      name="title"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-base font-semibold">Story Title *</FormLabel>
                          <FormControl>
                            <Input 
                              placeholder="What is this story about?" 
                              {...field} 
                              className="h-12"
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
                          <FormLabel className="text-base font-semibold flex items-center">
                            <Users className="h-4 w-4 mr-2" />
                            Contributors *
                          </FormLabel>
                          <FormControl>
                            <Input 
                              placeholder="Who told this story?" 
                              {...field} 
                              className="h-12"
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
                          <FormLabel className="text-base font-semibold flex items-center">
                            <Calendar className="h-4 w-4 mr-2" />
                            Time Period
                          </FormLabel>
                          <FormControl>
                            <Input 
                              placeholder="When did this take place?" 
                              {...field} 
                              className="h-12"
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
                          <FormLabel className="text-base font-semibold flex items-center">
                            <MapPin className="h-4 w-4 mr-2" />
                            Location
                          </FormLabel>
                          <FormControl>
                            <Input 
                              placeholder="Where did this happen?" 
                              {...field} 
                              className="h-12"
                              data-testid="input-location"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <FormField
                    control={form.control}
                    name="credit_name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-base font-semibold">Credit As</FormLabel>
                        <FormControl>
                          <Input 
                            placeholder="How should we credit you? (optional)" 
                            {...field} 
                            className="h-12"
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
                        <FormLabel className="text-base font-semibold">Additional Notes</FormLabel>
                        <FormControl>
                          <Textarea 
                            placeholder="Any additional context, background information, or notes about this story..." 
                            className="min-h-32 resize-none"
                            {...field} 
                            data-testid="textarea-notes"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </form>
              </Form>
            </CardContent>
            <div className="flex justify-between items-center p-6 bg-gray-50 border-t">
              <Button variant="outline" onClick={() => setCurrentStep(1)}>
                Back to Files
              </Button>
              <Button onClick={() => setCurrentStep(3)} className="bg-indigo-600 hover:bg-indigo-700">
                Review Submission
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </Card>
        )}

        {/* Step 3: Review & Submit */}
        {currentStep === 3 && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center">
                  <Shield className="mr-3 h-6 w-6 text-green-600" />
                  Rights & Consent
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Form {...form}>
                  <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                    <FormField
                      control={form.control}
                      name="has_consent"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-lg border border-green-200 bg-green-50/50 p-6">
                          <FormControl>
                            <Checkbox
                              checked={field.value}
                              onCheckedChange={field.onChange}
                              data-testid="checkbox-consent"
                              className="border-green-600 data-[state=checked]:bg-green-600"
                            />
                          </FormControl>
                          <div className="space-y-2">
                            <FormLabel className="text-base font-semibold text-green-900">
                              I have permission to share this story *
                            </FormLabel>
                            <p className="text-sm text-green-800 leading-relaxed">
                              I confirm that I have the right to share this content and that all contributors 
                              have given consent for their stories to be transcribed and included in the community history project.
                              This content will be processed using AI transcription services and may be reviewed by community moderators.
                            </p>
                            <FormMessage />
                          </div>
                        </FormItem>
                      )}
                    />

                    <div className="bg-white rounded-lg border p-6">
                      <h3 className="text-lg font-semibold mb-4">Submission Summary</h3>
                      <div className="space-y-3 text-sm">
                        <div className="flex justify-between">
                          <span className="text-gray-600">Files to upload:</span>
                          <span className="font-medium">{uploadedFiles.length}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-600">Audio recordings:</span>
                          <span className="font-medium">{uploadedFiles.filter(f => f.type === 'audio').length}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-600">Supporting materials:</span>
                          <span className="font-medium">{uploadedFiles.filter(f => f.type !== 'audio').length}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-600">Story title:</span>
                          <span className="font-medium">{form.watch('title') || 'Not provided'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex space-x-4">
                      <Button 
                        type="button"
                        variant="outline" 
                        onClick={() => setCurrentStep(2)}
                        className="flex-1"
                      >
                        Back to Details
                      </Button>
                      <Button 
                        type="submit" 
                        size="lg" 
                        className="flex-1 bg-green-600 hover:bg-green-700"
                        disabled={isSubmitting || !form.watch('has_consent')}
                        data-testid="button-submit-story"
                      >
                        {isSubmitting ? (
                          <>
                            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2" />
                            Submitting...
                          </>
                        ) : (
                          <>
                            <CheckCircle className="mr-2 h-5 w-5" />
                            Submit Story
                          </>
                        )}
                      </Button>
                    </div>
                  </form>
                </Form>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

// Metadata form component (same as before but with updated styling)
interface FileMetadataFormProps {
  file: FileWithMetadata;
  onSave: (metadata: FileWithMetadata['metadata']) => void;
  onCancel: () => void;
}

function FileMetadataForm({ file, onSave, onCancel }: FileMetadataFormProps) {
  const [metadata, setMetadata] = useState(file.metadata || {});

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(metadata);
  };

  if (file.type === 'photo') {
    return (
      <Card className="bg-emerald-50 border-emerald-200">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm flex items-center">
            <Camera className="h-4 w-4 mr-2 text-emerald-600" />
            Photo Details
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-sm font-medium text-gray-700">Caption/Description</label>
              <Input
                placeholder="What does this photo show?"
                value={metadata.caption || ''}
                onChange={(e) => setMetadata(prev => ({ ...prev, caption: e.target.value }))}
                className="mt-1"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-gray-700">Date Taken</label>
                <Input
                  placeholder="When was this taken?"
                  value={metadata.dateTaken || ''}
                  onChange={(e) => setMetadata(prev => ({ ...prev, dateTaken: e.target.value }))}
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700">Location</label>
                <Input
                  placeholder="Where was this taken?"
                  value={metadata.location || ''}
                  onChange={(e) => setMetadata(prev => ({ ...prev, location: e.target.value }))}
                  className="mt-1"
                />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700">People in Photo</label>
              <Input
                placeholder="Names of people shown (if any)"
                value={metadata.peopleInPhoto || ''}
                onChange={(e) => setMetadata(prev => ({ ...prev, peopleInPhoto: e.target.value }))}
                className="mt-1"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700">Connection to Story</label>
              <Textarea
                placeholder="How does this photo relate to the main story?"
                value={metadata.relationToStory || ''}
                onChange={(e) => setMetadata(prev => ({ ...prev, relationToStory: e.target.value }))}
                className="mt-1 min-h-20 resize-none"
              />
            </div>
            <div className="flex space-x-2 pt-2">
              <Button type="submit" size="sm" className="flex-1 bg-emerald-600 hover:bg-emerald-700">
                Save Details
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={onCancel}>
                Cancel
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    );
  }

  if (file.type === 'document') {
    return (
      <Card className="bg-blue-50 border-blue-200">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm flex items-center">
            <FileText className="h-4 w-4 mr-2 text-blue-600" />
            Document Details
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-sm font-medium text-gray-700">Document Type</label>
              <Select 
                value={metadata.documentType || ''} 
                onValueChange={(value) => setMetadata(prev => ({ ...prev, documentType: value }))}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Select document type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="letter">Letter</SelectItem>
                  <SelectItem value="newspaper">Newspaper Clipping</SelectItem>
                  <SelectItem value="certificate">Certificate</SelectItem>
                  <SelectItem value="record">Official Record</SelectItem>
                  <SelectItem value="diary">Diary Entry</SelectItem>
                  <SelectItem value="receipt">Receipt/Invoice</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-gray-700">Document Date</label>
                <Input
                  placeholder="Date of document"
                  value={metadata.documentDate || ''}
                  onChange={(e) => setMetadata(prev => ({ ...prev, documentDate: e.target.value }))}
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700">Author/Source</label>
                <Input
                  placeholder="Who wrote/created this?"
                  value={metadata.documentAuthor || ''}
                  onChange={(e) => setMetadata(prev => ({ ...prev, documentAuthor: e.target.value }))}
                  className="mt-1"
                />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700">Document Description</label>
              <Textarea
                placeholder="Brief description of the document contents"
                value={metadata.documentDescription || ''}
                onChange={(e) => setMetadata(prev => ({ ...prev, documentDescription: e.target.value }))}
                className="mt-1 min-h-20 resize-none"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700">Connection to Story</label>
              <Textarea
                placeholder="How does this document relate to the main story?"
                value={metadata.relationToStory || ''}
                onChange={(e) => setMetadata(prev => ({ ...prev, relationToStory: e.target.value }))}
                className="mt-1 min-h-20 resize-none"
              />
            </div>
            <div className="flex space-x-2 pt-2">
              <Button type="submit" size="sm" className="flex-1 bg-blue-600 hover:bg-blue-700">
                Save Details
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={onCancel}>
                Cancel
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    );
  }

  return null;
}