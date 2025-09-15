import { useState, useEffect } from 'react';
import { useLocation, useRoute } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ArrowLeft, Lock, Shield, Users, Upload, FolderOpen, BookOpen, Settings, QrCode, Copy, Share2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import QRCode from 'qrcode';

// Import the club components
// Upload functionality is available on the public club page
import { CollectionsTab } from '@/components/club/CollectionsTab';
import { DraftsTab } from '@/components/club/DraftsTab';

// Public Club Landing Component (Tier 1)
function PublicClubLanding({ project }: { project: any }) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-purple-50">
      <div className="max-w-6xl mx-auto px-6 py-8">
        {/* Enhanced Club Header */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-purple-600 to-pink-600 p-12 text-white shadow-2xl mb-12">
          <div className="absolute inset-0 bg-gradient-to-r from-black/20 to-transparent"></div>
          <div className="relative">
            <div className="flex items-start justify-between mb-8">
              <div className="space-y-6">
                <div className="flex items-center gap-4">
                  <div className="p-4 bg-white/20 backdrop-blur-sm rounded-2xl border border-white/30">
                    <BookOpen className="h-10 w-10 text-white" />
                  </div>
                  <div>
                    <h1 className="text-5xl font-bold tracking-tight mb-2">
                      {project.title}
                    </h1>
                    <div className="flex items-center gap-3">
                      <div className="flex items-center px-4 py-2 bg-emerald-400/90 backdrop-blur-sm text-white rounded-full text-sm font-semibold border border-white/30">
                        <div className="w-2 h-2 bg-white rounded-full mr-2 animate-pulse"></div>
                        Community Project in Progress
                      </div>
                      <div className="flex items-center px-4 py-2 bg-white/20 backdrop-blur-sm text-white rounded-full text-sm font-medium border border-white/30">
                        <Users className="h-4 w-4 mr-2" />
                        Open to Contributors  
                      </div>
                    </div>
                  </div>
                </div>
                
                {project.description && (
                  <p className="text-xl text-indigo-100 leading-relaxed max-w-3xl">
                    {project.description}
                  </p>
                )}
                
                <div className="flex items-center gap-6 pt-4">
                  <div className="text-center">
                    <div className="text-3xl font-bold mb-1">📚</div>
                    <div className="text-sm text-indigo-200">Community History</div>
                  </div>
                  <div className="text-center">
                    <div className="text-3xl font-bold mb-1">🎤</div>
                    <div className="text-sm text-indigo-200">Share Stories</div>
                  </div>
                  <div className="text-center">
                    <div className="text-3xl font-bold mb-1">📸</div>
                    <div className="text-sm text-indigo-200">Upload Memories</div>
                  </div>
                  <div className="text-center">
                    <div className="text-3xl font-bold mb-1">✨</div>
                    <div className="text-sm text-indigo-200">Preserve Legacy</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          
          {/* Decorative Elements */}
          <div className="absolute -bottom-16 -right-16 w-32 h-32 bg-white/10 rounded-full blur-3xl"></div>
          <div className="absolute -top-8 -left-8 w-24 h-24 bg-pink-300/20 rounded-full blur-2xl"></div>
          <div className="absolute top-1/2 right-1/4 w-20 h-20 bg-yellow-300/15 rounded-full blur-xl"></div>
          <div className="absolute bottom-1/4 left-1/3 w-16 h-16 bg-blue-300/15 rounded-full blur-lg"></div>
        </div>

        {/* Enhanced Action Cards */}
        <div className="grid md:grid-cols-2 gap-8 mb-12">
          <Card className="group relative overflow-hidden bg-gradient-to-br from-indigo-500 to-purple-600 border-0 shadow-xl hover:shadow-2xl transition-all duration-300 transform hover:scale-105">
            <div className="absolute inset-0 bg-gradient-to-r from-indigo-600/20 to-purple-600/20"></div>
            <CardHeader className="text-center relative z-10 pb-4">
              <div className="mx-auto mb-6 p-4 bg-white/20 backdrop-blur-sm rounded-2xl border border-white/30 w-fit">
                <Upload className="h-12 w-12 text-white" />
              </div>
              <CardTitle className="text-2xl font-bold text-white mb-2">Share Your Stories</CardTitle>
              <p className="text-indigo-100 text-sm">
                🎤 Audio • 📸 Photos • 📄 Documents • 🌐 Links
              </p>
            </CardHeader>
            <CardContent className="text-center relative z-10">
              <p className="text-indigo-100 mb-8 leading-relaxed">
                Upload photos, documents, audio recordings, or share memories to contribute to our club's history.
              </p>
              <Button 
                className="w-full bg-white text-indigo-600 hover:bg-indigo-50 font-semibold py-3 text-lg shadow-lg hover:shadow-xl transition-all duration-200"
                onClick={() => window.location.href = `/project/${project.share_id}`}
                data-testid="button-contribute-stories"
              >
                <Upload className="h-5 w-5 mr-3" />
                Start Contributing
                <span className="ml-2">→</span>
              </Button>
            </CardContent>
            <div className="absolute -bottom-8 -right-8 w-24 h-24 bg-white/10 rounded-full blur-2xl"></div>
          </Card>

          <Card className="group relative overflow-hidden bg-gradient-to-br from-gray-700 to-gray-900 border-0 shadow-xl hover:shadow-2xl transition-all duration-300 transform hover:scale-105">
            <div className="absolute inset-0 bg-gradient-to-r from-gray-800/20 to-gray-900/20"></div>
            <CardHeader className="text-center relative z-10 pb-4">
              <div className="mx-auto mb-6 p-4 bg-white/10 backdrop-blur-sm rounded-2xl border border-white/20 w-fit">
                <Settings className="h-12 w-12 text-white" />
              </div>
              <CardTitle className="text-2xl font-bold text-white mb-2">Club Management</CardTitle>
              <p className="text-gray-300 text-sm">
                📊 Analytics • ✏️ Chapters • 🔧 Settings • 👥 Admin
              </p>
            </CardHeader>
            <CardContent className="text-center relative z-10">
              <p className="text-gray-300 mb-8 leading-relaxed">
                Access the private workspace to organize content, create chapters, and manage the book project.
              </p>
              <Button 
                variant="outline"
                className="w-full bg-white/10 border-white/30 text-white hover:bg-white/20 font-semibold py-3 text-lg backdrop-blur-sm transition-all duration-200"
                onClick={() => {
                  window.location.search = '?admin=true';
                }}
                data-testid="button-admin-access"
              >
                <Lock className="h-5 w-5 mr-3" />
                Admin Access
                <span className="ml-2">🔑</span>
              </Button>
            </CardContent>
            <div className="absolute -bottom-8 -right-8 w-24 h-24 bg-white/5 rounded-full blur-2xl"></div>
          </Card>
        </div>

        {/* Enhanced About Section */}
        <div className="bg-gradient-to-br from-white to-gray-50 rounded-2xl shadow-lg border border-gray-200/50 p-10">
          <div className="text-center mb-8">
            <div className="inline-flex items-center gap-3 mb-4">
              <div className="p-3 bg-indigo-100 rounded-xl">
                <BookOpen className="h-6 w-6 text-indigo-600" />
              </div>
              <h2 className="text-3xl font-bold bg-gradient-to-r from-indigo-600 to-purple-600 bg-clip-text text-transparent">About This Project</h2>
            </div>
            <p className="text-lg text-gray-600 max-w-3xl mx-auto">
              Building a lasting legacy of community memories through collaborative storytelling
            </p>
          </div>
          
          <div className="grid md:grid-cols-2 gap-8">
            <div className="bg-white rounded-xl p-6 shadow-sm border border-indigo-100">
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2 bg-green-100 rounded-lg">
                  <Upload className="h-5 w-5 text-green-600" />
                </div>
                <h3 className="text-xl font-bold text-gray-900">How to Contribute</h3>
              </div>
              <div className="space-y-3">
                <div className="flex items-center gap-3 p-3 bg-green-50 rounded-lg">
                  <span className="text-lg">📸</span>
                  <span className="text-gray-700">Share photos with stories behind them</span>
                </div>
                <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-lg">
                  <span className="text-lg">🎤</span>
                  <span className="text-gray-700">Record audio memories or interviews</span>
                </div>
                <div className="flex items-center gap-3 p-3 bg-purple-50 rounded-lg">
                  <span className="text-lg">📄</span>
                  <span className="text-gray-700">Upload historical documents</span>
                </div>
                <div className="flex items-center gap-3 p-3 bg-orange-50 rounded-lg">
                  <span className="text-lg">✍️</span>
                  <span className="text-gray-700">Add captions and context to materials</span>
                </div>
              </div>
            </div>
            
            <div className="bg-white rounded-xl p-6 shadow-sm border border-purple-100">
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2 bg-purple-100 rounded-lg">
                  <Settings className="h-5 w-5 text-purple-600" />
                </div>
                <h3 className="text-xl font-bold text-gray-900">What Happens Next</h3>
              </div>
              <div className="space-y-3">
                <div className="flex items-center gap-3 p-3 bg-indigo-50 rounded-lg">
                  <span className="text-lg">📊</span>
                  <span className="text-gray-700">Content is organized by club coordinators</span>
                </div>
                <div className="flex items-center gap-3 p-3 bg-emerald-50 rounded-lg">
                  <span className="text-lg">🤖</span>
                  <span className="text-gray-700">AI helps draft chapters from your stories</span>
                </div>
                <div className="flex items-center gap-3 p-3 bg-amber-50 rounded-lg">
                  <span className="text-lg">✏️</span>
                  <span className="text-gray-700">Club reviews and edits all content</span>
                </div>
                <div className="flex items-center gap-3 p-3 bg-pink-50 rounded-lg">
                  <span className="text-lg">📚</span>
                  <span className="text-gray-700">Final book is professionally published</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Admin Authentication Component
function AdminAuth({ onAuthenticated, shareId }: { onAuthenticated: () => void; shareId: string }) {
  const [password, setPassword] = useState('');
  const [showError, setShowError] = useState(false);
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    try {
      // Check the club-specific admin password
      const response = await fetch(`/api/book-projects/verify-admin-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          share_id: shareId,
          password: password
        }),
      });

      if (response.ok) {
        onAuthenticated();
        setShowError(false);
        toast({
          title: "Access Granted",
          description: "Welcome to your club workspace",
        });
      } else {
        setShowError(true);
        toast({
          title: "Access Denied", 
          description: "Incorrect password",
          variant: "destructive"
        });
      }
    } catch (error) {
      setShowError(true);
      toast({
        title: "Error", 
        description: "Unable to verify password. Please try again.",
        variant: "destructive"
      });
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-white flex items-center justify-center">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <Shield className="h-12 w-12 text-indigo-600 mx-auto mb-4" />
          <CardTitle className="text-xl font-bold text-gray-900">Club Admin Access</CardTitle>
          <p className="text-sm text-gray-600 mt-2">
            Enter your admin credentials to access the club workspace.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Input
                type="password"
                placeholder="Enter admin password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={showError ? "border-red-500" : ""}
                data-testid="input-admin-password"
              />
              {showError && (
                <p className="text-sm text-red-600 mt-1">Incorrect password</p>
              )}
            </div>
            <Button type="submit" className="w-full bg-indigo-600 hover:bg-indigo-700" data-testid="button-admin-login">
              <Lock className="h-4 w-4 mr-2" />
              Access Workspace
            </Button>
          </form>
          
          <div className="mt-4 text-center">
            <Button 
              variant="ghost" 
              onClick={() => window.location.href = window.location.href.split('?')[0]}
              className="text-sm text-gray-500 hover:text-gray-700"
              data-testid="button-back-to-public"
            >
              Back to public page
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// Club Admin Workspace Component (Tier 2)
function ClubAdminWorkspace({ project }: { project: any }) {
  const [, setLocation] = useLocation();
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const { toast } = useToast();

  // Generate QR code for the club URL
  useEffect(() => {
    const generateQRCode = async () => {
      try {
        const clubUrl = `${window.location.origin}/club/${project.share_id}`;
        const qrDataUrl = await QRCode.toDataURL(clubUrl, {
          width: 200,
          margin: 2,
          color: {
            dark: '#1e293b', // slate-800
            light: '#ffffff'
          }
        });
        setQrCodeDataUrl(qrDataUrl);
      } catch (error) {
        console.error('Error generating QR code:', error);
      }
    };

    if (project?.share_id) {
      generateQRCode();
    }
  }, [project?.share_id]);

  const handleCopyLink = async () => {
    const clubUrl = `${window.location.origin}/club/${project.share_id}`;
    try {
      await navigator.clipboard.writeText(clubUrl);
      toast({
        title: "Link Copied",
        description: "Club link has been copied to your clipboard.",
      });
    } catch (error) {
      toast({
        title: "Copy Failed",
        description: "Unable to copy link. Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleShare = async () => {
    const clubUrl = `${window.location.origin}/club/${project.share_id}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: project.title,
          text: `Join our club history project: ${project.title}`,
          url: clubUrl,
        });
      } catch (error) {
        // User cancelled or share failed, fall back to copy
        handleCopyLink();
      }
    } else {
      // Share API not supported, fall back to copy
      handleCopyLink();
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-slate-100">
      <div className="max-w-6xl mx-auto p-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            <Button 
              variant="ghost" 
              onClick={() => setLocation('/')}
              className="text-gray-600 hover:text-gray-900"
              data-testid="button-back-to-home"
            >
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Club Entry
            </Button>
            <div>
              <h1 className="text-3xl font-bold text-gray-900" data-testid="text-project-title">
                {project.title}
              </h1>
              <p className="text-gray-600 mt-1" data-testid="text-project-description">
                {project.description}
              </p>
            </div>
          </div>
          
          {/* Share Club Section */}
          <Card className="w-80">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <QrCode className="h-5 w-5" />
                Share Your Club
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* QR Code */}
              <div className="text-center">
                {qrCodeDataUrl && (
                  <img 
                    src={qrCodeDataUrl} 
                    alt="Club QR Code" 
                    className="mx-auto mb-2 rounded-lg border border-gray-200"
                  />
                )}
                <p className="text-sm text-gray-600">
                  Scan to join: <span className="font-mono text-xs">{project.share_id}</span>
                </p>
              </div>
              
              {/* Share Actions */}
              <div className="flex gap-2">
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={handleCopyLink}
                  className="flex-1"
                  data-testid="button-copy-club-link"
                >
                  <Copy className="h-4 w-4 mr-1" />
                  Copy Link
                </Button>
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={handleShare}
                  className="flex-1"
                  data-testid="button-share-club"
                >
                  <Share2 className="h-4 w-4 mr-1" />
                  Share
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Admin Workspace Tabs */}
        <Tabs defaultValue="collections" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="collections" className="flex items-center gap-2" data-testid="tab-collections">
              <FolderOpen className="h-4 w-4" />
              Collections Manager
            </TabsTrigger>
            <TabsTrigger value="drafts" className="flex items-center gap-2" data-testid="tab-drafts">
              <BookOpen className="h-4 w-4" />
              Chapter Drafts
            </TabsTrigger>
          </TabsList>

          <TabsContent value="collections" className="mt-6">
            <CollectionsTab projectId={project.id} />
          </TabsContent>

          <TabsContent value="drafts" className="mt-6">
            <DraftsTab projectId={project.id} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

// Main Club Workspace Component
export default function ClubWorkspace() {
  const [match, params] = useRoute('/club/:shareId');
  const [location] = useLocation();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const shareId = params?.shareId;

  // Check if admin access is requested
  const urlParams = new URLSearchParams(window.location.search);
  const isAdminRequest = urlParams.get('admin') === 'true';

  // Check session storage for existing auth (disabled for testing)
  useEffect(() => {
    if (isAdminRequest) {
      // Clear any existing session for testing
      sessionStorage.removeItem(`club_admin_${shareId}`);
      // const adminAuth = sessionStorage.getItem(`club_admin_${shareId}`);
      // if (adminAuth === 'true') {
      //   setIsAuthenticated(true);
      // }
    }
  }, [isAdminRequest, shareId]);

  const { data: projectData, isLoading, error } = useQuery({
    queryKey: ['/api/book-projects/by-share-id', shareId],
    queryFn: async () => {
      const response = await fetch(`/api/book-projects/by-share-id/${shareId}`);
      if (!response.ok) throw new Error('Club not found');
      return response.json();
    },
    enabled: !!shareId,
  });

  const handleAuthenticated = () => {
    setIsAuthenticated(true);
    sessionStorage.setItem(`club_admin_${shareId}`, 'true');
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-white flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Loading club workspace...</p>
        </div>
      </div>
    );
  }

  if (error || !projectData?.project) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-white flex items-center justify-center">
        <Card className="w-full max-w-md">
          <CardContent className="text-center py-8">
            <h2 className="text-xl font-semibold text-gray-900 mb-2">Club Not Found</h2>
            <p className="text-gray-600 mb-4">
              The club code you entered doesn't exist or has been removed.
            </p>
            <Button onClick={() => window.location.href = '/'} data-testid="button-back-to-entry">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Club Entry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const project = projectData.project;

  // Show different views based on access level
  if (isAdminRequest && !isAuthenticated) {
    return <AdminAuth onAuthenticated={handleAuthenticated} shareId={shareId!} />;
  }

  if (isAdminRequest && isAuthenticated) {
    return <ClubAdminWorkspace project={project} />;
  }

  // Default: Public club landing page
  return <PublicClubLanding project={project} />;
}