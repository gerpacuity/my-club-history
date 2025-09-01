import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { 
  Shield, 
  Users, 
  BookOpen, 
  Upload, 
  Calendar,
  ExternalLink,
  Plus,
  Search,
  Filter,
  BarChart3,
  Copy,
  RefreshCw,
  Lock,
  Edit,
  Trash2
} from 'lucide-react';
import type { BookProject } from '@shared/schema';
import { useToast } from '@/hooks/use-toast';

// Hero Books Admin Authentication Component  
function HeroAdminAuth({ onAuthenticated }: { onAuthenticated: () => void }) {
  const [password, setPassword] = useState('');
  const [showError, setShowError] = useState(false);
  const { toast } = useToast();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    // Hero Books master admin password
    if (password === 'hero-admin-2024') {
      onAuthenticated();
      setShowError(false);
      toast({
        title: "Access Granted",
        description: "Welcome to Hero Books Admin Dashboard",
      });
    } else {
      setShowError(true);
      toast({
        title: "Access Denied", 
        description: "Incorrect Hero Books admin password",
        variant: "destructive"
      });
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-white flex items-center justify-center">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <Shield className="h-12 w-12 text-slate-600 mx-auto mb-4" />
          <CardTitle className="text-2xl text-gray-900">Hero Books Admin</CardTitle>
          <p className="text-gray-600">Enter your admin password to access the platform management dashboard.</p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Input
                type="password"
                placeholder="Admin Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={showError ? 'border-red-500' : ''}
                data-testid="input-hero-admin-password"
              />
              {showError && (
                <p className="text-red-500 text-sm mt-1">Invalid password</p>
              )}
            </div>
            <Button 
              type="submit" 
              className="w-full"
              data-testid="button-hero-admin-login"
            >
              <Lock className="h-4 w-4 mr-2" />
              Access Dashboard
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export default function HeroAdmin() {
  const [searchTerm, setSearchTerm] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isCreatingClub, setIsCreatingClub] = useState(false);
  const [editingClub, setEditingClub] = useState<BookProject | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [clubToDelete, setClubToDelete] = useState<BookProject | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [newClubData, setNewClubData] = useState({
    title: '',
    description: '',
    share_id: '',
    admin_password: ''
  });
  const [editClubData, setEditClubData] = useState({
    title: '',
    description: '',
    share_id: '',
    admin_password: ''
  });
  const { toast } = useToast();

  // Check session storage for existing auth
  useEffect(() => {
    const heroAdminAuth = sessionStorage.getItem('hero_admin_auth');
    if (heroAdminAuth === 'true') {
      setIsAuthenticated(true);
    }
  }, []);

  const handleAuthenticated = () => {
    setIsAuthenticated(true);
    sessionStorage.setItem('hero_admin_auth', 'true');
  };

  const { data: projectsData, isLoading } = useQuery({
    queryKey: ['/api/book-projects'],
    queryFn: async () => {
      const response = await fetch('/api/book-projects');
      return response.json();
    },
  });

  const projects = projectsData?.projects || [];
  const filteredProjects = projects.filter((project: BookProject) =>
    project.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    project.description?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleCopyPassword = async (password: string) => {
    try {
      await navigator.clipboard.writeText(password);
      toast({
        title: "Password Copied",
        description: "Admin password copied to clipboard",
      });
    } catch (error) {
      toast({
        title: "Copy Failed",
        description: "Unable to copy password to clipboard",
        variant: "destructive"
      });
    }
  };

  const handleResetPassword = async (projectId: string) => {
    try {
      // Generate a new password
      const words = ['canyon', 'river', 'forest', 'mountain', 'ocean', 'valley', 'bridge', 'garden', 'castle', 'tower'];
      const word = words[Math.floor(Math.random() * words.length)];
      const number = Math.floor(Math.random() * 10000);
      const newPassword = `${word}-${number}`;

      const response = await fetch(`/api/book-projects/${projectId}/admin-password`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          admin_password: newPassword
        }),
      });

      if (response.ok) {
        // Refresh the projects data
        window.location.reload();
        toast({
          title: "Password Reset",
          description: `New admin password: ${newPassword}`,
        });
      } else {
        throw new Error('Failed to reset password');
      }
    } catch (error) {
      toast({
        title: "Reset Failed",
        description: "Unable to reset admin password",
        variant: "destructive"
      });
    }
  };

  const handleCreateClub = async () => {
    if (!newClubData.title.trim()) {
      toast({
        title: "Title Required",
        description: "Please enter a club title",
        variant: "destructive"
      });
      return;
    }

    if (!newClubData.share_id.trim()) {
      toast({
        title: "Club Code Required",
        description: "Please enter a club code (e.g., historic-heritage-999)",
        variant: "destructive"
      });
      return;
    }

    if (!newClubData.admin_password.trim()) {
      toast({
        title: "Admin Password Required",
        description: "Please enter an admin password",
        variant: "destructive"
      });
      return;
    }

    setIsCreatingClub(true);
    try {
      const response = await fetch('/api/book-projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: newClubData.title,
          description: newClubData.description || null,
          share_id: newClubData.share_id,
          admin_password: newClubData.admin_password,
          status: 'active'
        }),
      });

      if (response.ok) {
        const data = await response.json();
        toast({
          title: "Club Created",
          description: `${newClubData.title} has been created successfully`,
        });
        
        // Reset form and close modal
        setNewClubData({ title: '', description: '', share_id: '', admin_password: '' });
        setShowCreateModal(false);
        
        // Refresh the page to show the new club
        window.location.reload();
      } else {
        throw new Error('Failed to create club');
      }
    } catch (error) {
      toast({
        title: "Creation Failed",
        description: "Unable to create new club. Please try again.",
        variant: "destructive"
      });
    } finally {
      setIsCreatingClub(false);
    }
  };

  const handleEditClub = (club: BookProject) => {
    setEditingClub(club);
    setEditClubData({
      title: club.title,
      description: club.description || '',
      share_id: club.share_id,
      admin_password: club.admin_password
    });
    setShowEditModal(true);
  };

  const handleUpdateClub = async () => {
    if (!editingClub) return;

    if (!editClubData.title.trim() || !editClubData.share_id.trim() || !editClubData.admin_password.trim()) {
      toast({
        title: "Required Fields Missing",
        description: "Please fill in all required fields",
        variant: "destructive"
      });
      return;
    }

    setIsCreatingClub(true);
    try {
      const response = await fetch(`/api/book-projects/${editingClub.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: editClubData.title,
          description: editClubData.description || null,
          share_id: editClubData.share_id,
          admin_password: editClubData.admin_password,
        }),
      });

      if (response.ok) {
        toast({
          title: "Club Updated",
          description: `${editClubData.title} has been updated successfully`,
        });
        setShowEditModal(false);
        setEditingClub(null);
        window.location.reload();
      } else {
        throw new Error('Failed to update club');
      }
    } catch (error) {
      toast({
        title: "Update Failed",
        description: "Unable to update club. Please try again.",
        variant: "destructive"
      });
    } finally {
      setIsCreatingClub(false);
    }
  };

  const handleDeleteClick = (club: BookProject) => {
    setClubToDelete(club);
    setShowDeleteModal(true);
  };

  const handleDeleteClub = async () => {
    if (!clubToDelete) return;

    setIsDeleting(true);
    try {
      const response = await fetch(`/api/book-projects/${clubToDelete.id}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        toast({
          title: "Club Deleted",
          description: `${clubToDelete.title} has been permanently deleted`,
        });
        setShowDeleteModal(false);
        setClubToDelete(null);
        window.location.reload();
      } else {
        throw new Error('Failed to delete club');
      }
    } catch (error) {
      toast({
        title: "Delete Failed",
        description: "Unable to delete club. Please try again.",
        variant: "destructive"
      });
    } finally {
      setIsDeleting(false);
    }
  };

  // Show authentication form if not authenticated
  if (!isAuthenticated) {
    return <HeroAdminAuth onAuthenticated={handleAuthenticated} />;
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-white flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-red-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Loading Hero Books admin dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-red-50">
      <div className="max-w-7xl mx-auto p-6">
        {/* Hero Header */}
        <div className="bg-gradient-to-r from-red-600 to-red-700 rounded-xl p-8 text-white mb-8">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-3 mb-4">
                <Shield className="h-10 w-10" />
                <h1 className="text-3xl font-bold">Hero Books Admin</h1>
              </div>
              <p className="text-red-100 text-lg">
                Platform oversight and club management dashboard
              </p>
            </div>
            <div className="text-right">
              <div className="text-3xl font-bold">{projects.length}</div>
              <div className="text-red-100">Active Clubs</div>
            </div>
          </div>
        </div>

        {/* Quick Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <Card>
            <CardContent className="p-6 text-center">
              <Users className="h-8 w-8 text-blue-600 mx-auto mb-2" />
              <div className="text-2xl font-bold text-gray-900">{projects.length}</div>
              <div className="text-sm text-gray-600">Total Clubs</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6 text-center">
              <BookOpen className="h-8 w-8 text-green-600 mx-auto mb-2" />
              <div className="text-2xl font-bold text-gray-900">
                {projects.filter((p: BookProject) => p.status === 'active').length}
              </div>
              <div className="text-sm text-gray-600">Active Projects</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6 text-center">
              <Upload className="h-8 w-8 text-purple-600 mx-auto mb-2" />
              <div className="text-2xl font-bold text-gray-900">-</div>
              <div className="text-sm text-gray-600">Total Submissions</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6 text-center">
              <BarChart3 className="h-8 w-8 text-orange-600 mx-auto mb-2" />
              <div className="text-2xl font-bold text-gray-900">-</div>
              <div className="text-sm text-gray-600">This Month</div>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="clubs" className="w-full">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="clubs" data-testid="tab-clubs">
              <Users className="h-4 w-4 mr-2" />
              Club Management
            </TabsTrigger>
            <TabsTrigger value="analytics" data-testid="tab-analytics">
              <BarChart3 className="h-4 w-4 mr-2" />
              Platform Analytics
            </TabsTrigger>
            <TabsTrigger value="settings" data-testid="tab-settings">
              <Shield className="h-4 w-4 mr-2" />
              System Settings
            </TabsTrigger>
          </TabsList>

          <TabsContent value="clubs" className="mt-6">
            <div className="space-y-6">
              {/* Club Management Header */}
              <div className="flex items-center justify-between">
                <h2 className="text-2xl font-bold text-gray-900">All Clubs</h2>
                <Button data-testid="button-create-club" onClick={() => setShowCreateModal(true)}>
                  <Plus className="h-4 w-4 mr-2" />
                  New Club
                </Button>
              </div>

              {/* Search and Filter */}
              <div className="flex gap-4">
                <div className="flex-1">
                  <div className="relative">
                    <Search className="h-4 w-4 absolute left-3 top-3 text-gray-400" />
                    <Input
                      placeholder="Search clubs by name or description..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-10"
                      data-testid="input-search-clubs"
                    />
                  </div>
                </div>
                <Button variant="outline">
                  <Filter className="h-4 w-4 mr-2" />
                  Filter
                </Button>
              </div>

              {/* Clubs Grid */}
              <div className="space-y-6">
                {filteredProjects.map((project: BookProject) => (
                  <Card key={project.id} className="border-l-4 border-l-red-500 shadow-sm hover:shadow-md transition-shadow">
                    <CardContent className="p-8">
                      {/* Header Section */}
                      <div className="flex items-start justify-between mb-6">
                        <div className="flex-1">
                          <div className="flex items-center gap-4 mb-3">
                            <h3 className="font-bold text-xl text-gray-900" data-testid={`text-club-title-${project.id}`}>
                              {project.title}
                            </h3>
                            <Badge variant={project.status === 'active' ? 'default' : 'secondary'} className="text-sm">
                              {project.status}
                            </Badge>
                          </div>
                          
                          <div className="flex items-center gap-4 mb-4">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium text-gray-700">Club Code:</span>
                              <code className="text-sm bg-blue-50 text-blue-700 px-3 py-1 rounded-md font-mono border border-blue-200">
                                {project.share_id}
                              </code>
                            </div>
                            <div className="flex items-center gap-2 text-sm text-gray-500">
                              <Calendar className="h-4 w-4" />
                              <span>Created {project.created_at ? new Date(project.created_at).toLocaleDateString() : 'Unknown'}</span>
                            </div>
                          </div>
                          
                          {project.description && (
                            <p className="text-gray-600 text-base leading-relaxed">{project.description}</p>
                          )}
                        </div>
                      </div>

                      {/* Action Buttons Section */}
                      <div className="grid md:grid-cols-2 gap-6">
                        {/* Quick Access Actions */}
                        <div className="space-y-4">
                          <h4 className="font-semibold text-gray-900 text-sm uppercase tracking-wide">Quick Access</h4>
                          <div className="flex flex-col gap-3">
                            <Button 
                              variant="outline" 
                              className="justify-start h-11"
                              onClick={() => window.open(`/club/${project.share_id}`, '_blank')}
                              data-testid={`button-view-public-${project.id}`}
                            >
                              <ExternalLink className="h-4 w-4 mr-3" />
                              View Public Page
                            </Button>
                            <Button 
                              variant="outline" 
                              className="justify-start h-11"
                              onClick={() => window.open(`/club/${project.share_id}?admin=true`, '_blank')}
                              data-testid={`button-admin-access-${project.id}`}
                            >
                              <Shield className="h-4 w-4 mr-3" />
                              Access Admin Workspace
                            </Button>
                          </div>
                        </div>

                        {/* Management Actions */}
                        <div className="space-y-4">
                          <h4 className="font-semibold text-gray-900 text-sm uppercase tracking-wide">Management</h4>
                          <div className="flex flex-col gap-3">
                            <Button
                              variant="outline"
                              className="justify-start h-11"
                              onClick={() => handleEditClub(project)}
                              data-testid={`button-edit-club-${project.id}`}
                            >
                              <Edit className="h-4 w-4 mr-3" />
                              Edit Club Details
                            </Button>
                            <Button
                              variant="outline"
                              className="justify-start h-11 text-red-600 border-red-200 hover:bg-red-50 hover:border-red-300"
                              onClick={() => handleDeleteClick(project)}
                              data-testid={`button-delete-club-${project.id}`}
                            >
                              <Trash2 className="h-4 w-4 mr-3" />
                              Delete Club
                            </Button>
                          </div>
                        </div>
                      </div>

                      {/* Admin Password Section */}
                      <div className="mt-6 pt-6 border-t border-gray-200">
                        <div className="bg-gray-50 rounded-lg p-4">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <Lock className="h-5 w-5 text-gray-600" />
                              <span className="font-medium text-gray-900">Admin Password</span>
                            </div>
                            <div className="flex items-center gap-3">
                              <code className="text-base bg-white px-4 py-2 rounded-md border font-mono text-blue-700 select-all" data-testid={`text-password-${project.id}`}>
                                {project.admin_password}
                              </code>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleCopyPassword(project.admin_password)}
                                data-testid={`button-copy-password-${project.id}`}
                                className="h-9 w-9"
                              >
                                <Copy className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleResetPassword(project.id)}
                                data-testid={`button-reset-password-${project.id}`}
                                className="h-9 w-9"
                              >
                                <RefreshCw className="h-4 w-4" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {filteredProjects.length === 0 && (
                <div className="text-center py-12">
                  <Users className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                  <h3 className="text-lg font-medium text-gray-600 mb-2">No clubs found</h3>
                  <p className="text-gray-500 mb-4">
                    {searchTerm ? 'Try adjusting your search terms' : 'Create your first club to get started'}
                  </p>
                  <Button onClick={() => setShowCreateModal(true)} data-testid="button-create-first-club">
                    <Plus className="h-4 w-4 mr-2" />
                    Create First Club
                  </Button>
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="analytics" className="mt-6">
            <div className="text-center py-12 border-2 border-dashed border-gray-300 rounded-lg">
              <BarChart3 className="h-16 w-16 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-600 mb-2">Platform Analytics</h3>
              <p className="text-gray-500">
                Usage statistics, submission trends, and performance metrics will be displayed here
              </p>
            </div>
          </TabsContent>

          <TabsContent value="settings" className="mt-6">
            <div className="text-center py-12 border-2 border-dashed border-gray-300 rounded-lg">
              <Shield className="h-16 w-16 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-600 mb-2">System Settings</h3>
              <p className="text-gray-500">
                Platform configuration, API settings, and administrative controls
              </p>
            </div>
          </TabsContent>
        </Tabs>

        {/* Create Club Modal */}
        <Dialog open={showCreateModal} onOpenChange={setShowCreateModal}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Create New Club</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label htmlFor="club-title">Club Title *</Label>
                <Input
                  id="club-title"
                  placeholder="Enter club name..."
                  value={newClubData.title}
                  onChange={(e) => setNewClubData(prev => ({ ...prev, title: e.target.value }))}
                  data-testid="input-club-title"
                />
              </div>
              <div>
                <Label htmlFor="club-description">Description</Label>
                <Textarea
                  id="club-description"
                  placeholder="Optional description..."
                  value={newClubData.description}
                  onChange={(e) => setNewClubData(prev => ({ ...prev, description: e.target.value }))}
                  data-testid="textarea-club-description"
                />
              </div>
              <div>
                <Label htmlFor="club-code">Club Code *</Label>
                <Input
                  id="club-code"
                  placeholder="e.g., historic-heritage-999"
                  value={newClubData.share_id}
                  onChange={(e) => setNewClubData(prev => ({ ...prev, share_id: e.target.value }))}
                  data-testid="input-club-code"
                />
                <p className="text-xs text-gray-500 mt-1">This will be the URL: /club/your-club-code</p>
              </div>
              <div>
                <Label htmlFor="admin-password">Admin Password *</Label>
                <Input
                  id="admin-password"
                  placeholder="e.g., heritage-admin-2024"
                  value={newClubData.admin_password}
                  onChange={(e) => setNewClubData(prev => ({ ...prev, admin_password: e.target.value }))}
                  data-testid="input-admin-password"
                />
                <p className="text-xs text-gray-500 mt-1">Club admins will use this to access their workspace</p>
              </div>
              <div className="flex gap-2 justify-end">
                <Button 
                  variant="outline" 
                  onClick={() => setShowCreateModal(false)}
                  data-testid="button-cancel-create"
                >
                  Cancel
                </Button>
                <Button 
                  onClick={handleCreateClub}
                  disabled={isCreatingClub}
                  data-testid="button-confirm-create"
                >
                  {isCreatingClub ? 'Creating...' : 'Create Club'}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Edit Club Modal */}
        <Dialog open={showEditModal} onOpenChange={setShowEditModal}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Edit Club</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label htmlFor="edit-club-title">Club Title *</Label>
                <Input
                  id="edit-club-title"
                  placeholder="Enter club name..."
                  value={editClubData.title}
                  onChange={(e) => setEditClubData(prev => ({ ...prev, title: e.target.value }))}
                  data-testid="input-edit-club-title"
                />
              </div>
              <div>
                <Label htmlFor="edit-club-description">Description</Label>
                <Textarea
                  id="edit-club-description"
                  placeholder="Optional description..."
                  value={editClubData.description}
                  onChange={(e) => setEditClubData(prev => ({ ...prev, description: e.target.value }))}
                  data-testid="textarea-edit-club-description"
                />
              </div>
              <div>
                <Label htmlFor="edit-club-code">Club Code *</Label>
                <Input
                  id="edit-club-code"
                  placeholder="e.g., historic-heritage-999"
                  value={editClubData.share_id}
                  onChange={(e) => setEditClubData(prev => ({ ...prev, share_id: e.target.value }))}
                  data-testid="input-edit-club-code"
                />
                <p className="text-xs text-gray-500 mt-1">This will be the URL: /club/your-club-code</p>
              </div>
              <div>
                <Label htmlFor="edit-admin-password">Admin Password *</Label>
                <Input
                  id="edit-admin-password"
                  placeholder="e.g., heritage-admin-2024"
                  value={editClubData.admin_password}
                  onChange={(e) => setEditClubData(prev => ({ ...prev, admin_password: e.target.value }))}
                  data-testid="input-edit-admin-password"
                />
                <p className="text-xs text-gray-500 mt-1">Club admins will use this to access their workspace</p>
              </div>
              <div className="flex gap-2 justify-end">
                <Button 
                  variant="outline" 
                  onClick={() => setShowEditModal(false)}
                  data-testid="button-cancel-edit"
                >
                  Cancel
                </Button>
                <Button 
                  onClick={handleUpdateClub}
                  disabled={isCreatingClub}
                  data-testid="button-confirm-edit"
                >
                  {isCreatingClub ? 'Updating...' : 'Update Club'}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Delete Confirmation Modal */}
        <Dialog open={showDeleteModal} onOpenChange={setShowDeleteModal}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Delete Club</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="text-center py-4">
                <Trash2 className="h-16 w-16 text-red-500 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-gray-900 mb-2">Are you absolutely sure?</h3>
                <p className="text-gray-600 mb-4">
                  This will permanently delete <strong>{clubToDelete?.title}</strong> and all of its submissions, transcripts, and data.
                </p>
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-4">
                  <p className="text-sm text-red-800">
                    <strong>This action cannot be undone.</strong> All club content will be permanently lost.
                  </p>
                </div>
              </div>
              <div className="flex gap-2 justify-end">
                <Button 
                  variant="outline" 
                  onClick={() => setShowDeleteModal(false)}
                  data-testid="button-cancel-delete"
                >
                  Cancel
                </Button>
                <Button 
                  variant="destructive"
                  onClick={handleDeleteClub}
                  disabled={isDeleting}
                  data-testid="button-confirm-delete"
                >
                  {isDeleting ? 'Deleting...' : 'Delete Permanently'}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}