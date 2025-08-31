import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { 
  Eye,
  Plus,
  FolderOpen,
  Calendar,
  User
} from 'lucide-react';
import type { Submission } from '@shared/schema';

interface CollectionsTabProps {
  projectId: string;
}

export function CollectionsTab({ projectId }: CollectionsTabProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterType, setFilterType] = useState<string>('all');

  const { data: submissionsData, isLoading } = useQuery({
    queryKey: ['/api/submissions', projectId],
    queryFn: async () => {
      const response = await fetch(`/api/submissions?project_id=${projectId}`);
      return response.json();
    },
  });

  const submissions = submissionsData?.submissions || [];

  const filteredSubmissions = submissions.filter((submission: Submission) => {
    const matchesSearch = submission.title?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         submission.contributor_name?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = filterStatus === 'all' || submission.status === filterStatus;
    const matchesType = filterType === 'all' || submission.file_type === filterType || submission.source_type === filterType;
    return matchesSearch && matchesStatus && matchesType;
  });

  if (isLoading) {
    return <div className="text-center py-8">Loading collections...</div>;
  }

  return (
    <div className="space-y-6">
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

      {/* Submissions Grid */}
      <div className="grid gap-4">
        {filteredSubmissions.map((submission: Submission) => (
          <Card key={submission.id} className="border-l-4 border-l-blue-500">
            <CardContent className="p-6">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h3 className="font-semibold text-lg" data-testid={`text-submission-title-${submission.id}`}>
                      {submission.title || 'Untitled Submission'}
                    </h3>
                    <Badge variant={submission.status === 'transcribed' ? 'default' : 'secondary'}>
                      {submission.status}
                    </Badge>
                    <Badge variant="outline">
                      {submission.file_type || submission.source_type}
                    </Badge>
                  </div>
                  
                  <div className="flex items-center gap-4 text-sm text-gray-600 mb-3">
                    <span className="flex items-center gap-1">
                      <User className="h-4 w-4" />
                      {submission.contributor_name || 'Anonymous'}
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar className="h-4 w-4" />
                      {submission.created_at ? new Date(submission.created_at).toLocaleDateString() : 'Unknown'}
                    </span>
                  </div>

                  {submission.notes && (
                    <p className="text-gray-700 mb-3">{submission.notes}</p>
                  )}
                </div>

                <div className="flex gap-2">
                  <Button variant="outline" size="sm" data-testid={`button-view-${submission.id}`}>
                    <Eye className="h-4 w-4 mr-1" />
                    View
                  </Button>
                  {submission.status === 'transcribed' && (
                    <Button variant="outline" size="sm" data-testid={`button-use-in-draft-${submission.id}`}>
                      <Plus className="h-4 w-4 mr-1" />
                      Use in Draft
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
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
    </div>
  );
}