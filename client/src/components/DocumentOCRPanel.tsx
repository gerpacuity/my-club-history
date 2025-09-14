import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { useToast } from '@/hooks/use-toast';
import { FileText, Loader2, Zap, DollarSign, AlertCircle, Copy, Download, CheckCircle, ArrowRight, BookOpen } from 'lucide-react';

interface PendingDocument {
  id: string;
  title: string;
  file_path: string;
  status: string;
  submission_id: string;
  created_at: string;
}

interface FilteredContent {
  pageNumber: number;
  text: string;
  relevanceScore: number;
  extractionId: string;
}

interface OCRProgress {
  step: 'idle' | 'ocr' | 'filtering' | 'complete';
  progress: number;
  message: string;
}

interface DocumentOCRPanelProps {
  submissionId: string;
  onComplete?: () => void;
  onError?: (error: string) => void;
}

export function DocumentOCRPanel({ submissionId, onComplete, onError }: DocumentOCRPanelProps) {
  const [subject, setSubject] = useState('');
  const [context, setContext] = useState('');
  const [progress, setProgress] = useState<OCRProgress>({ 
    step: 'idle', 
    progress: 0, 
    message: 'Ready to extract content' 
  });
  const [filteredResults, setFilteredResults] = useState<FilteredContent[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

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
      return response.json() as Promise<PendingDocument>;
    },
  });

  // Set default subject based on document title
  useEffect(() => {
    if (documentData && !subject) {
      // Create a descriptive subject based on the document title
      const cleanTitle = documentData.title.replace(/\.(pdf|jpg|jpeg|png)$/i, '');
      setSubject(`Extract content related to ${cleanTitle}`);
    }
  }, [documentData, subject]);

  // Combined OCR + Filter mutation for simplified workflow
  const extractContentMutation = useMutation({
    mutationFn: async () => {
      if (!documentData?.id) throw new Error('No document selected');
      if (!subject.trim()) throw new Error('Subject is required for content extraction');
      
      setIsProcessing(true);
      setProgress({ step: 'ocr', progress: 25, message: 'Extracting text from document...' });
      
      // Step 1: Full document OCR
      const ocrResponse = await fetch(`/api/documents/${documentData.id}/ocr-full`, {
        method: 'POST',
        credentials: 'include',
      });
      
      if (!ocrResponse.ok) {
        if (ocrResponse.status === 401) {
          throw new Error('Admin authentication required. Please log in again.');
        }
        if (ocrResponse.status === 429) {
          throw new Error('OCR usage limit exceeded for this document. Please try again later.');
        }
        const errorData = await ocrResponse.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to extract text from document');
      }
      
      const ocrResult = await ocrResponse.json();
      setProgress({ step: 'filtering', progress: 60, message: 'Filtering relevant content with AI...' });
      
      // Step 2: AI Content Filtering
      const filterResponse = await fetch(`/api/documents/${documentData.id}/filter-content`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: subject.trim(),
          context: context.trim() || undefined,
          keywords: [],
          excludeKeywords: [],
          projectId: documentData.submission_id
        }),
      });
      
      if (!filterResponse.ok) {
        const errorData = await filterResponse.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to filter document content');
      }
      
      const filterResult = await filterResponse.json();
      setProgress({ step: 'complete', progress: 100, message: 'Content extraction complete!' });
      
      return {
        ocrResult,
        filterResult,
        totalTokensUsed: (ocrResult.summary?.totalTokensUsed || 0) + (filterResult.tokensUsed || 0),
        costEstimate: filterResult.costEstimate || '$0.00'
      };
    },
    onSuccess: (data) => {
      setIsProcessing(false);
      setFilteredResults(data.filterResult.results || []);
      
      toast({
        title: "Content Extraction Complete",
        description: `Successfully extracted and filtered content using ${data.totalTokensUsed || 0} tokens (${data.costEstimate || '$0.00'}).`,
      });
      
      queryClient.invalidateQueries({ queryKey: ['/api/submissions', submissionId, 'document'] });
      queryClient.invalidateQueries({ queryKey: ['/api/submissions'] });
      onComplete?.();
    },
    onError: (error) => {
      setIsProcessing(false);
      setProgress({ step: 'idle', progress: 0, message: 'Ready to extract content' });
      
      const errorMessage = error instanceof Error ? error.message : "Failed to extract content. Please try again.";
      toast({
        title: "Content Extraction Failed",
        description: errorMessage,
        variant: "destructive"
      });
      onError?.(errorMessage);
      console.error('Content extraction error:', error);
    }
  });

  const handleCopyResults = () => {
    const text = filteredResults
      .map(result => `Page ${result.pageNumber}:\n${result.text}\n`)
      .join('\n---\n\n');
    
    navigator.clipboard.writeText(text);
    toast({
      title: "Content Copied",
      description: "Extracted content has been copied to your clipboard.",
    });
  };

  const handleDownloadResults = () => {
    const text = filteredResults
      .map(result => `Page ${result.pageNumber}:\n${result.text}\n`)
      .join('\n---\n\n');
    
    const blob = new Blob([text], { type: 'text/plain' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${documentData?.title || 'document'}-extracted-content.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
    
    toast({
      title: "Content Downloaded",
      description: "Extracted content has been saved as a text file.",
    });
  };

  const getProgressColor = () => {
    switch (progress.step) {
      case 'ocr': return 'bg-blue-500';
      case 'filtering': return 'bg-yellow-500';
      case 'complete': return 'bg-green-500';
      default: return 'bg-gray-300';
    }
  };

  const getStepIcon = (stepName: string) => {
    const isActive = progress.step === stepName;
    const isComplete = ['ocr', 'filtering'].indexOf(stepName) < ['ocr', 'filtering'].indexOf(progress.step);
    
    if (isComplete || (stepName === 'complete' && progress.step === 'complete')) {
      return <CheckCircle className="h-5 w-5 text-green-600" />;
    }
    if (isActive) {
      return <Loader2 className="h-5 w-5 animate-spin text-blue-600" />;
    }
    return <div className="h-5 w-5 rounded-full border-2 border-gray-300" />;
  };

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
        <Skeleton className="h-32 w-full" />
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

  // Dynamic cost estimation based on document size - will be replaced with real cost after processing
  const estimatedCost = 0.02; // Base estimate for full document OCR + filtering

  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <div className="text-center">
        <h2 className="text-2xl font-bold text-gray-900 mb-2">AI Content Extraction</h2>
        <p className="text-gray-600">{documentData.title}</p>
      </div>

      {/* Content Extraction Form */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen className="h-5 w-5" />
            Extract Relevant Content
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label htmlFor="subject">What content are you looking for?</Label>
            <Input
              id="subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., Tennis club history, championship results, member activities..."
              className="mt-1"
              data-testid="input-extraction-subject"
            />
            <p className="text-sm text-gray-500 mt-1">
              Describe what specific content you want to extract from this document
            </p>
          </div>

          <div>
            <Label htmlFor="context">Additional context (optional)</Label>
            <Textarea
              id="context"
              value={context}
              onChange={(e) => setContext(e.target.value)}
              placeholder="Any additional context that might help filter the content..."
              className="mt-1"
              rows={3}
              data-testid="textarea-extraction-context"
            />
          </div>

          {/* Cost Estimate */}
          <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
            <div className="flex items-center gap-2 text-blue-800">
              <DollarSign className="h-5 w-5" />
              <span className="font-medium">Cost Estimate</span>
            </div>
            <p className="text-sm text-blue-700 mt-1">
              Full document extraction and AI filtering: approximately ${estimatedCost.toFixed(3)}
            </p>
          </div>

          <Button
            onClick={() => extractContentMutation.mutate()}
            disabled={extractContentMutation.isPending || !subject.trim()}
            className="w-full bg-green-600 hover:bg-green-700"
            data-testid="button-extract-content"
          >
            {extractContentMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Extracting Content...
              </>
            ) : (
              <>
                <Zap className="h-4 w-4 mr-2" />
                Extract Content (${estimatedCost.toFixed(3)})
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {/* Progress Indicator */}
      {isProcessing && (
        <Card>
          <CardContent className="pt-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between text-sm">
                <span>{progress.message}</span>
                <span>{progress.progress}%</span>
              </div>
              <Progress value={progress.progress} className={`h-2 ${getProgressColor()}`} />
              
              {/* Step Indicators */}
              <div className="flex items-center justify-between mt-6">
                <div className="flex items-center gap-2">
                  {getStepIcon('ocr')}
                  <span className={`text-sm ${progress.step === 'ocr' ? 'font-medium text-blue-600' : 'text-gray-600'}`}>
                    OCR Extraction
                  </span>
                </div>
                <ArrowRight className="h-4 w-4 text-gray-400" />
                <div className="flex items-center gap-2">
                  {getStepIcon('filtering')}
                  <span className={`text-sm ${progress.step === 'filtering' ? 'font-medium text-yellow-600' : 'text-gray-600'}`}>
                    AI Filtering
                  </span>
                </div>
                <ArrowRight className="h-4 w-4 text-gray-400" />
                <div className="flex items-center gap-2">
                  {getStepIcon('complete')}
                  <span className={`text-sm ${progress.step === 'complete' ? 'font-medium text-green-600' : 'text-gray-600'}`}>
                    Complete
                  </span>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Results Display */}
      {filteredResults.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle className="h-5 w-5 text-green-600" />
                Extracted Content ({filteredResults.length} sections)
              </div>
              <div className="flex gap-2">
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={handleCopyResults}
                  data-testid="button-copy-results"
                >
                  <Copy className="h-4 w-4 mr-2" />
                  Copy
                </Button>
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={handleDownloadResults}
                  data-testid="button-download-results"
                >
                  <Download className="h-4 w-4 mr-2" />
                  Download
                </Button>
              </div>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4 max-h-96 overflow-y-auto">
              {filteredResults.map((result, index) => (
                <div 
                  key={`${result.extractionId}-${index}`} 
                  className="border rounded-lg p-4 space-y-2"
                  data-testid={`result-section-${index}`}
                >
                  <div className="flex items-center justify-between">
                    <Badge variant="outline" className="text-xs">
                      Page {result.pageNumber}
                    </Badge>
                    <Badge variant={result.relevanceScore > 7 ? 'default' : 'secondary'} className="text-xs">
                      {result.relevanceScore}/10 relevant
                    </Badge>
                  </div>
                  <div className="text-sm text-gray-800 whitespace-pre-wrap">
                    {result.text}
                  </div>
                </div>
              ))}
            </div>
            
            {filteredResults.length === 0 && (
              <div className="text-center py-8 text-gray-500">
                <FileText className="h-12 w-12 mx-auto mb-2 text-gray-300" />
                <p>No relevant content found for your search criteria.</p>
                <p className="text-sm">Try adjusting your subject or context.</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}