import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { useAdminAuth } from '@/hooks/use-admin-auth';
import { FileText, Eye, Square, CheckSquare, Loader2, Zap, DollarSign, AlertCircle, Shield, Lock } from 'lucide-react';

interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DocumentSection {
  id: string;
  doc_id: string;
  page_id: string;
  bbox: BoundingBox;
  preview_text: string;
  section_type: string;
  selected: boolean;
}

interface DocumentPage {
  id: string;
  doc_id: string;
  page_number: number;
  width: number;
  height: number;
  image_url: string;
}

interface PendingDocument {
  id: string;
  title: string;
  file_path: string;
  status: string;
  submission_id: string;
  created_at: string;
}

interface DocumentWithSections {
  document: PendingDocument;
  pages: DocumentPage[];
  sections: DocumentSection[];
}

interface DocumentOCRPanelProps {
  submissionId: string;
  onComplete?: () => void;
  onError?: (error: string) => void;
}

export function DocumentOCRPanel({ submissionId, onComplete, onError }: DocumentOCRPanelProps) {
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageDimensions, setImageDimensions] = useState({ width: 0, height: 0 });
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { isAdmin, loading: authLoading } = useAdminAuth();

  // Get document by submission ID
  const { data: documentData, isLoading: documentLoading, error: documentError } = useQuery({
    queryKey: ['/api/submissions', submissionId, 'document'],
    queryFn: async () => {
      const response = await fetch(`/api/submissions/${submissionId}/document`);
      if (!response.ok) {
        if (response.status === 404) {
          throw new Error('No document found for this submission');
        }
        throw new Error('Failed to fetch document');
      }
      return response.json() as Promise<DocumentWithSections>;
    },
  });

  // Analyze document layout mutation
  const analyzeLayoutMutation = useMutation({
    mutationFn: async (documentId: string) => {
      const response = await fetch(`/api/documents/${documentId}/analyze-layout`, {
        method: 'POST',
      });
      if (!response.ok) throw new Error('Failed to analyze document layout');
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Layout Analysis Complete",
        description: "Document sections have been detected and are ready for selection.",
      });
      queryClient.invalidateQueries({ queryKey: ['/api/submissions', submissionId, 'document'] });
    },
    onError: (error) => {
      const errorMessage = "Failed to analyze document layout. Please try again.";
      toast({
        title: "Analysis Failed",
        description: errorMessage,
        variant: "destructive"
      });
      onError?.(errorMessage);
      console.error('Layout analysis error:', error);
    }
  });

  // Toggle section selection mutation
  const toggleSectionMutation = useMutation({
    mutationFn: async ({ sectionId, selected }: { sectionId: string; selected: boolean }) => {
      const response = await fetch(`/api/sections/${sectionId}/select`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selected }),
      });
      if (!response.ok) throw new Error('Failed to update section selection');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/submissions', submissionId, 'document'] });
    },
    onError: (error) => {
      const errorMessage = "Failed to update section selection. Please try again.";
      toast({
        title: "Selection Failed",
        description: errorMessage,
        variant: "destructive"
      });
      onError?.(errorMessage);
      console.error('Section selection error:', error);
    }
  });

  // Process selected sections with OCR mutation
  const processSectionsMutation = useMutation({
    mutationFn: async () => {
      if (!documentData?.document.id) throw new Error('No document selected');
      const response = await fetch(`/api/documents/${documentData.document.id}/process-sections`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!response.ok) {
        if (response.status === 401) {
          throw new Error('Admin authentication required. Please log in again.');
        }
        if (response.status === 429) {
          throw new Error('OCR usage limit exceeded for this document. Please try again later.');
        }
        throw new Error('Failed to process selected sections');
      }
      return response.json();
    },
    onSuccess: (data) => {
      toast({
        title: "OCR Processing Complete",
        description: `Successfully processed ${data.results?.length || 0} sections with ${data.totalTokensUsed || 0} tokens used.`,
      });
      queryClient.invalidateQueries({ queryKey: ['/api/submissions', submissionId, 'document'] });
      queryClient.invalidateQueries({ queryKey: ['/api/submissions'] });
      onComplete?.();
    },
    onError: (error) => {
      const errorMessage = error instanceof Error ? error.message : "Failed to process sections. Please try again.";
      toast({
        title: "OCR Processing Failed",
        description: errorMessage,
        variant: "destructive"
      });
      onError?.(errorMessage);
      console.error('OCR processing error:', error);
    }
  });

  const handleImageLoad = (event: React.SyntheticEvent<HTMLImageElement>) => {
    const img = event.currentTarget;
    setImageDimensions({ width: img.naturalWidth, height: img.naturalHeight });
    setImageLoaded(true);
  };

  const handleSectionClick = (section: DocumentSection) => {
    toggleSectionMutation.mutate({
      sectionId: section.id,
      selected: !section.selected
    });
  };

  // Handle admin authentication
  if (authLoading) {
    return (
      <div className="p-6 text-center space-y-4">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
        <p className="text-gray-600">Checking authentication...</p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="p-6 text-center space-y-4">
        <Shield className="h-12 w-12 text-red-600 mx-auto" />
        <div>
          <h3 className="text-lg font-medium text-gray-900 mb-2">Admin Access Required</h3>
          <p className="text-gray-600">
            OCR processing requires admin authentication. Please log in with admin credentials.
          </p>
        </div>
        <Button 
          variant="outline" 
          onClick={() => onError?.("Admin authentication required")}
          className="mt-4"
        >
          <Lock className="h-4 w-4 mr-2" />
          Close
        </Button>
      </div>
    );
  }

  // Handle errors
  if (documentError) {
    return (
      <div className="p-6 text-center space-y-4">
        <AlertCircle className="h-12 w-12 text-red-500 mx-auto" />
        <div>
          <h3 className="text-lg font-medium text-gray-900 mb-2">Document Not Found</h3>
          <p className="text-gray-600">
            This submission doesn't have an associated document for OCR processing.
          </p>
        </div>
      </div>
    );
  }

  if (documentLoading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-8 w-64 mx-auto" />
        <Skeleton className="h-64 w-full" />
        <div className="flex gap-2">
          <Skeleton className="h-10 w-32" />
          <Skeleton className="h-10 w-32" />
        </div>
      </div>
    );
  }

  if (!documentData) {
    return (
      <div className="p-6 text-center">
        <p className="text-gray-600">No document data available.</p>
      </div>
    );
  }

  const { document, pages, sections } = documentData;
  const selectedSections = sections.filter(s => s.selected);
  const estimatedCost = selectedSections.length * 0.003;

  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <div className="text-center">
        <h2 className="text-2xl font-bold text-gray-900 mb-2">OCR Processing</h2>
        <p className="text-gray-600">{document.title}</p>
      </div>

      {/* Document Analysis Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Step 1: Analyze Document Layout
            <Badge variant={document.status === 'analyzed' ? 'default' : 'secondary'}>
              {document.status}
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-gray-600 mb-4">
            First, analyze the document to detect text regions and layout structure.
          </p>
          {document.status !== 'analyzed' && (
            <Button
              onClick={() => analyzeLayoutMutation.mutate(document.id)}
              disabled={analyzeLayoutMutation.isPending}
              className="bg-blue-600 hover:bg-blue-700"
              data-testid="button-analyze-layout"
            >
              {analyzeLayoutMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Analyzing Layout...
                </>
              ) : (
                <>
                  <Zap className="h-4 w-4 mr-2" />
                  Analyze Document Layout
                </>
              )}
            </Button>
          )}
          {document.status === 'analyzed' && (
            <div className="flex items-center text-green-700 bg-green-50 p-3 rounded-lg">
              <Eye className="h-5 w-5 mr-2" />
              Document analysis complete. Ready for section selection.
            </div>
          )}
        </CardContent>
      </Card>

      {/* Section Selection */}
      {document.status === 'analyzed' && pages.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckSquare className="h-5 w-5" />
              Step 2: Select Text Regions ({selectedSections.length} selected)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-gray-600 mb-4">
              Click on text regions in the document to select them for OCR processing.
              This gives you precise control over what content is extracted.
            </p>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Document Image with Overlays */}
              <div className="space-y-4">
                <h3 className="font-medium">Document Preview</h3>
                {pages.map((page) => (
                  <div key={page.id} className="relative border rounded-lg overflow-hidden bg-gray-50">
                    {!imageLoaded && (
                      <div className="aspect-[8.5/11] flex items-center justify-center">
                        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
                      </div>
                    )}
                    <div className="relative">
                      <img
                        src={page.image_url}
                        alt={`Page ${page.page_number}`}
                        className="w-full h-auto"
                        onLoad={handleImageLoad}
                        style={{ display: imageLoaded ? 'block' : 'none' }}
                      />
                      
                      {/* Section Overlays */}
                      {imageLoaded && sections
                        .filter(section => section.page_id === page.id)
                        .map((section) => {
                          const scaleX = imageDimensions.width > 0 ? 1 : 1;
                          const scaleY = imageDimensions.height > 0 ? 1 : 1;
                          
                          return (
                            <div
                              key={section.id}
                              className={`absolute border-2 cursor-pointer transition-all ${
                                section.selected
                                  ? 'border-blue-500 bg-blue-100 bg-opacity-30'
                                  : 'border-gray-400 bg-gray-100 bg-opacity-20 hover:border-blue-400'
                              }`}
                              style={{
                                left: `${(section.bbox.x / page.width) * 100}%`,
                                top: `${(section.bbox.y / page.height) * 100}%`,
                                width: `${(section.bbox.width / page.width) * 100}%`,
                                height: `${(section.bbox.height / page.height) * 100}%`,
                              }}
                              onClick={() => handleSectionClick(section)}
                              data-testid={`section-${section.id}`}
                            >
                              <div className="absolute -top-6 left-0 text-xs bg-white px-1 rounded shadow">
                                {section.section_type}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Section List */}
              <div className="space-y-4">
                <h3 className="font-medium">Detected Sections</h3>
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {sections.map((section) => (
                    <div
                      key={section.id}
                      className={`p-3 border rounded-lg cursor-pointer transition-colors ${
                        section.selected
                          ? 'border-blue-500 bg-blue-50'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                      onClick={() => handleSectionClick(section)}
                      data-testid={`section-list-${section.id}`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        {section.selected ? (
                          <CheckSquare className="h-4 w-4 text-blue-600" />
                        ) : (
                          <Square className="h-4 w-4 text-gray-400" />
                        )}
                        <Badge variant="outline" className="text-xs">
                          {section.section_type}
                        </Badge>
                      </div>
                      <p className="text-sm text-gray-700 line-clamp-2">
                        {section.preview_text}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Cost Estimate */}
            {selectedSections.length > 0 && (
              <div className="mt-6 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                <div className="flex items-center gap-2 text-yellow-800">
                  <DollarSign className="h-5 w-5" />
                  <span className="font-medium">Cost Estimate</span>
                </div>
                <p className="text-sm text-yellow-700 mt-1">
                  Processing {selectedSections.length} sections will cost approximately ${estimatedCost.toFixed(3)}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* OCR Processing */}
      {selectedSections.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5" />
              Step 3: Extract Text with OCR
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-gray-600 mb-4">
              Process the selected {selectedSections.length} sections to extract text using AI-powered OCR.
            </p>
            <Button
              onClick={() => processSectionsMutation.mutate()}
              disabled={processSectionsMutation.isPending}
              className="bg-green-600 hover:bg-green-700"
              data-testid="button-process-ocr"
            >
              {processSectionsMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Processing OCR...
                </>
              ) : (
                <>
                  <Zap className="h-4 w-4 mr-2" />
                  Extract Text (${estimatedCost.toFixed(3)})
                </>
              )}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}