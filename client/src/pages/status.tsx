import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { StatusBadge, StatusProgress } from '@/components/StatusBadge';
import { useSubmissions } from '@/hooks/use-submissions';
import { useModerateSubmission } from '@/hooks/use-moderation';
import { AdminGuard } from '@/components/AdminGuard';
import { formatDistanceToNow } from 'date-fns';
import { useLocation } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { 
  AlertTriangle, List, Inbox, Plus, ChevronDown, ChevronUp, 
  Clock, CheckCircle, FileAudio, Search, Filter, 
  TrendingUp, Calendar, User, MapPin, Download, Copy, Eye,
  CheckCircle2, XCircle, Flag, MessageSquare
} from 'lucide-react';
import type { Submission } from '@shared/schema';
import { useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { ModerationActions } from '@/components/ModerationActions';
import { AttributionDisplay } from '@/components/AttributionDisplay';

function StatusPageContent() {
  const [location] = useLocation();
  const urlParams = new URLSearchParams(location.split('?')[1] || '');
  const projectFilter = urlParams.get('project');
  
  // Fetch project details if filtering by project
  const { data: projectData } = useQuery({
    queryKey: ['/api/book-projects', projectFilter],
    enabled: !!projectFilter
  });
  
  const { data, isLoading, error } = useSubmissions();
  const [expandedTranscripts, setExpandedTranscripts] = useState<Set<string>>(new Set());
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mx-auto mb-4"></div>
          <h3 className="text-lg font-semibold text-gray-900 mb-2">Loading Your Stories</h3>
          <p className="text-gray-600">Gathering your submissions...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50 flex items-center justify-center">
        <div className="text-center max-w-md">
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-8 h-8 text-red-600" />
          </div>
          <h3 className="text-xl font-semibold text-gray-900 mb-2">Unable to Load Submissions</h3>
          <p className="text-gray-600 mb-4">We're having trouble connecting to our servers. Please try refreshing the page.</p>
          <Button onClick={() => window.location.reload()} className="bg-indigo-600 hover:bg-indigo-700">
            Refresh Page
          </Button>
        </div>
      </div>
    );
  }

  const submissions = data?.submissions || [];
  
  // Calculate stats from project-filtered submissions (not search/status filtered)
  const projectSubmissions = !projectFilter ? submissions : submissions.filter((s: Submission) => s.book_project_id === projectFilter);
  
  const stats = {
    total_uploads: projectSubmissions.length,
    transcribed: projectSubmissions.filter((s: Submission) => s.status === 'transcribed').length,
    processing: projectSubmissions.filter((s: Submission) => s.status === 'transcribing').length,
    uploaded: projectSubmissions.filter((s: Submission) => s.status === 'uploaded').length
  };

  // Filter submissions by project, search, and status
  const filteredSubmissions = submissions.filter((submission: Submission) => {
    const matchesFilter = filterStatus === 'all' || submission.status === filterStatus;
    const matchesSearch = searchQuery === '' || 
      submission.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      submission.contributor_name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesProject = !projectFilter || submission.book_project_id === projectFilter;
    return matchesFilter && matchesSearch && matchesProject;
  });

  const toggleTranscript = (submissionId: string) => {
    setExpandedTranscripts(prev => {
      const newSet = new Set(prev);
      if (newSet.has(submissionId)) {
        newSet.delete(submissionId);
      } else {
        newSet.add(submissionId);
      }
      return newSet;
    });
  };

  const exportTranscript = (submission: Submission, format: 'txt' | 'json' | 'pdf') => {
    if (!submission.transcript) return;

    const filename = `transcript-${submission.title.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase()}`;
    const timestamp = new Date().toISOString().split('T')[0];

    if (format === 'txt') {
      const content = `Transcript: ${submission.title}
Contributor: ${submission.contributor_name}
${submission.location ? `Location: ${submission.location}` : ''}
${submission.time_period ? `Time Period: ${submission.time_period}` : ''}
Date Transcribed: ${timestamp}

---

${submission.transcript}`;
      
      const blob = new Blob([content], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${filename}.txt`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } else if (format === 'json') {
      const content = JSON.stringify({
        title: submission.title,
        contributor: submission.contributor_name,
        location: submission.location,
        timePeriod: submission.time_period,
        transcript: submission.transcript,
        transcribedDate: timestamp,
        submissionId: submission.id
      }, null, 2);
      
      const blob = new Blob([content], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${filename}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }
  };

  const copyTranscript = async (transcript: string) => {
    try {
      await navigator.clipboard.writeText(transcript);
      // You could add a toast notification here
    } catch (err) {
      console.error('Failed to copy transcript:', err);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'transcribed': return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'transcribing': return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'uploaded': return 'bg-amber-100 text-amber-800 border-amber-200';
      default: return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'transcribed': return <CheckCircle className="h-4 w-4" />;
      case 'transcribing': return <Clock className="h-4 w-4 animate-pulse" />;
      case 'uploaded': return <FileAudio className="h-4 w-4" />;
      default: return <Clock className="h-4 w-4" />;
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50">
      {/* Hero Section */}
      <div className="bg-white border-b border-gray-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between">
            <div>
              <div className="inline-flex items-center px-3 py-1 rounded-full bg-indigo-100 text-indigo-800 text-sm font-medium mb-3">
                <TrendingUp className="h-4 w-4 mr-1" />
                Your Progress
              </div>
              <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-2">
                {projectFilter && projectData?.project ? (
                  <>Story Submissions - {(projectData as any).project.title}</>
                ) : (
                  'Story Submissions'
                )}
              </h1>
              <p className="text-lg text-gray-600">
                {projectFilter && projectData?.project ? (
                  <>Viewing submissions for the "{(projectData as any).project.title}" project</>
                ) : (
                  'Track your community history contributions and view transcribed interviews'
                )}
              </p>
            </div>
            <div className="mt-4 md:mt-0 flex gap-3">
              {projectFilter && (
                <Button variant="outline" asChild>
                  <a href="/status">
                    <List className="mr-2 h-4 w-4" />
                    View All Stories
                  </a>
                </Button>
              )}
              <Button asChild className="bg-indigo-600 hover:bg-indigo-700">
                <a href={projectFilter ? `/upload?project=${projectFilter}` : "/upload"}>
                  <Plus className="mr-2 h-4 w-4" />
                  {projectFilter ? 'Add to Project' : 'Add New Story'}
                </a>
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Statistics Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <Card className="bg-gradient-to-br from-indigo-500 to-indigo-600 text-white border-0">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-indigo-100 text-sm font-medium">Total Stories</p>
                  <p className="text-2xl font-bold">{stats.total_uploads}</p>
                </div>
                <List className="h-8 w-8 text-indigo-200" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-emerald-500 to-emerald-600 text-white border-0">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-emerald-100 text-sm font-medium">Completed</p>
                  <p className="text-2xl font-bold">{stats.transcribed}</p>
                </div>
                <CheckCircle className="h-8 w-8 text-emerald-200" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-blue-500 to-blue-600 text-white border-0">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-blue-100 text-sm font-medium">Processing</p>
                  <p className="text-2xl font-bold">{stats.processing}</p>
                </div>
                <Clock className="h-8 w-8 text-blue-200" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-amber-500 to-amber-600 text-white border-0">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-amber-100 text-sm font-medium">Pending</p>
                  <p className="text-2xl font-bold">{stats.uploaded}</p>
                </div>
                <FileAudio className="h-8 w-8 text-amber-200" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Search and Filter */}
        <Card className="mb-6">
          <CardContent className="p-4">
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="flex-1 relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Search stories by title or contributor..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                />
              </div>
              <div className="flex items-center space-x-2">
                <Filter className="h-4 w-4 text-gray-500" />
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                >
                  <option value="all">All Status</option>
                  <option value="uploaded">Pending</option>
                  <option value="transcribing">Processing</option>
                  <option value="transcribed">Completed</option>
                </select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Submissions List */}
        {filteredSubmissions.length === 0 ? (
          <Card>
            <CardContent className="text-center py-12">
              <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <Inbox className="w-8 h-8 text-gray-400" />
              </div>
              <h3 className="text-lg font-semibold text-gray-900 mb-2">
                {searchQuery || filterStatus !== 'all' ? 'No Matching Stories' : 'No Stories Yet'}
              </h3>
              <p className="text-gray-600 mb-4">
                {searchQuery || filterStatus !== 'all' ? 
                  'Try adjusting your search or filter criteria.' : 
                  'Start by uploading your first story or recording.'
                }
              </p>
              <Button asChild className="bg-indigo-600 hover:bg-indigo-700">
                <a href="/upload">
                  <Plus className="mr-2 h-4 w-4" />
                  Upload First Story
                </a>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {filteredSubmissions.map((submission: Submission) => (
              <Card key={submission.id} className="hover:shadow-md transition-shadow">
                <CardContent className="p-6">
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between mb-2">
                        <div className="flex-1 min-w-0">
                          <h3 className="text-lg font-semibold text-gray-900 truncate">
                            {submission.title}
                          </h3>
                          <div className="flex flex-wrap items-center gap-4 mt-2 text-sm text-gray-600">
                            <div className="flex items-center">
                              <User className="h-4 w-4 mr-1" />
                              {submission.contributor_name}
                            </div>
                            {submission.location && (
                              <div className="flex items-center">
                                <MapPin className="h-4 w-4 mr-1" />
                                {submission.location}
                              </div>
                            )}
                            <div className="flex items-center">
                              <Calendar className="h-4 w-4 mr-1" />
                              {submission.created_at ? formatDistanceToNow(new Date(submission.created_at), { addSuffix: true }) : 'Unknown'}
                            </div>
                          </div>
                        </div>
                        <Badge className={`ml-4 border ${getStatusColor(submission.status)}`}>
                          <div className="flex items-center space-x-1">
                            {getStatusIcon(submission.status)}
                            <span className="capitalize font-medium">
                              {submission.status === 'transcribing' ? 'Processing' : submission.status}
                            </span>
                          </div>
                        </Badge>
                      </div>
                      
                      {submission.notes && (
                        <p className="text-gray-600 text-sm mt-2 line-clamp-2">{submission.notes}</p>
                      )}
                    </div>

                    <div className="flex flex-col gap-3">
                      {/* Moderation Section */}
                      <div className="flex items-center justify-between py-2 border-t border-gray-100">
                        <div className="text-sm text-gray-600">
                          Moderation Status:
                        </div>
                        <ModerationActions submission={submission} />
                      </div>
                      
                      <div className="flex items-center space-x-3">
                        {submission.status === 'transcribing' && (
                          <StatusBadge status={submission.status} />
                        )}
                        
                        {submission.status === 'transcribed' && submission.transcript && (
                          <div className="flex items-center space-x-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => toggleTranscript(submission.id)}
                            data-testid={`button-view-transcript-${submission.id}`}
                          >
                            <Eye className="mr-2 h-4 w-4" />
                            {expandedTranscripts.has(submission.id) ? 'Hide' : 'View'}
                          </Button>
                          <div className="flex items-center border rounded-md">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => copyTranscript(submission.transcript!)}
                              className="rounded-r-none border-r"
                              data-testid={`button-copy-transcript-${submission.id}`}
                            >
                              <Copy className="h-4 w-4" />
                            </Button>
                            <select
                              onChange={(e) => {
                                if (e.target.value) {
                                  exportTranscript(submission, e.target.value as 'txt' | 'json');
                                  e.target.value = '';
                                }
                              }}
                              className="rounded-l-none border-0 bg-transparent px-2 py-1.5 text-sm focus:outline-none focus:ring-0"
                              data-testid={`select-export-${submission.id}`}
                            >
                              <option value="">Export</option>
                              <option value="txt">Text (.txt)</option>
                              <option value="json">JSON (.json)</option>
                            </select>
                          </div>
                        </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Attribution Analysis */}
                  <AttributionDisplay submission={submission} />

                  {/* Expanded Transcript */}
                  {expandedTranscripts.has(submission.id) && submission.transcript && (
                    <div className="mt-6 pt-6 border-t border-gray-200">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
                        <div>
                          <h4 className="text-lg font-semibold text-gray-900 mb-1">Full Transcript</h4>
                          <p className="text-sm text-gray-600">
                            Transcribed {submission.created_at ? formatDistanceToNow(new Date(submission.created_at), { addSuffix: true }) : 'Unknown'}
                          </p>
                        </div>
                        <div className="flex items-center space-x-3">
                          <Badge variant="secondary" className="bg-emerald-100 text-emerald-800 border-emerald-200">
                            <CheckCircle className="h-3 w-3 mr-1" />
                            Complete
                          </Badge>
                          <div className="flex items-center space-x-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => copyTranscript(submission.transcript!)}
                              data-testid={`button-copy-full-transcript-${submission.id}`}
                            >
                              <Copy className="mr-2 h-4 w-4" />
                              Copy All
                            </Button>
                            <div className="flex items-center border rounded-md">
                              <Download className="h-4 w-4 ml-2 text-gray-400" />
                              <select
                                onChange={(e) => {
                                  if (e.target.value) {
                                    exportTranscript(submission, e.target.value as 'txt' | 'json');
                                    e.target.value = '';
                                  }
                                }}
                                className="border-0 bg-transparent px-2 py-1.5 text-sm focus:outline-none focus:ring-0"
                                data-testid={`select-export-full-${submission.id}`}
                              >
                                <option value="">Download</option>
                                <option value="txt">Plain Text</option>
                                <option value="json">JSON Format</option>
                              </select>
                            </div>
                          </div>
                        </div>
                      </div>
                      
                      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
                        <div className="bg-gray-50 px-4 py-2 border-b border-gray-200">
                          <div className="flex items-center justify-between text-sm">
                            <div className="text-gray-600">
                              {submission.transcript.split(/\s+/).length} words • {Math.ceil(submission.transcript.length / 1000)} min read
                            </div>
                            <div className="text-gray-500">
                              {submission.contributor_name} • {submission.location || 'Unknown location'}
                            </div>
                          </div>
                        </div>
                        
                        <div className="p-6 max-h-96 overflow-y-auto">
                          <div className="prose prose-sm max-w-none">
                            {submission.transcript.split('\n\n').map((paragraph, index) => (
                              <p key={index} className="mb-4 text-gray-700 leading-relaxed last:mb-0">
                                {paragraph.trim()}
                              </p>
                            ))}
                          </div>
                        </div>
                      </div>
                      
                      <div className="flex justify-between items-center mt-4">
                        <div className="text-xs text-gray-500">
                          Transcript ID: {submission.id.slice(0, 8)}...
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => toggleTranscript(submission.id)}
                          className="text-gray-500 hover:text-gray-700"
                        >
                          <ChevronUp className="mr-2 h-4 w-4" />
                          Collapse Transcript
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function StatusPage() {
  return (
    <AdminGuard>
      <StatusPageContent />
    </AdminGuard>
  );
}