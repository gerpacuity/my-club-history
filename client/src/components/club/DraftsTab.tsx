import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CreateChapterDialog } from './CreateChapterDialog';
import { 
  Plus,
  BookOpen,
  Eye,
  Edit3,
  Clock
} from 'lucide-react';
import type { Chapter } from '@shared/schema';

interface DraftsTabProps {
  projectId: string;
}

export function DraftsTab({ projectId }: DraftsTabProps) {
  const [editingChapter, setEditingChapter] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [showCreateDialog, setShowCreateDialog] = useState(false);

  const { data: chaptersData, isLoading } = useQuery({
    queryKey: ['/api/chapters', projectId],
    queryFn: async () => {
      const response = await fetch(`/api/chapters?project_id=${projectId}`);
      return response.json();
    },
  });

  const chapters = chaptersData?.chapters || [];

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
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center">
                  <BookOpen className="h-5 w-5 mr-2" />
                  {chapter.title}
                </CardTitle>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" data-testid={`button-edit-chapter-${chapter.id}`}>
                    <Edit3 className="h-4 w-4 mr-1" />
                    Edit
                  </Button>
                  <Button variant="outline" size="sm" data-testid={`button-preview-chapter-${chapter.id}`}>
                    <Eye className="h-4 w-4 mr-1" />
                    Preview
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-gray-600 mb-3">{chapter.content?.substring(0, 200)}...</p>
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
    </div>
  );
}