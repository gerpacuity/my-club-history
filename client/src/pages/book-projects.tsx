import { useState } from 'react';
import { Link } from 'wouter';
import { useBookProjects, useCreateBookProject, useDeleteBookProject, type BookProjectWithStats } from '@/hooks/use-book-projects';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Plus, BookOpen, Users, FileText, Trash2, Settings, Upload, FileAudio } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { insertBookProjectSchema } from '@shared/schema';
import type { NewBookProject } from '@shared/schema';
import { useToast } from '@/hooks/use-toast';

export default function BookProjectsPage() {
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const { data: projectsData, isLoading } = useBookProjects();
  const createProject = useCreateBookProject();
  const deleteProject = useDeleteBookProject();
  const { toast } = useToast();

  const form = useForm<NewBookProject>({
    resolver: zodResolver(insertBookProjectSchema),
    defaultValues: {
      title: '',
      description: '',
      status: 'active',
    },
  });

  const onSubmit = async (data: NewBookProject) => {
    try {
      await createProject.mutateAsync(data);
      form.reset();
      setShowCreateDialog(false);
      toast({
        title: 'Success',
        description: 'Book project created successfully',
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to create book project',
        variant: 'destructive',
      });
    }
  };

  const handleDelete = async (id: string, title: string) => {
    if (!confirm(`Are you sure you want to delete "${title}"? This action cannot be undone.`)) {
      return;
    }

    try {
      await deleteProject.mutateAsync(id);
      toast({
        title: 'Success',
        description: 'Book project deleted successfully',
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to delete book project',
        variant: 'destructive',
      });
    }
  };

  const projects = projectsData?.projects || [] as BookProjectWithStats[];

  if (isLoading) {
    return (
      <div className="max-w-6xl mx-auto p-6">
        <div className="flex justify-center items-center h-64">
          <div className="text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
            <p className="text-muted-foreground">Loading book projects...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto p-6">
      {/* Hero Section - Hero Books Concept */}
      <div className="bg-gradient-to-br from-indigo-50 via-white to-blue-50 rounded-2xl p-8 mb-8 border border-indigo-100">
        <div className="flex flex-col lg:flex-row items-center gap-8">
          <div className="flex-1">
            <div className="inline-flex items-center px-3 py-1 rounded-full bg-indigo-100 text-indigo-800 text-sm font-medium mb-4">
              <BookOpen className="h-4 w-4 mr-2" />
              Community History Platform
            </div>
            <h1 className="text-4xl font-bold text-gray-900 mb-4">
              Transform Stories into <span className="text-indigo-600">Hero Books</span>
            </h1>
            <p className="text-lg text-gray-600 mb-6 leading-relaxed">
              Hero Books turns your community's audio stories, photos, and documents into professionally curated historical narratives. 
              Our AI-powered platform transcribes interviews, analyzes historical content, and helps organize memories into 
              lasting book collections that preserve your community's legacy.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
              <div className="flex items-center">
                <div className="w-8 h-8 bg-indigo-100 rounded-lg flex items-center justify-center mr-3">
                  <FileAudio className="h-4 w-4 text-indigo-600" />
                </div>
                <span className="text-sm text-gray-700">AI Transcription</span>
              </div>
              <div className="flex items-center">
                <div className="w-8 h-8 bg-emerald-100 rounded-lg flex items-center justify-center mr-3">
                  <Users className="h-4 w-4 text-emerald-600" />
                </div>
                <span className="text-sm text-gray-700">Community Driven</span>
              </div>
              <div className="flex items-center">
                <div className="w-8 h-8 bg-amber-100 rounded-lg flex items-center justify-center mr-3">
                  <BookOpen className="h-4 w-4 text-amber-600" />
                </div>
                <span className="text-sm text-gray-700">Professional Books</span>
              </div>
            </div>
          </div>
          <div className="flex-shrink-0">
            <div className="w-64 h-48 bg-gradient-to-br from-indigo-400 to-blue-500 rounded-xl flex items-center justify-center shadow-lg">
              <BookOpen className="h-16 w-16 text-white opacity-80" />
            </div>
          </div>
        </div>
      </div>

      {/* Header */}
      <div className="flex justify-between items-center mb-8">
        <div>
          <h2 className="text-2xl font-bold text-foreground mb-2">Your Book Projects</h2>
          <p className="text-muted-foreground">
            Each project organizes stories around a specific theme, location, or time period
          </p>
        </div>
        
        <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
          <DialogTrigger asChild>
            <Button className="bg-primary hover:bg-primary/90" data-testid="button-create-project">
              <Plus className="h-4 w-4 mr-2" />
              New Project
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Create New Book Project</DialogTitle>
            </DialogHeader>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div>
                <Label htmlFor="title">Project Title</Label>
                <Input
                  id="title"
                  {...form.register('title')}
                  placeholder="e.g., Downtown Stories, Family Histories"
                  data-testid="input-project-title"
                />
                {form.formState.errors.title && (
                  <p className="text-sm text-destructive mt-1">
                    {form.formState.errors.title.message}
                  </p>
                )}
              </div>
              
              <div>
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  {...form.register('description')}
                  placeholder="Describe what stories this book will collect..."
                  rows={3}
                  data-testid="input-project-description"
                />
              </div>
              
              <div className="flex justify-end gap-3 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowCreateDialog(false)}
                  data-testid="button-cancel"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={createProject.isPending}
                  data-testid="button-create"
                >
                  {createProject.isPending ? 'Creating...' : 'Create Project'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Projects Grid */}
      {projects.length === 0 ? (
        <Card className="p-12 text-center border-dashed">
          <div className="flex flex-col items-center">
            <div className="w-20 h-20 bg-gradient-to-br from-indigo-100 to-blue-100 rounded-2xl flex items-center justify-center mb-6">
              <BookOpen className="h-10 w-10 text-indigo-600" />
            </div>
            <h3 className="text-2xl font-semibold mb-3 text-gray-900">Start Your First Hero Book</h3>
            <p className="text-gray-600 mb-8 max-w-lg leading-relaxed">
              Begin by creating a book project - a collection focused on specific stories, themes, or time periods. 
              Examples: "Downtown Heritage", "Family Stories", "Local Business Histories", or "WWII Veterans".
            </p>
            <div className="flex flex-col sm:flex-row gap-4">
              <Button onClick={() => setShowCreateDialog(true)} className="bg-indigo-600 hover:bg-indigo-700" data-testid="button-create-first-project">
                <Plus className="h-4 w-4 mr-2" />
                Create Your First Project
              </Button>
              <Button variant="outline" asChild>
                <a href="/upload">
                  <Upload className="h-4 w-4 mr-2" />
                  Quick Upload
                </a>
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {projects.map((project) => (
            <Card key={project.id} className="group hover:shadow-lg transition-shadow">
              <CardHeader className="pb-3">
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    <CardTitle className="text-lg mb-1" data-testid={`text-project-title-${project.id}`}>
                      {project.title}
                    </CardTitle>
                    <Badge
                      variant={project.status === 'active' ? 'default' : 'secondary'}
                      className="text-xs"
                      data-testid={`badge-status-${project.id}`}
                    >
                      {project.status}
                    </Badge>
                  </div>
                  
                  <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0"
                      data-testid={`button-settings-${project.id}`}
                    >
                      <Settings className="h-3 w-3" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                      onClick={() => handleDelete(project.id, project.title)}
                      data-testid={`button-delete-${project.id}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
                
                {project.description && (
                  <p className="text-sm text-muted-foreground mt-2 line-clamp-2" data-testid={`text-description-${project.id}`}>
                    {project.description}
                  </p>
                )}
              </CardHeader>
              
              <CardContent className="pt-0">
                <div className="space-y-3">
                  {/* Real project statistics */}
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center">
                      <FileText className="h-4 w-4 mr-2 text-muted-foreground" />
                      <span className="text-muted-foreground">Stories</span>
                    </div>
                    <span className="font-medium" data-testid={`text-stories-count-${project.id}`}>
                      {project.stats?.totalStories || 0}
                    </span>
                  </div>
                  
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center">
                      <Users className="h-4 w-4 mr-2 text-muted-foreground" />
                      <span className="text-muted-foreground">Contributors</span>
                    </div>
                    <span className="font-medium" data-testid={`text-contributors-count-${project.id}`}>
                      {project.stats?.contributors || 0}
                    </span>
                  </div>
                  
                  <div className="pt-3 space-y-2">
                    <Link href={`/upload?project=${project.id}`}>
                      <Button className="w-full bg-indigo-600 hover:bg-indigo-700" data-testid={`link-upload-${project.id}`}>
                        <Upload className="h-4 w-4 mr-2" />
                        Upload Content
                      </Button>
                    </Link>
                    <Link href={`/status?project=${project.id}`}>
                      <Button variant="outline" className="w-full" data-testid={`link-view-stories-${project.id}`}>
                        <FileText className="h-4 w-4 mr-2" />
                        View Stories
                      </Button>
                    </Link>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}