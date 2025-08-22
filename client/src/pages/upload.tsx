import { useState } from 'react';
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
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { ObjectUploader } from '@/components/ObjectUploader';
import { useCreateSubmission, useUploadUrl } from '@/hooks/use-submissions';
import { insertSubmissionSchema } from '@shared/schema';
import { 
  Upload, Shield, X, CloudUpload, Music2, Camera, FileText, 
  CheckCircle, ArrowRight, Plus, Edit3, BookOpen, ArrowLeft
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

  const handleFileSelected = (files: Array<{name: string, type: string, size: number, detectedType: 'audio' | 'photo' | 'document'}>) => {
    console.log('Files selected with types:', files);
    // Show immediate feedback about detected file types
    files.forEach(file => {
      toast({
        title: `${file.detectedType.charAt(0).toUpperCase() + file.detectedType.slice(1)} File Detected`,
        description: `${file.name} recognized as ${file.detectedType}`,
        variant: "default"
      });
    });
  };

  const handleUploadComplete = async (result: any) => {
    try {
      // Process ALL successful uploads, not just the first one
      const newFiles: FileWithMetadata[] = [];
      
      result.successful.forEach((file: any, index: number) => {
        // Debug: log the actual response structure
        console.log('Processing uploaded file:', file.name, 'Response keys:', Object.keys(file.response || {}));
        
        // For Uppy AWS S3, we need to reconstruct the URL from the upload location
        // The file was uploaded successfully, so we can use the S3 response location
        let objectPath = '';
        
        if (file.response && file.response.responseURL) {
          // Extract path from the response URL
          const url = new URL(file.response.responseURL);
          objectPath = url.pathname.replace(/.*\.private\//, '/objects/');
        } else if (file.s3Multipart && file.s3Multipart.key) {
          // Use the S3 key if available
          objectPath = `/objects/${file.s3Multipart.key.replace(/.*uploads\//, '')}`;
        } else {
          // Fallback: generate object path from file ID
          console.warn('Could not determine object path, using fallback');
          objectPath = `/objects/uploads/${file.id}`;
        }
        const fileType = file.meta?.detectedType || determineFileType(file.name, file.meta?.type);
        
        const fileInfo: FileWithMetadata = {
          url: objectPath,
          type: fileType,
          name: file.name
        };
        
        newFiles.push(fileInfo);
      });
      
      // Add all new files at once
      setUploadedFiles(prev => [...prev, ...newFiles]);
      
      // Show success message for multiple files
      const fileCount = newFiles.length;
      toast({
        title: `${fileCount} File${fileCount > 1 ? 's' : ''} Uploaded`,
        description: `${newFiles.map(f => f.name).join(', ')} uploaded successfully`,
        variant: "default"
      });
      
    } catch (error) {
      console.error('Upload completion error:', error);
      toast({
        title: "Upload Error",
        description: "Failed to process uploaded files",
        variant: "destructive"
      });
    }
  };

  const onSubmit = async (data: UploadFormData) => {
    if (uploadedFiles.length === 0) {
      toast({
        title: "No Files",
        description: "Please upload at least one file",
        variant: "destructive"
      });
      return;
    }

    if (!selectedProject) {
      toast({
        title: "No Project Selected",
        description: "Please select a project",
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
          file_type: file.type, // Pass detected file type to backend
          userEmail: 'user@herobooks.local',
          book_project_id: selectedProject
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
      setSelectedProject('');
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

  const getFileIcon = (type: string) => {
    switch (type) {
      case 'audio': return <Music2 className="h-5 w-5 text-indigo-600" />;
      case 'photo': return <Camera className="h-5 w-5 text-emerald-600" />;
      case 'document': return <FileText className="h-5 w-5 text-blue-600" />;
      default: return <Upload className="h-5 w-5 text-gray-600" />;
    }
  };

  const stepProgress = Math.round((currentStep / 4) * 100);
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
              <Badge variant={currentStep === 4 ? "default" : "secondary"}>
                Step {currentStep} of 4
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
              Select Project
            </div>
            <div className={`flex items-center ${currentStep >= 2 ? 'text-indigo-600' : 'text-gray-400'}`}>
              {currentStep > 2 ? <CheckCircle className="h-4 w-4 mr-1" /> : <div className="w-4 h-4 rounded-full border-2 border-current mr-1" />}
              Upload Files
            </div>
            <div className={`flex items-center ${currentStep >= 3 ? 'text-indigo-600' : 'text-gray-400'}`}>
              {currentStep > 3 ? <CheckCircle className="h-4 w-4 mr-1" /> : <div className="w-4 h-4 rounded-full border-2 border-current mr-1" />}
              Story Details
            </div>
            <div className={`flex items-center ${currentStep >= 4 ? 'text-indigo-600' : 'text-gray-400'}`}>
              <div className="w-4 h-4 rounded-full border-2 border-current mr-1" />
              Review & Submit
            </div>
          </div>
        </div>

        {/* Step 1: Project Selection */}
        {currentStep === 1 && (
          <Card className="max-w-2xl mx-auto">
            <CardHeader>
              <CardTitle className="text-center">Choose Your Book Project</CardTitle>
              <p className="text-center text-muted-foreground">
                Select which book project this content belongs to, or create a new one
              </p>
            </CardHeader>
            <CardContent className="space-y-6">
              {projectsData && projectsData.projects && projectsData.projects.length > 0 ? (
                <div className="space-y-3">
                  <Label>Select an existing project:</Label>
                  <div className="grid gap-3">
                    {projectsData.projects.map((project: any) => (
                      <div
                        key={project.id}
                        className={`p-4 border-2 rounded-lg cursor-pointer transition-colors ${
                          selectedProject === project.id
                            ? 'border-indigo-500 bg-indigo-50'
                            : 'border-gray-200 hover:border-gray-300'
                        }`}
                        onClick={() => setSelectedProject(project.id)}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className="font-medium">{project.title}</h3>
                            <p className="text-sm text-gray-600">{project.description}</p>
                          </div>
                          <div className={`w-4 h-4 rounded-full border-2 ${
                            selectedProject === project.id
                              ? 'border-indigo-500 bg-indigo-500'
                              : 'border-gray-300'
                          }`} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-center py-8">
                  <BookOpen className="h-16 w-16 text-gray-400 mx-auto mb-4" />
                  <p className="text-gray-600">No projects found. Create your first project to get started.</p>
                </div>
              )}
              
              <div className="flex justify-between">
                <Button variant="outline" asChild>
                  <a href="/">
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Back to Projects
                  </a>
                </Button>
                <div className="space-x-3">
                  <Button variant="outline" asChild>
                    <a href="/" className="flex items-center">
                      <Plus className="mr-2 h-4 w-4" />
                      Create New Project
                    </a>
                  </Button>
                  <Button 
                    onClick={() => setCurrentStep(2)}
                    disabled={!selectedProject}
                    className="bg-indigo-600 hover:bg-indigo-700"
                  >
                    Continue to Upload
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Step 2: File Upload */}
        {currentStep === 2 && (
          <>
            {/* Project Context */}
            <div className="bg-indigo-50 p-4 rounded-lg mb-6 border border-indigo-200">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-medium text-indigo-900">Uploading to Project:</h3>
                  <p className="text-indigo-800">{projectData && projectData.project ? projectData.project.title : 'Loading...'}</p>
                  <p className="text-sm text-indigo-600">{projectData && projectData.project ? projectData.project.description : ''}</p>
                </div>
                <Button variant="outline" size="sm" onClick={() => setCurrentStep(1)}>
                  Change Project
                </Button>
              </div>
            </div>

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
                    onFileSelected={handleFileSelected}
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

              {/* Photos, Clippings & Documents */}
              <Card>
                <CardHeader className="pb-4">
                  <CardTitle className="flex items-center">
                    <Upload className="mr-3 h-6 w-6 text-gray-600" />
                    Photos, Clippings & Documents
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
                    onFileSelected={handleFileSelected}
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
                      <div key={index} className="flex items-center justify-between p-4 bg-white rounded-lg border border-gray-200 hover:border-gray-300 transition-colors">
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
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center space-x-2">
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
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Step Navigation for File Upload Step */}
            <div className="flex justify-between items-center mt-8">
              <Button variant="outline" onClick={() => setCurrentStep(1)}>
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to Project Selection
              </Button>
              <div>
                {hasAudioFiles && (
                  <Button onClick={() => setCurrentStep(3)} className="bg-indigo-600 hover:bg-indigo-700">
                    Continue to Details
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          </>
        )}

        {/* Step 3: Story Details */}
        {currentStep === 3 && (
          <Card className="max-w-2xl mx-auto">
            <CardHeader>
              <CardTitle>Story Details</CardTitle>
              <p className="text-muted-foreground">
                Provide information about your story contribution
              </p>
            </CardHeader>
            <CardContent>
              <Form {...form}>
                <div className="space-y-6">
                  <FormField
                    control={form.control}
                    name="title"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Story Title</FormLabel>
                        <FormControl>
                          <Input placeholder="A descriptive title for your story" {...field} data-testid="input-title" />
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
                        <FormLabel>Your Name</FormLabel>
                        <FormControl>
                          <Input placeholder="Your full name" {...field} data-testid="input-contributor-name" />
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
                        <FormLabel>Credit Name (if different)</FormLabel>
                        <FormControl>
                          <Input placeholder="How you'd like to be credited" {...field} data-testid="input-credit-name" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="time_period"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Time Period</FormLabel>
                          <FormControl>
                            <Input placeholder="e.g., 1960s, Early 2000s" {...field} data-testid="input-time-period" />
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
                            <Input placeholder="Where the story takes place" {...field} data-testid="input-location" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <FormField
                    control={form.control}
                    name="notes"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Additional Notes</FormLabel>
                        <FormControl>
                          <Textarea placeholder="Any additional context or notes" {...field} data-testid="textarea-notes" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="has_consent"
                    render={({ field }) => (
                      <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border p-4">
                        <FormControl>
                          <Checkbox
                            checked={field.value}
                            onCheckedChange={field.onChange}
                            data-testid="checkbox-consent"
                          />
                        </FormControl>
                        <div className="space-y-1 leading-none">
                          <FormLabel>
                            I consent to sharing this story
                          </FormLabel>
                          <p className="text-sm text-muted-foreground">
                            I have the right to share this content and consent to its inclusion in community history projects.
                          </p>
                        </div>
                      </FormItem>
                    )}
                  />
                </div>

                <div className="flex justify-between mt-8">
                  <Button variant="outline" onClick={() => setCurrentStep(2)}>
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Back to Upload
                  </Button>
                  <Button onClick={() => setCurrentStep(4)} className="bg-indigo-600 hover:bg-indigo-700">
                    Review Submission
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </div>
              </Form>
            </CardContent>
          </Card>
        )}

        {/* Step 4: Review & Submit */}
        {currentStep === 4 && (
          <Card className="max-w-2xl mx-auto">
            <CardHeader>
              <CardTitle>Review & Submit</CardTitle>
              <p className="text-muted-foreground">
                Review your submission before adding it to {projectData && projectData.project ? projectData.project.title : 'the selected project'}
              </p>
            </CardHeader>
            <CardContent>
              <div className="space-y-6">
                {/* Project Info */}
                <div className="bg-indigo-50 p-4 rounded-lg">
                  <h3 className="font-medium text-indigo-900 mb-2">Project</h3>
                  <p className="text-indigo-800">{projectData && projectData.project ? projectData.project.title : 'Loading...'}</p>
                  <p className="text-sm text-indigo-600">{projectData && projectData.project ? projectData.project.description : ''}</p>
                </div>

                {/* Story Info */}
                <div>
                  <h3 className="font-medium mb-3">Story Details</h3>
                  <div className="grid gap-3 text-sm">
                    <div><span className="font-medium">Title:</span> {form.watch('title')}</div>
                    <div><span className="font-medium">Contributor:</span> {form.watch('contributor_name')}</div>
                    {form.watch('time_period') && <div><span className="font-medium">Time Period:</span> {form.watch('time_period')}</div>}
                    {form.watch('location') && <div><span className="font-medium">Location:</span> {form.watch('location')}</div>}
                  </div>
                </div>

                {/* Files Summary */}
                <div>
                  <h3 className="font-medium mb-3">Uploaded Files ({uploadedFiles.length})</h3>
                  <div className="space-y-2">
                    {uploadedFiles.map((file, index) => (
                      <div key={index} className="flex items-center space-x-3 p-2 bg-gray-50 rounded">
                        {getFileIcon(file.type)}
                        <span className="text-sm">{file.name}</span>
                        <Badge variant="outline" className="text-xs capitalize">{file.type}</Badge>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex justify-between">
                  <Button variant="outline" onClick={() => setCurrentStep(3)}>
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Back to Details
                  </Button>
                  <Button 
                    onClick={form.handleSubmit(onSubmit)}
                    disabled={isSubmitting}
                    className="bg-green-600 hover:bg-green-700"
                  >
                    {isSubmitting ? 'Submitting...' : 'Submit Story'}
                    <CheckCircle className="ml-2 h-4 w-4" />
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}