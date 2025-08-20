import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatusBadge, StatusProgress } from '@/components/StatusBadge';
import { useSubmissions } from '@/hooks/use-submissions';
import { formatDistanceToNow } from 'date-fns';

export default function StatusPage() {
  const { data, isLoading, error } = useSubmissions();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="flex items-center space-x-2">
          <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
          <span>Loading submissions...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-12">
        <div className="text-red-600 mb-4">
          <i className="fas fa-exclamation-triangle text-4xl"></i>
        </div>
        <h2 className="text-xl font-semibold text-gray-900 mb-2">Error Loading Submissions</h2>
        <p className="text-gray-600">Please try refreshing the page.</p>
      </div>
    );
  }

  const submissions = data?.submissions || [];

  const stats = {
    total_uploads: submissions.length,
    approved: submissions.filter(s => s.status === 'approved').length,
    pending: submissions.filter(s => s.status === 'pending_review').length,
    processing: submissions.filter(s => ['transcribing', 'drafting'].includes(s.status)).length
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center space-x-3 mb-6">
        <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center">
          <i className="fas fa-list text-white text-lg"></i>
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Your Submissions</h1>
          <p className="text-sm text-gray-600">Track the progress of your story submissions</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center">
            <i className="fas fa-list mr-3 text-primary"></i>
            Submission Status
          </CardTitle>
        </CardHeader>
        <CardContent>
          {submissions.length === 0 ? (
            <div className="text-center py-8">
              <div className="text-gray-400 mb-4">
                <i className="fas fa-inbox text-6xl"></i>
              </div>
              <h3 className="text-lg font-semibold text-gray-900 mb-2">No Submissions Yet</h3>
              <p className="text-gray-600 mb-4">Start by uploading your first story or recording.</p>
              <Button asChild>
                <a href="/upload">
                  <i className="fas fa-plus mr-2"></i>
                  Create First Submission
                </a>
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {submissions.map((submission) => (
                <div 
                  key={submission.id} 
                  className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow"
                  data-testid={`submission-${submission.id}`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-medium text-gray-900" data-testid={`text-submission-title-${submission.id}`}>
                      {submission.title}
                    </h3>
                    <StatusBadge status={submission.status} />
                  </div>

                  <StatusProgress status={submission.status} />

                  <div className="flex items-center justify-between text-sm text-gray-500">
                    <span data-testid={`text-upload-date-${submission.id}`}>
                      Uploaded {formatDistanceToNow(new Date(submission.created_at))} ago
                    </span>
                    
                    <div className="flex items-center space-x-2">
                      {submission.status === 'pending_review' && (
                        <Button 
                          variant="outline" 
                          size="sm"
                          asChild
                          data-testid={`button-view-chapter-${submission.id}`}
                        >
                          <a href={`/review?submission=${submission.id}`}>
                            View Chapter
                          </a>
                        </Button>
                      )}
                      
                      {['transcribing', 'drafting'].includes(submission.status) && (
                        <div className="flex items-center space-x-2">
                          <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                          <span className="text-blue-500 font-medium">Processing...</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Additional details */}
                  <div className="mt-3 pt-3 border-t border-gray-100">
                    <div className="flex items-center justify-between text-xs text-gray-500">
                      <span>Contributor: {submission.contributor_name}</span>
                      {submission.location && <span>Location: {submission.location}</span>}
                      {submission.time_period && <span>Period: {submission.time_period}</span>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Stats Summary */}
          {submissions.length > 0 && (
            <div className="mt-8 pt-6 border-t border-gray-200">
              <h3 className="text-lg font-semibold mb-4">Your Contributions</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="text-center">
                  <div className="text-2xl font-bold text-primary" data-testid="stat-total-uploads">
                    {stats.total_uploads}
                  </div>
                  <div className="text-sm text-gray-500">Stories Shared</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-green-500" data-testid="stat-approved">
                    {stats.approved}
                  </div>
                  <div className="text-sm text-gray-500">Approved</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-orange-500" data-testid="stat-pending">
                    {stats.pending}
                  </div>
                  <div className="text-sm text-gray-500">In Review</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-blue-500" data-testid="stat-processing">
                    {stats.processing}
                  </div>
                  <div className="text-sm text-gray-500">Processing</div>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
