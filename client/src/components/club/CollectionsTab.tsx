import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { DocumentOCRPanel } from '@/components/DocumentOCRPanel';
import { useAdminAuth } from '@/hooks/use-admin-auth';
import { 
  Eye,
  Download,
  Trash2,
  Plus,
  FolderOpen,
  User,
  FileText,
  Image,
  Volume2,
  ExternalLink,
  Zap,
  Lock
} from 'lucide-react';

// Helper function to check if URL is a valid external URL (not a fake one)
function isValidExternalUrl(url: string): boolean {
  // Block all fake URL patterns
  if (url.startsWith('text-content-') || 
      url.startsWith('web-content-') ||
      url.match(/^[a-z]+-content-\d+/) || // Catch any *-content-timestamp pattern
      !url.includes('://')) { // Must be a real URL with protocol
    return false;
  }
  
  // Must start with http or https
  return url.startsWith('http://') || url.startsWith('https://');
}
import type { Submission } from '@shared/schema';

interface CollectionsTabProps {
  projectId: string;
}

export function CollectionsTab({ projectId }: CollectionsTabProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterType, setFilterType] = useState<string>('all');
  const [selectedContent, setSelectedContent] = useState<Submission | null>(null);
  const [ocrSubmission, setOcrSubmission] = useState<Submission | null>(null);
  const [isOcrModalOpen, setIsOcrModalOpen] = useState(false);
  
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { isAdmin } = useAdminAuth();

  const { data: submissionsData, isLoading } = useQuery({
    queryKey: ['/api/submissions', projectId],
    queryFn: async () => {
      const response = await fetch(`/api/submissions?project_id=${projectId}`);
      return response.json();
    },
  });

  const deleteSubmission = useMutation({
    mutationFn: async (submissionId: string) => {
      const response = await fetch(`/api/submissions/${submissionId}`, {
        method: 'DELETE',
      });
      if (!response.ok) throw new Error('Failed to delete submission');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/submissions'] });
      toast({
        title: "Content Deleted",
        description: "The submission has been removed from your collection.",
      });
    },
    onError: () => {
      toast({
        title: "Delete Failed",
        description: "Unable to delete the submission. Please try again.",
        variant: "destructive",
      });
    },
  });

  const submissions = submissionsData?.submissions || [];

  const filteredSubmissions = submissions.filter((submission: Submission) => {
    const matchesSearch = submission.title?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         submission.contributor_name?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = filterStatus === 'all' || submission.status === filterStatus;
    const matchesType = filterType === 'all' || submission.content_type === filterType || submission.source_type === filterType;
    return matchesSearch && matchesStatus && matchesType;
  });

  const getFileIcon = (type: string) => {
    switch (type) {
      case 'audio': return <Volume2 className="h-4 w-4" />;
      case 'photo': case 'image': return <Image className="h-4 w-4" />;
      case 'document': return <FileText className="h-4 w-4" />;
      case 'url': return <ExternalLink className="h-4 w-4" />;
      default: return <FileText className="h-4 w-4" />;
    }
  };

  const getStatusVariant = (fileType: string | null, status: string) => {
    // Images are always ready when uploaded, regardless of stored status
    if (fileType === 'photo' || fileType === 'image') {
      return 'default'; // Always show as ready/complete
    }
    return status === 'transcribed' ? 'default' : 'secondary';
  };

  const getStatusLabel = (fileType: string | null, status: string) => {
    // Images are always "ready" - no transcription needed
    if (fileType === 'photo' || fileType === 'image') {
      return 'ready';
    }
    return status;
  };

  const isReadyForDraft = (submission: Submission) => {
    // Images are always ready for draft use
    if (submission.content_type === 'photo' || submission.content_type === 'image') {
      return true;
    }
    return submission.status === 'transcribed'; // Audio/docs need transcription
  };

  const handleDownload = async (submission: Submission) => {
    if (submission.audio_file_path) {
      try {
        const response = await fetch(submission.audio_file_path);
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = submission.original_filename || submission.title || 'download';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
      } catch (error) {
        toast({
          title: "Download Failed",
          description: "Unable to download the file. Please try again.",
          variant: "destructive",
        });
      }
    }
  };

  const isOCRProcessable = (submission: Submission) => {
    return (submission.content_type === 'document' || 
            submission.content_type === 'image') && 
            isAdmin;
  };

  const handleOCRClick = (submission: Submission) => {
    if (!isAdmin) {
      toast({
        title: "Admin Access Required",
        description: "OCR processing requires admin authentication.",
        variant: "destructive",
      });
      return;
    }
    setOcrSubmission(submission);
    setIsOcrModalOpen(true);
  };

  const handleOCRComplete = () => {
    toast({
      title: "OCR Complete",
      description: "Document processing finished successfully.",
    });
    setIsOcrModalOpen(false);
    setOcrSubmission(null);
    queryClient.invalidateQueries({ queryKey: ['/api/submissions'] });
  };

  const handleOCRError = (error: string) => {
    console.error('OCR Error:', error);
    // Toast already shown by OCRPanel, just close modal
    setIsOcrModalOpen(false);
    setOcrSubmission(null);
  };


  if (isLoading) {
    return <div className="text-center py-8">Loading collections...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Header with stats */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Content Collections</h2>
          <p className="text-gray-600">{filteredSubmissions.length} items in collection</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-4">
        <div className="flex-1 min-w-64">
          <Input
            placeholder="Search by title or contributor..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full"
            data-testid="input-search-collections"
          />
        </div>
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="w-48" data-testid="select-filter-status">
            <SelectValue placeholder="Filter by status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="uploaded">Uploaded</SelectItem>
            <SelectItem value="transcribing">Processing</SelectItem>
            <SelectItem value="transcribed">Ready</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger className="w-48" data-testid="select-filter-type">
            <SelectValue placeholder="Filter by type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="audio">Audio</SelectItem>
            <SelectItem value="document">Document</SelectItem>
            <SelectItem value="photo">Photo</SelectItem>
            <SelectItem value="url">Web Content</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Content Table */}
      <div className="border rounded-lg overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12">Type</TableHead>
              <TableHead>Title</TableHead>
              <TableHead>Contributor</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">
                <div className="flex items-center justify-end gap-4 text-xs text-gray-500">
                  <span>View</span>
                  <span>OCR</span>
                  <span>Download</span>
                  <span>Delete</span>
                </div>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredSubmissions.map((submission: Submission) => (
              <TableRow key={submission.id} className="hover:bg-gray-50">
                <TableCell>
                  <div className="flex items-center justify-center">
                    {getFileIcon(submission.content_type || submission.source_type || '')}
                  </div>
                </TableCell>
                <TableCell>
                  <div>
                    <div className="font-medium" data-testid={`text-submission-title-${submission.id}`}>
                      {submission.title || 'Untitled Submission'}
                    </div>
                    {submission.notes && (
                      <div className="text-sm text-gray-500 truncate max-w-xs">
                        {submission.notes}
                      </div>
                    )}
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1">
                    <User className="h-3 w-3 text-gray-400" />
                    <span className="text-sm">{submission.contributor_name || 'Anonymous'}</span>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="text-sm text-gray-600">
                    {submission.created_at ? new Date(submission.created_at).toLocaleDateString() : 'Unknown'}
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant={getStatusVariant(submission.content_type, submission.status)}>
                    {getStatusLabel(submission.content_type, submission.status)}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1 justify-end">
                    {/* View Content */}
                    <Dialog>
                      <DialogTrigger asChild>
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          onClick={() => setSelectedContent(submission)}
                          data-testid={`button-view-${submission.id}`}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </DialogTrigger>
                      <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
                        <DialogHeader>
                          <DialogTitle>{selectedContent?.title || 'Content Details'}</DialogTitle>
                        </DialogHeader>
                        {selectedContent && (
                          <ContentViewer submission={selectedContent} />
                        )}
                      </DialogContent>
                    </Dialog>

                    {/* OCR Processing */}
                    {isOCRProcessable(submission) && (
                      <Button 
                        variant="ghost" 
                        size="sm"
                        onClick={() => handleOCRClick(submission)}
                        className="text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                        title="Process OCR"
                        data-testid={`button-ocr-${submission.id}`}
                      >
                        {!isAdmin ? <Lock className="h-4 w-4" /> : <Zap className="h-4 w-4" />}
                      </Button>
                    )}

                    {/* Download */}
                    {submission.audio_file_path && (
                      <Button 
                        variant="ghost" 
                        size="sm"
                        onClick={() => handleDownload(submission)}
                        data-testid={`button-download-${submission.id}`}
                      >
                        <Download className="h-4 w-4" />
                      </Button>
                    )}


                    {/* Delete */}
                    <Button 
                      variant="ghost" 
                      size="sm"
                      className="text-red-600 hover:text-red-700 hover:bg-red-50"
                      onClick={() => deleteSubmission.mutate(submission.id)}
                      disabled={deleteSubmission.isPending}
                      data-testid={`button-delete-${submission.id}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {filteredSubmissions.length === 0 && (
        <div className="text-center py-12">
          <FolderOpen className="h-16 w-16 text-gray-300 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-600 mb-2">No collections found</h3>
          <p className="text-gray-500">
            {searchTerm || filterStatus !== 'all' || filterType !== 'all' 
              ? 'Try adjusting your filters or search terms'
              : 'Upload some content to get started'}
          </p>
        </div>
      )}

      {/* OCR Processing Modal */}
      <Dialog open={isOcrModalOpen} onOpenChange={(open) => {
        if (!open) {
          setIsOcrModalOpen(false);
          setOcrSubmission(null);
        }
      }}>
        <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-blue-600" />
              OCR Processing: {ocrSubmission?.title}
            </DialogTitle>
          </DialogHeader>
          {ocrSubmission && (
            <DocumentOCRPanel 
              submissionId={ocrSubmission.id}
              onComplete={handleOCRComplete}
              onError={handleOCRError}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Content Viewer Component
function ContentViewer({ submission }: { submission: Submission }) {
  const fileType = submission.content_type || submission.source_type || '';
  
  const getStatusVariant = (fileType: string | null, status: string) => {
    if (fileType === 'photo' || fileType === 'image') {
      return status === 'uploaded' ? 'default' : 'secondary';
    }
    return status === 'transcribed' ? 'default' : 'secondary';
  };

  const getStatusLabel = (fileType: string | null, status: string) => {
    if (fileType === 'photo' || fileType === 'image') {
      return status === 'uploaded' ? 'ready' : status;
    }
    return status;
  };
  
  return (
    <div className="space-y-4">
      {/* Metadata */}
      <div className="grid grid-cols-2 gap-4 p-4 bg-gray-50 rounded-lg">
        <div>
          <span className="text-sm font-medium text-gray-500">Contributor:</span>
          <p className="text-sm">{submission.contributor_name || 'Anonymous'}</p>
        </div>
        <div>
          <span className="text-sm font-medium text-gray-500">Date:</span>
          <p className="text-sm">{submission.created_at ? new Date(submission.created_at).toLocaleDateString() : 'Unknown'}</p>
        </div>
        <div>
          <span className="text-sm font-medium text-gray-500">Type:</span>
          <p className="text-sm">{fileType}</p>
        </div>
        <div>
          <span className="text-sm font-medium text-gray-500">Status:</span>
          <Badge variant={getStatusVariant(submission.content_type, submission.status)}>
            {getStatusLabel(submission.content_type, submission.status)}
          </Badge>
        </div>
      </div>

      {/* Content Preview */}
      <div className="border rounded-lg p-4">
        {fileType === 'audio' && submission.audio_file_path && (
          <div className="space-y-4">
            <audio controls className="w-full">
              <source src={submission.audio_file_path} />
              Your browser does not support the audio element.
            </audio>
            <p className="text-sm text-gray-500">
              {submission.original_filename || submission.title}
            </p>
            {submission.extracted_text && (
              <div>
                <h4 className="font-medium mb-2">Transcript:</h4>
                <div className="max-h-64 overflow-y-auto p-3 bg-gray-50 rounded text-sm">
                  {submission.extracted_text}
                </div>
              </div>
            )}
          </div>
        )}
        
        {/* Text Content (YouTube transcripts, pasted text) */}
        {fileType === 'text' && submission.extracted_text && (
          <div className="space-y-4">
            <div>
              <h4 className="font-medium mb-2">Text Content:</h4>
              <div className="max-h-64 overflow-y-auto p-3 bg-gray-50 rounded text-sm whitespace-pre-wrap">
                {submission.extracted_text}
              </div>
            </div>
            <p className="text-sm text-gray-500">
              {submission.extracted_text.length.toLocaleString()} characters • {Math.ceil(submission.extracted_text.length / 1000)} KB
            </p>
          </div>
        )}
        
        {(fileType === 'photo' || fileType === 'image') && submission.audio_file_path && (
          <div className="text-center">
            <img 
              src={submission.audio_file_path} 
              alt={submission.title || 'Uploaded image'}
              className="max-w-full max-h-96 mx-auto rounded-lg shadow-sm"
              onError={(e) => {
                console.error('Image failed to load:', submission.audio_file_path);
                e.currentTarget.style.display = 'none';
              }}
            />
            <p className="text-sm text-gray-500 mt-2">
              {submission.original_filename || submission.title}
            </p>
          </div>
        )}
        
        {fileType === 'document' && (
          <div className="space-y-4">
            <div className="flex items-center justify-center p-8 border-2 border-dashed border-gray-300 rounded-lg">
              <div className="text-center">
                <FileText className="h-12 w-12 text-gray-400 mx-auto mb-2" />
                <p className="text-sm text-gray-600">Document</p>
                <p className="text-xs text-gray-500 mb-2">
                  {submission.original_filename || submission.title}
                </p>
                {submission.audio_file_path && (
                  <Button 
                    variant="outline" 
                    size="sm" 
                    className="mt-2"
                    onClick={() => submission.audio_file_path && window.open(submission.audio_file_path, '_blank')}
                  >
                    <ExternalLink className="h-4 w-4 mr-2" />
                    Open Document
                  </Button>
                )}
              </div>
            </div>
            {submission.extracted_text && submission.extracted_text?.trim() && (
              <div>
                <h4 className="font-medium mb-2">Content:</h4>
                <div className="max-h-64 overflow-y-auto p-3 bg-gray-50 rounded text-sm whitespace-pre-wrap">
                  {submission.extracted_text}
                </div>
              </div>
            )}
            {(!submission.extracted_text || submission.extracted_text?.trim() === '') && submission.audio_file_path && (
              <div className="p-3 bg-yellow-50 border border-yellow-200 rounded text-sm text-yellow-700">
                Text extraction is being processed...
              </div>
            )}
          </div>
        )}
        
        {fileType === 'url' && submission.source_url && isValidExternalUrl(submission.source_url) && (
          <div className="space-y-4">
            <div className="flex items-center justify-center p-8 border-2 border-dashed border-blue-200 rounded-lg bg-blue-50">
              <div className="text-center">
                <ExternalLink className="h-12 w-12 text-blue-500 mx-auto mb-2" />
                <p className="text-sm text-gray-600 mb-2">Web Article - URL Stored</p>
                <p className="text-xs text-gray-500 mb-4 max-w-xs truncate">
                  {submission.source_url}
                </p>
                <Button 
                  variant="outline" 
                  size="sm" 
                  className="mt-2 border-blue-300 text-blue-700 hover:bg-blue-100"
                  onClick={() => submission.source_url && window.open(submission.source_url, '_blank')}
                >
                  <ExternalLink className="h-4 w-4 mr-2" />
                  Go to Article
                </Button>
              </div>
            </div>
            <div className="bg-green-50 border border-green-200 rounded p-3">
              <p className="text-sm text-green-700">
                📚 <strong>Ready for Chapter Creation</strong> - This URL will be processed by AI during chapter generation to extract relevant content.
              </p>
            </div>
          </div>
        )}
        
        {/* Fallback: Any content with extracted text that hasn't been handled above */}
        {submission.extracted_text && submission.extracted_text?.trim() && 
         fileType !== 'audio' && 
         !(fileType === 'url' && submission.source_url && isValidExternalUrl(submission.source_url)) && (
          <div className="space-y-4">
            <div className="flex items-center justify-center p-8 border-2 border-dashed border-green-200 rounded-lg bg-green-50">
              <div className="text-center">
                <FileText className="h-12 w-12 text-green-500 mx-auto mb-2" />
                <p className="text-sm text-gray-600 mb-2">Text Content</p>
                <p className="text-xs text-gray-500">
                  {submission.original_filename || submission.title}
                </p>
              </div>
            </div>
            <div>
              <h4 className="font-medium mb-2">Content:</h4>
              <div className="max-h-64 overflow-y-auto p-3 bg-gray-50 rounded text-sm whitespace-pre-wrap">
                {submission.extracted_text}
              </div>
            </div>
            <div className="bg-green-50 border border-green-200 rounded p-3">
              <p className="text-sm text-green-700">
                ✅ <strong>Ready for Chapter Creation</strong> - This text content is available for AI chapter generation.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Notes */}
      {submission.notes && (
        <div>
          <h4 className="font-medium mb-2">Notes:</h4>
          <p className="text-sm text-gray-700 p-3 bg-gray-50 rounded">{submission.notes}</p>
        </div>
      )}
    </div>
  );
}