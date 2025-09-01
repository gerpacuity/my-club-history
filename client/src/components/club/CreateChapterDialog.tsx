import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { apiRequest } from '@/lib/queryClient';
import { 
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { 
  Loader2,
  FileText,
  User,
  Calendar
} from 'lucide-react';

interface CreateChapterDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
}

export function CreateChapterDialog({ open, onOpenChange, projectId }: CreateChapterDialogProps) {
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [selectedTranscripts, setSelectedTranscripts] = useState<string[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);

  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Fetch available submissions/transcripts
  const { data: submissionsData, isLoading } = useQuery({
    queryKey: ['/api/submissions', projectId],
    queryFn: async () => {
      const response = await fetch(`/api/submissions?project_id=${projectId}&status=transcribed`);
      return response.json();
    },
    enabled: open
  });

  const submissions = submissionsData?.submissions?.filter((s: any) => s.transcript) || [];

  const generateChapter = useMutation({
    mutationFn: async (data: { transcriptIds: string[], prompt?: string, projectId: string, title: string }) => {
      return apiRequest('/api/drafts/generate', {
        method: 'POST',
        body: JSON.stringify(data)
      });
    },
    onSuccess: () => {
      toast({
        title: "Chapter Created",
        description: "Your chapter has been generated successfully!",
        variant: "default"
      });
      queryClient.invalidateQueries({ queryKey: ['/api/chapters'] });
      handleClose();
    },
    onError: (error: any) => {
      toast({
        title: "Generation Failed", 
        description: error.message || "Failed to generate chapter",
        variant: "destructive"
      });
    }
  });

  const handleSubmit = async () => {
    if (!title.trim()) {
      toast({
        title: "Title Required",
        description: "Please enter a chapter title",
        variant: "destructive"
      });
      return;
    }

    if (selectedTranscripts.length === 0) {
      toast({
        title: "Select Content",
        description: "Please select at least one transcript to include",
        variant: "destructive"
      });
      return;
    }

    setIsGenerating(true);
    try {
      await generateChapter.mutateAsync({
        transcriptIds: selectedTranscripts,
        prompt: prompt.trim() || undefined,
        projectId,
        title: title.trim()
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleClose = () => {
    setTitle('');
    setPrompt('');
    setSelectedTranscripts([]);
    setIsGenerating(false);
    onOpenChange(false);
  };

  const toggleTranscript = (id: string) => {
    setSelectedTranscripts(prev => 
      prev.includes(id) 
        ? prev.filter(t => t !== id)
        : [...prev, id]
    );
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Create New Chapter</DialogTitle>
          <DialogDescription>
            Select transcripts to include and provide a title. The AI will weave them together into a cohesive chapter.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Title Input */}
          <div className="space-y-2">
            <Label htmlFor="chapter-title">Chapter Title *</Label>
            <Input
              id="chapter-title"
              placeholder="e.g., Early Settlement Days, The Great Flood of 1965"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              data-testid="input-chapter-title"
            />
          </div>

          {/* Optional Prompt */}
          <div className="space-y-2">
            <Label htmlFor="chapter-prompt">Writing Instructions (optional)</Label>
            <Textarea
              id="chapter-prompt"
              placeholder="Provide specific instructions for how you want this chapter written..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={3}
              data-testid="textarea-chapter-prompt"
            />
          </div>

          {/* Transcript Selection */}
          <div className="space-y-4">
            <div>
              <Label>Select Transcripts to Include *</Label>
              <p className="text-sm text-gray-500 mt-1">
                Choose the interviews and content that should be woven into this chapter
              </p>
            </div>

            {isLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin" />
                <span className="ml-2">Loading available content...</span>
              </div>
            ) : submissions.length === 0 ? (
              <Card>
                <CardContent className="text-center py-8">
                  <FileText className="h-12 w-12 text-gray-300 mx-auto mb-2" />
                  <p className="text-gray-500">No transcribed content available yet.</p>
                  <p className="text-sm text-gray-400">Upload and transcribe some audio files first.</p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-3 max-h-64 overflow-y-auto">
                {submissions.map((submission: any) => (
                  <Card 
                    key={submission.id} 
                    className={`cursor-pointer transition-colors ${
                      selectedTranscripts.includes(submission.id) 
                        ? 'ring-2 ring-indigo-500 bg-indigo-50' 
                        : 'hover:bg-gray-50'
                    }`}
                    onClick={() => toggleTranscript(submission.id)}
                  >
                    <CardContent className="p-4">
                      <div className="flex items-start space-x-3">
                        <Checkbox
                          checked={selectedTranscripts.includes(submission.id)}
                          onChange={() => toggleTranscript(submission.id)}
                          data-testid={`checkbox-transcript-${submission.id}`}
                        />
                        <div className="flex-1 min-w-0">
                          <h4 className="font-medium text-sm truncate">
                            {submission.title}
                          </h4>
                          <div className="flex items-center gap-4 mt-1 text-xs text-gray-500">
                            <span className="flex items-center gap-1">
                              <User className="h-3 w-3" />
                              {submission.contributor_name}
                            </span>
                            <span className="flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              {new Date(submission.created_at).toLocaleDateString()}
                            </span>
                          </div>
                          {submission.transcript && (
                            <p className="text-xs text-gray-600 mt-1 line-clamp-2">
                              {submission.transcript.substring(0, 120)}...
                            </p>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>

          {selectedTranscripts.length > 0 && (
            <div className="p-3 bg-indigo-50 rounded-lg">
              <p className="text-sm text-indigo-900">
                <strong>{selectedTranscripts.length}</strong> transcript{selectedTranscripts.length !== 1 ? 's' : ''} selected
              </p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={isGenerating}>
            Cancel
          </Button>
          <Button 
            onClick={handleSubmit} 
            disabled={isGenerating || selectedTranscripts.length === 0 || !title.trim()}
            data-testid="button-generate-chapter"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Generating Chapter...
              </>
            ) : (
              'Generate Chapter'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}