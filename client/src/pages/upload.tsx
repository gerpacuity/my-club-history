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
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { ObjectUploader } from '@/components/ObjectUploader';
import { AudioRecorder } from '@/components/AudioRecorder';
import { useCreateSubmission, useUploadUrl } from '@/hooks/use-submissions';
import { insertSubmissionSchema } from '@shared/schema';
import { 
  Upload, Shield, X, CloudUpload, Music2, Camera, FileText, 
  CheckCircle, ArrowRight, Plus, Edit3, BookOpen, ArrowLeft, Mic, Link,
  Check, AlertCircle, Loader2, Trash2, Type
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import clubBooksImage from '@assets/club-books.png';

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
  extractedText?: string; // For web text content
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
  const [urlInputs, setUrlInputs] = useState<Array<{ url: string; status: 'idle' | 'processing' | 'success' | 'error'; title: string }>>([{ url: '', status: 'idle', title: '' }]);
  const [isProcessingUrls, setIsProcessingUrls] = useState(false);
  const [textContent, setTextContent] = useState('');
  const [textTitle, setTextTitle] = useState('');
  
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
      console.log('Upload completion result:', result);
      
      // Check if result has the expected structure
      if (!result || !result.successful || !Array.isArray(result.successful)) {
        console.error('Unexpected result structure:', result);
        toast({
          title: "Upload Error",
          description: "Unexpected upload result format",
          variant: "destructive"
        });
        return;
      }

      // Process ALL successful uploads, not just the first one
      const newFiles: FileWithMetadata[] = [];
      
      result.successful.forEach((file: any, index: number) => {
        try {
          // Debug: log the actual response structure
          console.log('Processing uploaded file:', file.name, 'Response structure:', {
            hasResponse: !!file.response,
            responseKeys: file.response ? Object.keys(file.response) : [],
            hasS3Multipart: !!file.s3Multipart,
            fileId: file.id
          });
          
          // For Uppy AWS S3, we need to reconstruct the URL from the upload location
          // The file was uploaded successfully, so we can use the S3 response location
          let objectPath = '';
          
          if (file.response && file.response.uploadURL) {
            // Extract path from the upload URL  
            const url = new URL(file.response.uploadURL);
            objectPath = url.pathname.replace(/.*\.private\//, '/objects/');
          } else if (file.s3Multipart && file.s3Multipart.key) {
            // Use the S3 key if available
            objectPath = `/objects/${file.s3Multipart.key.replace(/.*uploads\//, '')}`;
          } else {
            // Fallback: generate object path from file ID
            console.warn('Could not determine object path, using fallback for file:', file.name);
            objectPath = `/objects/uploads/${file.id}`;
          }
          
          const fileType = file.meta?.detectedType || determineFileType(file.name || 'unknown', file.meta?.type);
          
          const fileInfo: FileWithMetadata = {
            url: objectPath,
            type: fileType,
            name: file.name || 'Unknown file'
          };
          
          newFiles.push(fileInfo);
        } catch (fileError) {
          console.error('Error processing individual file:', file.name, fileError);
          // Continue with other files
        }
      });
      
      if (newFiles.length === 0) {
        toast({
          title: "Upload Warning",
          description: "No files were successfully processed",
          variant: "destructive"
        });
        return;
      }
      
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
          originalFilename: file.name, // Include original filename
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

  const handleRecordingComplete = async (audioBlob: Blob) => {
    try {
      // Get upload URL for the recorded audio
      const response = await getUploadUrl.mutateAsync({ 
        fileName: `recording-${Date.now()}.webm`,
        fileType: 'audio/webm'
      });
      
      if (!response || !response.uploadUrl) {
        throw new Error('No upload URL received for recording');
      }

      // Upload the recorded audio blob
      const uploadResponse = await fetch(response.uploadUrl, {
        method: 'PUT',
        body: audioBlob,
        headers: {
          'Content-Type': 'audio/webm'
        }
      });

      if (!uploadResponse.ok) {
        throw new Error('Failed to upload recording');
      }

      // Extract object path and add to uploaded files
      const url = new URL(response.uploadUrl);
      const objectPath = url.pathname.replace(/.*\.private\//, '/objects/');
      
      const recordingFile: FileWithMetadata = {
        url: objectPath,
        type: 'audio',
        name: `Recording-${new Date().toLocaleTimeString()}.webm`
      };

      setUploadedFiles(prev => [...prev, recordingFile]);
      
      toast({
        title: "Recording Saved",
        description: "Your audio recording has been uploaded successfully",
        variant: "default"
      });

    } catch (error) {
      console.error('Recording upload error:', error);
      toast({
        title: "Recording Error",
        description: "Failed to save your recording. Please try again.",
        variant: "destructive"
      });
    }
  };

  const addUrlInput = () => {
    setUrlInputs(prev => [...prev, { url: '', status: 'idle', title: '' }]);
  };

  const removeUrlInput = (index: number) => {
    if (urlInputs.length === 1) {
      setUrlInputs([{ url: '', status: 'idle', title: '' }]);
    } else {
      setUrlInputs(prev => prev.filter((_, i) => i !== index));
    }
  };

  const updateUrlInput = (index: number, url: string) => {
    setUrlInputs(prev => prev.map((item, i) => 
      i === index ? { ...item, url, status: 'idle' as const } : item
    ));
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'processing': return <Loader2 className="h-4 w-4 animate-spin text-blue-500" />;
      case 'success': return <Check className="h-4 w-4 text-green-500" />;
      case 'error': return <AlertCircle className="h-4 w-4 text-red-500" />;
      default: return null;
    }
  };

  const handleUrlImport = async () => {
    const validUrls = urlInputs.filter(input => 
      input.url.trim() && (input.url.startsWith('http://') || input.url.startsWith('https://'))
    );
    
    if (validUrls.length === 0) {
      toast({
        title: "No Valid URLs",
        description: "Please enter at least one valid URL (starting with http:// or https://)",
        variant: "destructive"
      });
      return;
    }

    setIsProcessingUrls(true);
    let successCount = 0;

    try {
      // Process URLs sequentially with status updates
      for (let i = 0; i < urlInputs.length; i++) {
        const input = urlInputs[i];
        if (!input.url.trim() || (!input.url.startsWith('http://') && !input.url.startsWith('https://'))) {
          continue;
        }

        // Update status to processing
        setUrlInputs(prev => prev.map((item, idx) => 
          idx === i ? { ...item, status: 'processing' as const } : item
        ));

        try {
          const response = await fetch('/api/import/url', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              url: input.url,
              projectId: selectedProject
            }),
          });

          if (!response.ok) {
            const error = await response.json();
            setUrlInputs(prev => prev.map((item, idx) => 
              idx === i ? { ...item, status: 'error' as const, title: error.message || 'Import failed' } : item
            ));
            continue;
          }

          const result = await response.json();
          
          if (result.contentType === 'audio' && result.audioPath) {
            // Handle YouTube audio import
            const importedFile: FileWithMetadata = {
              url: result.audioPath,
              type: 'audio',
              name: result.title || 'YouTube Import'
            };

            setUploadedFiles(prev => [...prev, importedFile]);
            setUrlInputs(prev => prev.map((item, idx) => 
              idx === i ? { ...item, status: 'success' as const, title: result.title || 'Import successful' } : item
            ));
            successCount++;

          } else if (result.contentType === 'text' && result.extractedText) {
            // Handle web text content import
            const importedFile: FileWithMetadata = {
              url: `web-content-${Date.now()}-${Math.random()}`,
              type: 'document' as const,
              name: result.title || 'Web Import',
              extractedText: result.extractedText
            };

            setUploadedFiles(prev => [...prev, importedFile]);
            setUrlInputs(prev => prev.map((item, idx) => 
              idx === i ? { ...item, status: 'success' as const, title: result.title || 'Import successful' } : item
            ));
            successCount++;

          } else {
            setUrlInputs(prev => prev.map((item, idx) => 
              idx === i ? { ...item, status: 'error' as const, title: 'Unexpected response format' } : item
            ));
          }

        } catch (urlError) {
          setUrlInputs(prev => prev.map((item, idx) => 
            idx === i ? { ...item, status: 'error' as const, title: 'Network error' } : item
          ));
        }
      }

      if (successCount > 0) {
        toast({
          title: `Import Complete`,
          description: `Successfully imported ${successCount} URL${successCount > 1 ? 's' : ''}`,
          variant: "default"
        });
      }

    } catch (error) {
      console.error('URL import error:', error);
      toast({
        title: "Import Failed",
        description: error instanceof Error ? error.message : "Failed to import content from URL. Please check the URL and try again.",
        variant: "destructive"
      });
    } finally {
      setIsProcessingUrls(false);
    }
  };

  const handleTextImport = () => {
    if (!textContent.trim()) {
      toast({
        title: "No Content",
        description: "Please enter some text content to import",
        variant: "destructive"
      });
      return;
    }

    const importedFile: FileWithMetadata = {
      url: `text-content-${Date.now()}`,
      type: 'document' as const,
      name: textTitle.trim() || 'Pasted Text Content',
      extractedText: textContent
    };

    setUploadedFiles(prev => [...prev, importedFile]);
    setTextContent('');
    setTextTitle('');
    
    toast({
      title: "Text Content Added",
      description: `"${importedFile.name}" has been added successfully`,
      variant: "default"
    });
  };

  const getFileIcon = (type: string) => {
    switch (type) {
      case 'audio': return <Music2 className="h-5 w-5 text-indigo-600" />;
      case 'photo': return <Camera className="h-5 w-5 text-emerald-600" />;
      case 'document': return <FileText className="h-5 w-5 text-blue-600" />;
      default: return <Upload className="h-5 w-5 text-gray-600" />;
    }
  };

  const getFileTypeLabel = (file: FileWithMetadata) => {
    // For web content imports, ensure proper labeling
    if (file.extractedText && file.type === 'document') {
      return 'document';
    }
    return file.type;
  };

  const hasAudioFiles = uploadedFiles.some(f => f.type === 'audio');

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-purple-50">
      {/* Premium Hero Section */}
      <div 
        className="relative py-20"
        style={{
          backgroundImage: `url(${clubBooksImage})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat'
        }}
      >
        {/* Sophisticated Gradient Overlay */}
        <div className="absolute inset-0 bg-gradient-to-br from-slate-900/95 via-slate-800/90 to-slate-900/95"></div>
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent"></div>
        <div className="relative z-10 max-w-4xl mx-auto px-6 text-center">
          <div className="inline-flex items-center px-6 py-3 rounded-full bg-white/10 backdrop-blur-md text-white text-sm font-medium mb-8 border border-white/20 shadow-lg">
            <CloudUpload className="h-4 w-4 mr-2" />
            Content Upload
          </div>
          <h1 className="text-6xl lg:text-7xl font-light text-white mb-8 leading-tight tracking-tight">
            Share Your
            <br />
            <span className="block bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-200 bg-clip-text text-transparent font-medium">Stories</span>
          </h1>
          <p className="text-xl lg:text-2xl text-white/80 max-w-4xl mx-auto leading-relaxed font-light">
            Upload audio recordings, photos, and documents to preserve your club's history.
            <br className="hidden lg:block" />
            Every story matters. Every memory counts.
          </p>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6 pb-20 pt-16">

        {/* Step 1: Project Selection */}
        {currentStep === 1 && (
          <Card className="max-w-2xl mx-auto bg-white/80 backdrop-blur-sm border-0 shadow-2xl rounded-3xl overflow-hidden">
            <CardHeader>
              <CardTitle className="text-center">Choose Your Book Project</CardTitle>
              <p className="text-center text-muted-foreground">
                Select which book project this content belongs to, or create a new one
              </p>
            </CardHeader>
            <CardContent className="space-y-6">
              {projectsData && typeof projectsData === 'object' && 'projects' in projectsData && projectsData.projects && Array.isArray(projectsData.projects) && projectsData.projects.length > 0 ? (
                <div className="space-y-3">
                  <Label>Select an existing project:</Label>
                  <div className="grid gap-3">
                    {(projectsData as any).projects.map((project: any) => (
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
                  <p className="text-indigo-800">{projectData && typeof projectData === 'object' && 'project' in projectData && projectData.project ? (projectData.project as any).title : 'Loading...'}</p>
                  <p className="text-sm text-indigo-600">{projectData && typeof projectData === 'object' && 'project' in projectData && projectData.project ? (projectData.project as any).description : ''}</p>
                </div>
                <Button variant="outline" size="sm" onClick={() => setCurrentStep(1)}>
                  Change Project
                </Button>
              </div>
            </div>

            <Card className="max-w-4xl mx-auto">
              <CardHeader>
                <CardTitle className="flex items-center">
                  <Upload className="mr-3 h-6 w-6 text-indigo-600" />
                  Add Content to Your Project
                </CardTitle>
                <p className="text-sm text-gray-600">Choose how you'd like to add content to your community history project</p>
              </CardHeader>
              <CardContent>
                <Tabs key="tabs-v2" defaultValue="files" className="w-full">
                  <TabsList className="grid w-full grid-cols-4">
                    <TabsTrigger value="files" className="flex items-center gap-2">
                      <CloudUpload className="h-4 w-4" />
                      Upload Files
                    </TabsTrigger>
                    <TabsTrigger value="record" className="flex items-center gap-2">
                      <Mic className="h-4 w-4" />
                      Record Audio
                    </TabsTrigger>
                    <TabsTrigger value="import" className="flex items-center gap-2">
                      <Link className="h-4 w-4" />
                      Import from URL
                    </TabsTrigger>
                    <TabsTrigger value="text" className="flex items-center gap-2">
                      <Type className="h-4 w-4" />
                      Paste Text
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="files" className="mt-6">
                    <div className="grid md:grid-cols-2 gap-6">
                      {/* Audio Upload */}
                      <div className="space-y-4">
                        <div className="flex items-center gap-2">
                          <Music2 className="h-5 w-5 text-indigo-600" />
                          <h3 className="font-semibold text-indigo-900">Audio Files</h3>
                          <Badge className="bg-indigo-600">Primary Content</Badge>
                        </div>
                        <ObjectUploader
                          maxNumberOfFiles={10}
                          maxFileSize={100 * 1024 * 1024}
                          onGetUploadParameters={handleFileUpload}
                          onComplete={handleUploadComplete}
                          onFileSelected={handleFileSelected}
                          buttonClassName="w-full h-40 border-2 border-dashed border-indigo-300 hover:border-indigo-400 bg-indigo-50/30 hover:bg-indigo-50/50 transition-all duration-200 rounded-xl"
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
                      </div>

                      {/* Supporting Files */}
                      <div className="space-y-4">
                        <div className="flex items-center gap-2">
                          <FileText className="h-5 w-5 text-gray-600" />
                          <h3 className="font-semibold text-gray-700">Supporting Files</h3>
                          <Badge variant="outline">Optional</Badge>
                        </div>
                        <ObjectUploader
                          maxNumberOfFiles={10}
                          maxFileSize={50 * 1024 * 1024}
                          onGetUploadParameters={handleFileUpload}
                          onComplete={handleUploadComplete}
                          onFileSelected={handleFileSelected}
                          buttonClassName="w-full h-40 border-2 border-dashed border-gray-300 hover:border-gray-400 bg-gray-50 hover:bg-gray-100 transition-all duration-200 rounded-xl"
                        >
                          <div className="text-center">
                            <Plus className="h-12 w-12 text-gray-400 mb-3 mx-auto" />
                            <p className="text-sm font-medium text-gray-700 mb-1">Photos, documents, clippings</p>
                            <p className="text-xs text-gray-500">JPG, PNG, PDF, DOC • Max 50MB each</p>
                          </div>
                        </ObjectUploader>
                      </div>
                    </div>
                  </TabsContent>

                  <TabsContent value="record" className="mt-6">
                    <div className="max-w-2xl mx-auto">
                      <div className="bg-indigo-50 p-6 rounded-xl border border-indigo-200">
                        <div className="flex items-center mb-4">
                          <Mic className="h-6 w-6 text-indigo-600 mr-3" />
                          <h3 className="text-lg font-semibold text-indigo-900">Record Your Story</h3>
                        </div>
                        <p className="text-sm text-indigo-700 mb-6">Record your story directly in your browser. Perfect for interviews or spoken memories.</p>
                        <AudioRecorder
                          onRecordingComplete={handleRecordingComplete}
                          maxDuration={1800} // 30 minutes
                        />
                      </div>
                    </div>
                  </TabsContent>

                  <TabsContent value="import" className="mt-6">
                    <div className="max-w-2xl mx-auto">
                      <div className="bg-blue-50 p-6 rounded-xl border border-blue-200">
                        <div className="flex items-center mb-4">
                          <Link className="h-6 w-6 text-blue-600 mr-3" />
                          <h3 className="text-lg font-semibold text-blue-900">Import from Web URLs</h3>
                        </div>
                        <p className="text-sm text-blue-700 mb-6">Import content from web pages, articles, and media across the internet to add to your community archive.</p>
                        
                        <div className="space-y-4">
                          <div>
                            <Label className="text-sm font-medium text-blue-900">Web URLs</Label>
                            <div className="space-y-3 mt-2">
                              {urlInputs.map((input, index) => (
                                <div key={index} className="flex items-center space-x-2">
                                  <div className="flex-1 relative">
                                    <Input
                                      placeholder="https://example.com/article"
                                      value={input.url}
                                      onChange={(e) => updateUrlInput(index, e.target.value)}
                                      disabled={isProcessingUrls}
                                      className="pr-10"
                                      data-testid={`input-url-${index}`}
                                    />
                                    <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
                                      {getStatusIcon(input.status)}
                                    </div>
                                  </div>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => removeUrlInput(index)}
                                    disabled={isProcessingUrls}
                                    data-testid={`button-remove-url-${index}`}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                              ))}
                              {urlInputs.some(input => input.status === 'success' || input.status === 'error') && (
                                <div className="space-y-1">
                                  {urlInputs.map((input, index) => 
                                    (input.status === 'success' || input.status === 'error') && input.title ? (
                                      <div key={index} className={`text-xs p-2 rounded ${input.status === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                                        {input.status === 'success' ? '✓' : '✗'} {input.title}
                                      </div>
                                    ) : null
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                          
                          <div className="flex space-x-2">
                            <Button 
                              variant="outline"
                              onClick={addUrlInput}
                              disabled={isProcessingUrls}
                              className="flex-1"
                              data-testid="button-add-url"
                            >
                              <Plus className="mr-2 h-4 w-4" />
                              Add URL
                            </Button>
                            
                            <Button 
                              onClick={handleUrlImport}
                              disabled={!urlInputs.some(input => input.url.trim()) || isProcessingUrls}
                              className="flex-1 bg-blue-600 hover:bg-blue-700"
                              data-testid="button-import-urls"
                            >
                              {isProcessingUrls ? (
                                <>
                                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                  Importing...
                                </>
                              ) : (
                                <>
                                  <Link className="mr-2 h-4 w-4" />
                                  Import URLs
                                </>
                              )}
                            </Button>
                          </div>
                          
                          <div className="text-xs text-blue-600 space-y-1">
                            <p><strong>Supported sources:</strong></p>
                            <p>• <strong>Text content:</strong> News articles, blog posts, archive pages, oral history collections</p>
                            <p>• <strong>Audio/Video:</strong> YouTube, Vimeo, podcasts, social media posts</p>
                            <p>• <strong>Historical archives:</strong> Digital library collections, museum pages</p>
                            <p>• <strong>Community content:</strong> Local news, meeting minutes, newsletters</p>
                            <div className="mt-2 pt-2 border-t border-blue-200">
                              <p>Text will be extracted and formatted. Audio/video will be transcribed. Original source attribution preserved.</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </TabsContent>

                  <TabsContent value="text" className="mt-6">
                    <div className="max-w-2xl mx-auto">
                      <div className="bg-purple-50 p-6 rounded-xl border border-purple-200">
                        <div className="flex items-center mb-4">
                          <Type className="h-6 w-6 text-purple-600 mr-3" />
                          <h3 className="text-lg font-semibold text-purple-900">Paste Text Content</h3>
                        </div>
                        <p className="text-sm text-purple-700 mb-6">Paste text directly from Facebook posts, private documents, emails, or any other source you can copy.</p>
                        
                        <div className="space-y-4">
                          <div>
                            <Label htmlFor="text-title" className="text-sm font-medium text-purple-900">Title (optional)</Label>
                            <Input
                              id="text-title"
                              placeholder="e.g., Facebook post about club history, Email from former member..."
                              value={textTitle}
                              onChange={(e) => setTextTitle(e.target.value)}
                              className="mt-2"
                              data-testid="input-text-title"
                            />
                          </div>
                          
                          <div>
                            <Label htmlFor="text-content" className="text-sm font-medium text-purple-900">Text Content</Label>
                            <Textarea
                              id="text-content"
                              placeholder="Paste your text content here..."
                              value={textContent}
                              onChange={(e) => setTextContent(e.target.value)}
                              className="mt-2 min-h-[200px]"
                              data-testid="textarea-text-content"
                            />
                          </div>
                          
                          <Button 
                            onClick={handleTextImport}
                            disabled={!textContent.trim()}
                            className="w-full bg-purple-600 hover:bg-purple-700"
                            data-testid="button-import-text"
                          >
                            <Type className="mr-2 h-4 w-4" />
                            Add Text Content
                          </Button>
                          
                          <div className="text-xs text-purple-600 space-y-1">
                            <p><strong>Perfect for:</strong></p>
                            <p>• Facebook posts, Instagram captions, social media content</p>
                            <p>• Email exchanges, letters, meeting minutes</p>
                            <p>• Copy-pasted articles from paywalled or restricted sites</p>
                            <p>• Transcribed interviews, handwritten notes</p>
                            <div className="mt-2 pt-2 border-t border-purple-200">
                              <p>Text will be processed exactly as pasted. Attribution details can be added in the next step.</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>

            {/* Uploaded Files Preview */}
            {uploadedFiles.length > 0 && (
              <Card className="mt-6">
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">
                    <span>Uploaded Files ({uploadedFiles.length})</span>
                    <Badge variant="default">
                      Ready to proceed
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
                                {getFileTypeLabel(file)}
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
                {uploadedFiles.length > 0 && (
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
                Review your submission before adding it to {projectData && typeof projectData === 'object' && 'project' in projectData && projectData.project ? (projectData.project as any).title : 'the selected project'}
              </p>
            </CardHeader>
            <CardContent>
              <div className="space-y-6">
                {/* Project Info */}
                <div className="bg-indigo-50 p-4 rounded-lg">
                  <h3 className="font-medium text-indigo-900 mb-2">Project</h3>
                  <p className="text-indigo-800">{projectData && typeof projectData === 'object' && 'project' in projectData && projectData.project ? (projectData.project as any).title : 'Loading...'}</p>
                  <p className="text-sm text-indigo-600">{projectData && typeof projectData === 'object' && 'project' in projectData && projectData.project ? (projectData.project as any).description : ''}</p>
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
                        <Badge variant="outline" className="text-xs capitalize">{getFileTypeLabel(file)}</Badge>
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