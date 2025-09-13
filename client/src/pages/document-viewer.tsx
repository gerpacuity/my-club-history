import { useState, useEffect } from 'react';
import { useLocation, useRoute } from 'wouter';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Checkbox } from '@/components/ui/checkbox';
import { Separator } from '@/components/ui/separator';
import { 
  FileText, 
  Search,
  Filter,
  Download,
  CheckCircle,
  Circle,
  Eye,
  ArrowLeft,
  BookOpen,
  Layers,
  Target,
  User,
  Calendar,
  MapPin,
  Settings,
  ChevronRight,
  FileImage,
  Newspaper,
  Tag
} from 'lucide-react';
import { format } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import type { Document, Section, Page, Story } from '@shared/schema';
import clubBooksImage from '@assets/club-books.png';

// Type definitions for API responses
interface DocumentWithPages extends Document {
  pages: Page[];
  sections: Section[];
}

interface SectionWithExtraction extends Section {
  text?: string;
  confidence?: string;
  provider?: string;
}

export default function DocumentViewer() {
  const [match, params] = useRoute("/documents/:documentId");
  const [location, navigate] = useLocation();
  const documentId = params?.documentId;
  
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterScore, setFilterScore] = useState<string>('all');
  const [selectedSections, setSelectedSections] = useState<Set<string>>(new Set());
  const [showOnlySelected, setShowOnlySelected] = useState(false);
  
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Fetch document details with pages and sections
  const { data: documentData, isLoading: isLoadingDocument, error: documentError } = useQuery({
    queryKey: ['/api/documents', documentId],
    enabled: !!documentId,
    queryFn: async () => {
      if (!documentId) throw new Error('Document ID required');
      const response = await fetch(`/api/documents/${documentId}`);
      if (!response.ok) throw new Error('Failed to fetch document');
      return response.json() as Promise<{ document: DocumentWithPages }>;
    },
  });

  // Fetch sections separately for more detailed data
  const { data: sectionsData, isLoading: isLoadingSections } = useQuery({
    queryKey: ['/api/documents', documentId, 'sections'],
    enabled: !!documentId,
    queryFn: async () => {
      if (!documentId) throw new Error('Document ID required');
      const response = await fetch(`/api/documents/${documentId}/sections`);
      if (!response.ok) throw new Error('Failed to fetch sections');
      return response.json() as Promise<{ sections: SectionWithExtraction[] }>;
    },
  });

  // Fetch stories for this document
  const { data: storiesData } = useQuery({
    queryKey: ['/api/documents', documentId, 'stories'],
    enabled: !!documentId,
    queryFn: async () => {
      if (!documentId) throw new Error('Document ID required');
      const response = await fetch(`/api/documents/${documentId}/stories`);
      if (!response.ok) throw new Error('Failed to fetch stories');
      return response.json() as Promise<{ stories: Story[] }>;
    },
  });

  // Mutation to update section selection
  const updateSectionMutation = useMutation({
    mutationFn: async ({ sectionId, selected }: { sectionId: string; selected: boolean }) => {
      const response = await fetch(`/api/sections/${sectionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selected }),
      });
      if (!response.ok) throw new Error('Failed to update section');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/documents', documentId, 'sections'] });
    },
    onError: () => {
      toast({
        title: "Update Failed",
        description: "Failed to update section selection",
        variant: "destructive"
      });
    }
  });

  const document = documentData?.document;
  const sections = sectionsData?.sections || [];
  const stories = storiesData?.stories || [];

  // Handle section selection toggle
  const toggleSectionSelection = (sectionId: string, currentlySelected: boolean) => {
    const newSelected = new Set(selectedSections);
    if (currentlySelected) {
      newSelected.delete(sectionId);
    } else {
      newSelected.add(sectionId);
    }
    setSelectedSections(newSelected);
    
    // Update in database
    updateSectionMutation.mutate({ 
      sectionId, 
      selected: !currentlySelected 
    });
  };

  // Filter sections based on search and filters
  const filteredSections = sections.filter((section: SectionWithExtraction) => {
    const matchesSearch = searchTerm === '' || 
      section.preview_text?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = filterType === 'all' || section.section_type === filterType;
    const matchesScore = filterScore === 'all' || 
      (filterScore === 'high' && (section.relevance_score || 0) >= 8) ||
      (filterScore === 'medium' && (section.relevance_score || 0) >= 5 && (section.relevance_score || 0) < 8) ||
      (filterScore === 'low' && (section.relevance_score || 0) < 5);
    const matchesSelection = !showOnlySelected || selectedSections.has(section.id);
    
    return matchesSearch && matchesType && matchesScore && matchesSelection;
  });

  // Get relevance score color
  const getScoreColor = (score: number | null) => {
    if (!score) return 'bg-gray-100 text-gray-600';
    if (score >= 8) return 'bg-green-100 text-green-800';
    if (score >= 5) return 'bg-yellow-100 text-yellow-800';
    return 'bg-red-100 text-red-800';
  };

  // Get section type icon
  const getSectionIcon = (type: string | null) => {
    switch (type) {
      case 'article': return <Newspaper className="h-4 w-4" />;
      case 'header': return <FileText className="h-4 w-4" />;
      case 'caption': return <Tag className="h-4 w-4" />;
      case 'ad': return <FileImage className="h-4 w-4" />;
      default: return <FileText className="h-4 w-4" />;
    }
  };

  if (!match) {
    return <div>Invalid document URL</div>;
  }

  if (isLoadingDocument || isLoadingSections) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Loading document...</p>
        </div>
      </div>
    );
  }

  if (documentError || !document) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <FileText className="h-16 w-16 text-gray-400 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-600 mb-2">Document not found</h3>
          <p className="text-gray-500 mb-4">The document you're looking for doesn't exist or has been removed.</p>
          <Button onClick={() => navigate('/status')} data-testid="button-back-to-status">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Status
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-slate-100">
      {/* Hero Section */}
      <div 
        className="relative py-16"
        style={{
          backgroundImage: `url(${clubBooksImage})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat'
        }}
      >
        <div className="absolute inset-0 bg-gradient-to-br from-slate-900/95 via-slate-800/90 to-slate-900/95"></div>
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent"></div>
        <div className="relative z-10 max-w-7xl mx-auto px-6">
          {/* Breadcrumb */}
          <div className="flex items-center text-white/80 text-sm mb-6">
            <Button 
              variant="ghost" 
              size="sm"
              className="text-white/80 hover:text-white hover:bg-white/10 p-0 h-auto"
              onClick={() => navigate('/status')}
              data-testid="button-breadcrumb-status"
            >
              Status
            </Button>
            <ChevronRight className="h-4 w-4 mx-2" />
            <span className="text-white font-medium">Document Viewer</span>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between">
            <div className="mb-6 lg:mb-0">
              <div className="inline-flex items-center px-4 py-2 rounded-full bg-white/10 backdrop-blur-md text-white text-sm font-medium mb-4 border border-white/20">
                <FileText className="h-4 w-4 mr-2" />
                Document Analysis
              </div>
              <h1 className="text-4xl lg:text-5xl font-light text-white mb-4 leading-tight">
                {document.title}
              </h1>
              <div className="flex flex-wrap gap-4 text-white/90">
                {document.contributor && (
                  <div className="flex items-center">
                    <User className="h-4 w-4 mr-2" />
                    {document.contributor}
                  </div>
                )}
                {document.period && (
                  <div className="flex items-center">
                    <Calendar className="h-4 w-4 mr-2" />
                    {document.period}
                  </div>
                )}
                {document.location && (
                  <div className="flex items-center">
                    <MapPin className="h-4 w-4 mr-2" />
                    {document.location}
                  </div>
                )}
              </div>
            </div>

            {/* Quick Stats */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/20">
                <div className="text-2xl font-bold text-white">{document.pages?.length || 0}</div>
                <div className="text-white/80 text-sm">Pages</div>
              </div>
              <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/20">
                <div className="text-2xl font-bold text-white">{sections.length}</div>
                <div className="text-white/80 text-sm">Sections</div>
              </div>
              <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/20">
                <div className="text-2xl font-bold text-white">{selectedSections.size}</div>
                <div className="text-white/80 text-sm">Selected</div>
              </div>
              <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/20">
                <div className="text-2xl font-bold text-white">{stories.length}</div>
                <div className="text-white/80 text-sm">Stories</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-12">
        <Tabs defaultValue="sections" className="space-y-6">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="sections" data-testid="tab-sections">
              <Layers className="h-4 w-4 mr-2" />
              Sections ({sections.length})
            </TabsTrigger>
            <TabsTrigger value="stories" data-testid="tab-stories">
              <BookOpen className="h-4 w-4 mr-2" />
              Stories ({stories.length})
            </TabsTrigger>
            <TabsTrigger value="settings" data-testid="tab-settings">
              <Settings className="h-4 w-4 mr-2" />
              Settings
            </TabsTrigger>
          </TabsList>

          <TabsContent value="sections" className="space-y-6">
            {/* Filters */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center">
                  <Filter className="h-5 w-5 mr-2" />
                  Filter Sections
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Search Content</label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                      <Input
                        placeholder="Search section text..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="pl-10"
                        data-testid="input-search-sections"
                      />
                    </div>
                  </div>
                  
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Section Type</label>
                    <Select value={filterType} onValueChange={setFilterType}>
                      <SelectTrigger data-testid="select-filter-type">
                        <SelectValue placeholder="All types" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Types</SelectItem>
                        <SelectItem value="article">Article</SelectItem>
                        <SelectItem value="header">Header</SelectItem>
                        <SelectItem value="caption">Caption</SelectItem>
                        <SelectItem value="ad">Advertisement</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium">Relevance Score</label>
                    <Select value={filterScore} onValueChange={setFilterScore}>
                      <SelectTrigger data-testid="select-filter-score">
                        <SelectValue placeholder="All scores" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Scores</SelectItem>
                        <SelectItem value="high">High (8+)</SelectItem>
                        <SelectItem value="medium">Medium (5-7)</SelectItem>
                        <SelectItem value="low">Low (0-4)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium">View Options</label>
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id="show-selected"
                        checked={showOnlySelected}
                        onCheckedChange={(checked) => setShowOnlySelected(checked as boolean)}
                        data-testid="checkbox-show-selected"
                      />
                      <label htmlFor="show-selected" className="text-sm">
                        Show only selected
                      </label>
                    </div>
                  </div>
                </div>

                {selectedSections.size > 0 && (
                  <div className="mt-4 pt-4 border-t">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-gray-600">
                        {selectedSections.size} section{selectedSections.size !== 1 ? 's' : ''} selected
                      </span>
                      <div className="flex gap-2">
                        <Button 
                          variant="outline" 
                          size="sm"
                          onClick={() => {
                            setSelectedSections(new Set());
                            // Clear selections in database would require batch update API
                          }}
                          data-testid="button-clear-selections"
                        >
                          Clear All
                        </Button>
                        <Button 
                          variant="default" 
                          size="sm"
                          onClick={() => {
                            // This would trigger story assembly with selected sections
                            toast({
                              title: "Story Assembly",
                              description: "This feature will assemble selected sections into a story.",
                            });
                          }}
                          data-testid="button-assemble-story"
                        >
                          <BookOpen className="h-4 w-4 mr-2" />
                          Assemble Story
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Sections List */}
            <div className="space-y-4">
              {filteredSections.length === 0 ? (
                <Card>
                  <CardContent className="text-center py-12">
                    <Layers className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-medium text-gray-600 mb-2">No sections found</h3>
                    <p className="text-gray-500">
                      {searchTerm || filterType !== 'all' || filterScore !== 'all' || showOnlySelected
                        ? 'Try adjusting your filters or search terms'
                        : 'This document has no processed sections yet'}
                    </p>
                  </CardContent>
                </Card>
              ) : (
                filteredSections.map((section: SectionWithExtraction) => (
                  <Card key={section.id} className={`${selectedSections.has(section.id) || section.selected ? 'ring-2 ring-blue-500 bg-blue-50/50' : ''}`}>
                    <CardHeader>
                      <div className="flex items-start justify-between">
                        <div className="flex items-center space-x-3">
                          <Checkbox
                            checked={selectedSections.has(section.id) || section.selected}
                            onCheckedChange={(checked) => toggleSectionSelection(section.id, selectedSections.has(section.id) || section.selected)}
                            data-testid={`checkbox-section-${section.id}`}
                          />
                          <div className="flex items-center space-x-2">
                            {getSectionIcon(section.section_type)}
                            <span className="font-medium text-sm capitalize">
                              {section.section_type || 'Content'}
                            </span>
                          </div>
                        </div>
                        
                        <div className="flex items-center space-x-2">
                          {section.relevance_score !== null && (
                            <Badge className={getScoreColor(section.relevance_score)}>
                              <Target className="h-3 w-3 mr-1" />
                              Score: {section.relevance_score}/10
                            </Badge>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              // Toggle section expansion or view details
                            }}
                            data-testid={`button-view-section-${section.id}`}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </CardHeader>
                    
                    <CardContent>
                      {section.preview_text && (
                        <div className="space-y-3">
                          <div className="text-sm text-gray-700 whitespace-pre-wrap line-clamp-4">
                            {section.preview_text}
                          </div>
                          
                          {section.text && section.text !== section.preview_text && (
                            <details className="text-sm">
                              <summary className="cursor-pointer text-blue-600 hover:text-blue-800">
                                View extracted text
                              </summary>
                              <div className="mt-2 p-3 bg-gray-50 rounded text-gray-700 whitespace-pre-wrap">
                                {section.text}
                              </div>
                            </details>
                          )}

                          {section.provider && (
                            <div className="flex items-center gap-4 pt-2 border-t text-xs text-gray-500">
                              <span>Extracted by: {section.provider}</span>
                              {section.confidence && (
                                <span>Confidence: {section.confidence}</span>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                      
                      {!section.preview_text && (
                        <div className="text-center py-4 text-gray-500">
                          <FileText className="h-8 w-8 mx-auto mb-2 text-gray-300" />
                          <p className="text-sm">No text content available</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          </TabsContent>

          <TabsContent value="stories" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center">
                  <BookOpen className="h-5 w-5 mr-2" />
                  Assembled Stories
                </CardTitle>
              </CardHeader>
              <CardContent>
                {stories.length === 0 ? (
                  <div className="text-center py-8">
                    <BookOpen className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-medium text-gray-600 mb-2">No stories created</h3>
                    <p className="text-gray-500 mb-4">
                      Select sections and assemble them into stories to see them here.
                    </p>
                    <Button onClick={() => window.location.hash = '#sections'}>
                      <Layers className="h-4 w-4 mr-2" />
                      View Sections
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {stories.map((story) => (
                      <Card key={story.id}>
                        <CardHeader>
                          <CardTitle className="text-lg">{story.title || 'Untitled Story'}</CardTitle>
                        </CardHeader>
                        <CardContent>
                          {story.text && (
                            <div className="text-sm text-gray-700 whitespace-pre-wrap">
                              {story.text}
                            </div>
                          )}
                          <div className="mt-4 flex items-center justify-between">
                            <span className="text-xs text-gray-500">
                              Assembled from {story.section_ids ? JSON.parse(story.section_ids).length : 0} sections
                            </span>
                            <Button variant="outline" size="sm">
                              <Download className="h-4 w-4 mr-2" />
                              Export
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="settings" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center">
                  <Settings className="h-5 w-5 mr-2" />
                  Document Settings
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <h4 className="font-medium mb-2">Document Information</h4>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <span className="text-gray-500">Document ID:</span>
                      <div className="font-mono">{document.id}</div>
                    </div>
                    <div>
                      <span className="text-gray-500">Status:</span>
                      <div className="capitalize">{document.status}</div>
                    </div>
                    <div>
                      <span className="text-gray-500">Created:</span>
                      <div>{document.created_at ? format(new Date(document.created_at), 'PPpp') : 'Unknown'}</div>
                    </div>
                    <div>
                      <span className="text-gray-500">Submission ID:</span>
                      <div className="font-mono">{document.submission_id || 'None'}</div>
                    </div>
                  </div>
                </div>
                
                <Separator />
                
                <div>
                  <h4 className="font-medium mb-2">Export Options</h4>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm">
                      <Download className="h-4 w-4 mr-2" />
                      Export All Sections
                    </Button>
                    <Button variant="outline" size="sm">
                      <Download className="h-4 w-4 mr-2" />
                      Export Selected Only
                    </Button>
                    <Button variant="outline" size="sm">
                      <Download className="h-4 w-4 mr-2" />
                      Export Stories
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}