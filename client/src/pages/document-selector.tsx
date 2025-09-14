import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { FileText, Eye, Square, CheckSquare, Loader2, Zap, DollarSign } from 'lucide-react';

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

export default function DocumentSelector() {
  const [selectedDocument, setSelectedDocument] = useState<string | null>(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageDimensions, setImageDimensions] = useState({ width: 0, height: 0 });
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Fetch documents waiting for section selection
  const { data: documentsData, isLoading: documentsLoading } = useQuery({
    queryKey: ['/api/documents/pending-selection'],
    queryFn: async () => {
      const response = await fetch('/api/documents/pending-selection');
      if (!response.ok) throw new Error('Failed to fetch pending documents');
      return response.json() as Promise<{ documents: PendingDocument[] }>;
    },
  });

  // Fetch selected document with sections
  const { data: documentData, isLoading: documentLoading } = useQuery({
    queryKey: ['/api/documents', selectedDocument, 'sections'],
    queryFn: async () => {
      if (!selectedDocument) return null;
      const response = await fetch(`/api/documents/${selectedDocument}/sections`);
      if (!response.ok) throw new Error('Failed to fetch document sections');
      return response.json() as Promise<DocumentWithSections>;
    },
    enabled: !!selectedDocument,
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
      queryClient.invalidateQueries({ queryKey: ['/api/documents', selectedDocument, 'sections'] });
    },
    onError: (error) => {
      toast({
        title: "Analysis Failed",
        description: "Failed to analyze document layout. Please try again.",
        variant: "destructive"
      });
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
      queryClient.invalidateQueries({ queryKey: ['/api/documents', selectedDocument, 'sections'] });
    },
    onError: (error) => {
      toast({
        title: "Selection Failed",
        description: "Failed to update section selection. Please try again.",
        variant: "destructive"
      });
      console.error('Section selection error:', error);
    }
  });

  // Process selected sections with OCR mutation
  const processSectionsMutation = useMutation({
    mutationFn: async () => {
      if (!selectedDocument) throw new Error('No document selected');
      const response = await fetch(`/api/documents/${selectedDocument}/process-sections`, {
        method: 'POST',
        credentials: 'include', // Include session cookies for authentication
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
      queryClient.invalidateQueries({ queryKey: ['/api/documents', selectedDocument, 'sections'] });
      queryClient.invalidateQueries({ queryKey: ['/api/documents/pending-selection'] });
    },
    onError: (error) => {
      toast({
        title: "OCR Processing Failed",
        description: error instanceof Error ? error.message : "Failed to process sections. Please try again.",
        variant: "destructive"
      });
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

  const selectedSections = documentData?.sections.filter(s => s.selected) || [];
  const estimatedCost = selectedSections.length * 0.003; // Rough estimate: $0.003 per section

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-white p-4">
      <div className="max-w-7xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Document Section Selection</h1>
          <p className="text-gray-600">
            Select specific sections of your documents for AI text extraction. 
            This gives you precise cost control and better content quality.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Document List */}
          <div className="lg:col-span-1">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <FileText className="h-5 w-5" />
                  Pending Documents
                </CardTitle>
              </CardHeader>
              <CardContent>
                {documentsLoading ? (
                  <div className="space-y-3">
                    {[1, 2, 3].map((i) => (
                      <Skeleton key={i} className="h-16 w-full" />
                    ))}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {documentsData?.documents?.map((doc) => (
                      <div
                        key={doc.id}
                        className={`p-3 border rounded-lg cursor-pointer transition-colors ${
                          selectedDocument === doc.id
                            ? 'border-blue-500 bg-blue-50'
                            : 'border-gray-200 hover:border-gray-300'
                        }`}
                        onClick={() => {
                          setSelectedDocument(doc.id);
                          setImageLoaded(false);
                        }}
                        data-testid={`document-card-${doc.id}`}
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex-1 min-w-0">
                            <h3 className="font-medium text-sm text-gray-900 truncate">
                              {doc.title}
                            </h3>
                            <p className="text-xs text-gray-500 mt-1">
                              {new Date(doc.created_at).toLocaleDateString()}
                            </p>
                          </div>
                          <Badge variant={doc.status === 'analyzed' ? 'default' : 'secondary'} className="ml-2">
                            {doc.status}
                          </Badge>
                        </div>
                      </div>
                    ))}
                    {(!documentsData?.documents?.length) && (
                      <div className="text-center py-8 text-gray-500">
                        <FileText className="h-12 w-12 mx-auto mb-3 opacity-50" />
                        <p>No documents waiting for section selection</p>
                        <p className="text-sm mt-1">Upload documents with "Extract Text" enabled to get started</p>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Document Viewer */}
          <div className="lg:col-span-2">
            {selectedDocument ? (
              <Card className="h-full">
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Eye className="h-5 w-5" />
                      Document Preview
                    </div>
                    <div className="flex items-center gap-2">
                      {selectedSections.length > 0 && (
                        <Badge variant="outline" className="flex items-center gap-1">
                          <CheckSquare className="h-3 w-3" />
                          {selectedSections.length} selected
                        </Badge>
                      )}
                      {estimatedCost > 0 && (
                        <Badge variant="outline" className="flex items-center gap-1">
                          <DollarSign className="h-3 w-3" />
                          ~${estimatedCost.toFixed(3)} OCR cost
                        </Badge>
                      )}
                    </div>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {documentLoading ? (
                    <div className="flex items-center justify-center h-96">
                      <Loader2 className="h-8 w-8 animate-spin" />
                    </div>
                  ) : documentData ? (
                    <div>
                      {/* Analyze Layout Button */}
                      {documentData.sections.length === 0 && (
                        <div className="text-center py-8">
                          <p className="text-gray-600 mb-4">
                            This document needs layout analysis to detect selectable sections.
                          </p>
                          <Button
                            onClick={() => analyzeLayoutMutation.mutate(selectedDocument)}
                            disabled={analyzeLayoutMutation.isPending}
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
                        </div>
                      )}

                      {/* Document Image with Section Overlays */}
                      {documentData.pages.length > 0 && (
                        <div className="relative inline-block">
                          <img
                            src={`/api/documents/${selectedDocument}/image`}
                            alt="Document preview"
                            onLoad={handleImageLoad}
                            className="max-w-full h-auto border rounded-lg shadow-sm"
                            data-testid="document-image"
                          />

                          {/* Section Overlays */}
                          {imageLoaded && documentData.sections.map((section) => {
                            const page = documentData.pages[0]; // Single page for now
                            if (!page) return null;

                            // Calculate scale factor between displayed image and original
                            const scaleX = imageDimensions.width / page.width;
                            const scaleY = imageDimensions.height / page.height;

                            const scaledBbox = {
                              left: section.bbox.x * scaleX,
                              top: section.bbox.y * scaleY,
                              width: section.bbox.width * scaleX,
                              height: section.bbox.height * scaleY,
                            };

                            return (
                              <div
                                key={section.id}
                                className={`absolute border-2 cursor-pointer transition-all duration-200 ${
                                  section.selected
                                    ? 'border-blue-500 bg-blue-500 bg-opacity-20'
                                    : 'border-green-400 bg-green-400 bg-opacity-10 hover:bg-opacity-20'
                                }`}
                                style={{
                                  left: `${scaledBbox.left}px`,
                                  top: `${scaledBbox.top}px`,
                                  width: `${scaledBbox.width}px`,
                                  height: `${scaledBbox.height}px`,
                                }}
                                onClick={() => handleSectionClick(section)}
                                title={section.preview_text}
                                data-testid={`section-${section.id}`}
                              >
                                {/* Section indicator */}
                                <div className={`absolute top-0 right-0 p-1 ${
                                  section.selected ? 'bg-blue-500' : 'bg-green-400'
                                }`}>
                                  {section.selected ? (
                                    <CheckSquare className="h-3 w-3 text-white" />
                                  ) : (
                                    <Square className="h-3 w-3 text-white" />
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Selected Sections Preview */}
                      {selectedSections.length > 0 && (
                        <div className="mt-6 p-4 border rounded-lg bg-gray-50">
                          <h3 className="font-medium text-gray-900 mb-3">Selected Sections ({selectedSections.length})</h3>
                          <div className="space-y-2 max-h-40 overflow-y-auto">
                            {selectedSections.map((section) => (
                              <div key={section.id} className="text-sm p-2 bg-white rounded border">
                                <div className="flex items-center justify-between mb-1">
                                  <Badge variant="outline" className="text-xs">
                                    {section.section_type}
                                  </Badge>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-6 w-6 p-0"
                                    onClick={() => handleSectionClick(section)}
                                    data-testid={`deselect-section-${section.id}`}
                                  >
                                    ×
                                  </Button>
                                </div>
                                <p className="text-gray-600 text-xs">{section.preview_text}</p>
                              </div>
                            ))}
                          </div>
                          <div className="mt-3 pt-3 border-t">
                            <div className="flex items-center justify-between text-sm">
                              <span className="text-gray-600">Estimated OCR Cost:</span>
                              <span className="font-medium text-gray-900">${estimatedCost.toFixed(3)}</span>
                            </div>
                            <Button 
                              className="w-full mt-3" 
                              disabled={selectedSections.length === 0}
                              onClick={() => processSectionsMutation.mutate()}
                              data-testid="button-process-sections"
                            >
                              {processSectionsMutation.isPending ? (
                                <>
                                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                  Processing OCR...
                                </>
                              ) : (
                                <>
                                  <Zap className="h-4 w-4 mr-2" />
                                  Process Selected Sections ({selectedSections.length})
                                </>
                              )}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-center py-12 text-gray-500">
                      <Eye className="h-12 w-12 mx-auto mb-3 opacity-50" />
                      <p>Select a document from the list to preview it</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            ) : (
              <Card className="h-96">
                <CardContent className="flex items-center justify-center h-full">
                  <div className="text-center text-gray-500">
                    <Eye className="h-12 w-12 mx-auto mb-3 opacity-50" />
                    <p>Select a document from the list to get started</p>
                    <p className="text-sm mt-1">Choose sections for precise AI text extraction</p>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}