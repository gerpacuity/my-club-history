import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { CreateChapterDialog } from './CreateChapterDialog';
import { useToast } from '@/hooks/use-toast';
import { apiRequest } from '@/lib/queryClient';
import { 
  Plus,
  BookOpen,
  Eye,
  Edit3,
  Clock,
  Save,
  X,
  Sparkles
} from 'lucide-react';
import type { Chapter } from '@shared/schema';

interface DraftsTabProps {
  projectId: string;
}

export function DraftsTab({ projectId }: DraftsTabProps) {
  const [editingChapter, setEditingChapter] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [previewChapter, setPreviewChapter] = useState<Chapter | null>(null);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [regeneratingChapter, setRegeneratingChapter] = useState<Chapter | null>(null);
  const [regenerationPrompt, setRegenerationPrompt] = useState('');

  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: chaptersData, isLoading } = useQuery({
    queryKey: ['/api/chapters', projectId],
    queryFn: async () => {
      const response = await fetch(`/api/chapters?project_id=${projectId}`);
      return response.json();
    },
  });

  const chapters = chaptersData?.chapters || [];

  // Update chapter mutation
  const updateChapter = useMutation({
    mutationFn: async ({ id, title, content }: { id: string; title: string; content: string }) => {
      return apiRequest('PUT', `/api/drafts/${id}`, { title, content });
    },
    onSuccess: () => {
      toast({
        title: "Chapter Updated",
        description: "Your changes have been saved successfully!",
        variant: "default"
      });
      queryClient.invalidateQueries({ queryKey: ['/api/chapters'] });
      setEditingChapter(null);
    },
    onError: (error: any) => {
      toast({
        title: "Update Failed", 
        description: error.message || "Failed to update chapter",
        variant: "destructive"
      });
    }
  });

  // Regenerate chapter with AI mutation
  const regenerateChapter = useMutation({
    mutationFn: async ({ chapterId, prompt }: { chapterId: string; prompt?: string }) => {
      const chapter = chapters.find(c => c.id === chapterId);
      if (!chapter || !chapter.source_interviews) {
        throw new Error('Chapter source interviews not found');
      }
      
      const transcriptIds = JSON.parse(chapter.source_interviews);
      return apiRequest('POST', '/api/drafts/generate', {
        transcriptIds,
        prompt: prompt || undefined,
        projectId,
        title: chapter.title
      });
    },
    onSuccess: (response: any) => {
      toast({
        title: "Chapter Regenerated",
        description: "AI has created a new version of your chapter!",
        variant: "default"
      });
      queryClient.invalidateQueries({ queryKey: ['/api/chapters'] });
      setRegeneratingChapter(null);
      setRegenerationPrompt('');
      // Delete the old chapter after successful regeneration
      if (regeneratingChapter) {
        deleteChapter.mutate(regeneratingChapter.id);
      }
    },
    onError: (error: any) => {
      toast({
        title: "Regeneration Failed", 
        description: error.message || "Failed to regenerate chapter",
        variant: "destructive"
      });
    }
  });

  // Delete chapter mutation (for cleanup after regeneration)
  const deleteChapter = useMutation({
    mutationFn: async (chapterId: string) => {
      return apiRequest('DELETE', `/api/drafts/${chapterId}`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/chapters'] });
    }
  });

  // Handle edit button click
  const handleEdit = (chapter: Chapter) => {
    setEditingChapter(chapter.id);
    setEditTitle(chapter.title);
    setEditContent(chapter.content || '');
  };

  // Handle save edit
  const handleSaveEdit = async () => {
    if (!editingChapter) return;
    
    await updateChapter.mutateAsync({
      id: editingChapter,
      title: editTitle,
      content: editContent
    });
  };

  // Handle cancel edit
  const handleCancelEdit = () => {
    setEditingChapter(null);
    setEditTitle('');
    setEditContent('');
  };

  if (isLoading) {
    return <div className="text-center py-8">Loading drafts...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Create New Chapter Button */}
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-semibold">Chapter Drafts</h2>
        <Button onClick={() => setShowCreateDialog(true)} data-testid="button-create-chapter">
          <Plus className="h-4 w-4 mr-2" />
          New Chapter
        </Button>
      </div>

      {/* Chapters List */}
      <div className="space-y-4">
        {chapters.map((chapter: Chapter) => (
          <Card key={chapter.id} className="border-l-4 border-l-green-500">
            {editingChapter === chapter.id ? (
              // Edit Mode
              <>
                <CardHeader>
                  <div className="space-y-3">
                    <Input
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="Chapter title..."
                      className="text-lg font-medium"
                      data-testid={`input-edit-title-${chapter.id}`}
                    />
                    <div className="flex gap-2 justify-end">
                      <Button 
                        variant="outline" 
                        size="sm" 
                        onClick={handleCancelEdit}
                        disabled={updateChapter.isPending}
                        data-testid={`button-cancel-edit-${chapter.id}`}
                      >
                        <X className="h-4 w-4 mr-1" />
                        Cancel
                      </Button>
                      <Button 
                        size="sm" 
                        onClick={handleSaveEdit}
                        disabled={updateChapter.isPending}
                        data-testid={`button-save-edit-${chapter.id}`}
                      >
                        <Save className="h-4 w-4 mr-1" />
                        {updateChapter.isPending ? 'Saving...' : 'Save'}
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <Textarea
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    placeholder="Chapter content..."
                    rows={15}
                    className="min-h-[300px]"
                    data-testid={`textarea-edit-content-${chapter.id}`}
                  />
                </CardContent>
              </>
            ) : (
              // View Mode
              <>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center">
                      <BookOpen className="h-5 w-5 mr-2" />
                      {chapter.title}
                    </CardTitle>
                    <div className="flex gap-2">
                      <Button 
                        variant="outline" 
                        size="sm" 
                        onClick={() => handleEdit(chapter)}
                        data-testid={`button-edit-chapter-${chapter.id}`}
                      >
                        <Edit3 className="h-4 w-4 mr-1" />
                        Edit
                      </Button>
                      <Button 
                        variant="outline" 
                        size="sm" 
                        onClick={() => setPreviewChapter(chapter)}
                        data-testid={`button-preview-chapter-${chapter.id}`}
                      >
                        <Eye className="h-4 w-4 mr-1" />
                        Preview
                      </Button>
                      <Button 
                        variant="outline" 
                        size="sm" 
                        onClick={() => setRegeneratingChapter(chapter)}
                        data-testid={`button-regenerate-chapter-${chapter.id}`}
                      >
                        <Sparkles className="h-4 w-4 mr-1" />
                        Regenerate
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="text-gray-600 mb-3 whitespace-pre-wrap">{chapter.content?.substring(0, 300)}...</p>
                  <div className="flex items-center gap-4 text-sm text-gray-500">
                    <span className="flex items-center gap-1">
                      <Clock className="h-4 w-4" />
                      Last edited {chapter.updated_at ? new Date(chapter.updated_at).toLocaleDateString() : 'Unknown'}
                    </span>
                    <Badge variant="outline">
                      {chapter.status}
                    </Badge>
                  </div>
                </CardContent>
              </>
            )}
          </Card>
        ))}
      </div>

      {chapters.length === 0 && (
        <div className="text-center py-12">
          <BookOpen className="h-16 w-16 text-gray-300 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-600 mb-2">No drafts yet</h3>
          <p className="text-gray-500 mb-4">Create your first chapter to start writing your community history</p>
          <Button onClick={() => setShowCreateDialog(true)} data-testid="button-create-first-chapter">
            <Plus className="h-4 w-4 mr-2" />
            Create First Chapter
          </Button>
        </div>
      )}

      {/* Create Chapter Dialog */}
      <CreateChapterDialog
        open={showCreateDialog}
        onOpenChange={setShowCreateDialog}
        projectId={projectId}
      />

      {/* Preview Chapter Dialog */}
      <Dialog open={!!previewChapter} onOpenChange={() => setPreviewChapter(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center">
              <BookOpen className="h-5 w-5 mr-2" />
              {previewChapter?.title}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex items-center gap-4 text-sm text-gray-500 border-b pb-4">
              <span className="flex items-center gap-1">
                <Clock className="h-4 w-4" />
                Last edited {previewChapter?.updated_at ? new Date(previewChapter.updated_at).toLocaleDateString() : 'Unknown'}
              </span>
              <Badge variant="outline">
                {previewChapter?.status}
              </Badge>
            </div>
            <div className="prose prose-gray max-w-none">
              <div className="whitespace-pre-wrap text-gray-700 leading-relaxed">
                {previewChapter?.content}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreviewChapter(null)}>
              Close
            </Button>
            {previewChapter && (
              <Button onClick={() => handleEdit(previewChapter)}>
                <Edit3 className="h-4 w-4 mr-1" />
                Edit Chapter
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Regenerate Chapter Dialog */}
      <Dialog open={!!regeneratingChapter} onOpenChange={() => setRegeneratingChapter(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center">
              <Sparkles className="h-5 w-5 mr-2" />
              Regenerate Chapter with AI
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="p-4 bg-blue-50 rounded-lg">
              <h4 className="font-medium text-blue-900 mb-2">Current Chapter: "{regeneratingChapter?.title}"</h4>
              <p className="text-sm text-blue-700">
                The AI will create a completely new version using the same source interviews but with your new instructions.
              </p>
            </div>
            
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700">
                New Writing Instructions (Optional)
              </label>
              <Textarea
                value={regenerationPrompt}
                onChange={(e) => setRegenerationPrompt(e.target.value)}
                placeholder="e.g., Make it more formal, focus on the emotions, include more dialogue, write in chronological order..."
                rows={4}
                className="w-full"
                data-testid="textarea-regeneration-prompt"
              />
              <p className="text-xs text-gray-500">
                Leave blank to regenerate with the same approach, or provide new instructions for a different writing style.
              </p>
            </div>

            <div className="p-3 bg-amber-50 rounded-lg border border-amber-200">
              <p className="text-sm text-amber-800">
                <strong>Note:</strong> This will create a new chapter and replace the current one. The original will be deleted.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button 
              variant="outline" 
              onClick={() => {
                setRegeneratingChapter(null);
                setRegenerationPrompt('');
              }}
              disabled={regenerateChapter.isPending}
            >
              Cancel
            </Button>
            <Button 
              onClick={() => {
                if (regeneratingChapter) {
                  regenerateChapter.mutate({
                    chapterId: regeneratingChapter.id,
                    prompt: regenerationPrompt.trim() || undefined
                  });
                }
              }}
              disabled={regenerateChapter.isPending}
              data-testid="button-confirm-regenerate"
            >
              {regenerateChapter.isPending ? (
                <>
                  <Sparkles className="h-4 w-4 mr-1 animate-spin" />
                  Regenerating...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4 mr-1" />
                  Regenerate Chapter
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}