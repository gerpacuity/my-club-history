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
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-blue-50">
      <div className="max-w-4xl mx-auto px-6 py-16">
        {/* Club Header */}
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-gray-900 mb-4">
            {project.title}
          </h1>
          {project.description && (
            <p className="text-xl text-gray-600 mb-8 max-w-2xl mx-auto">
              {project.description}
            </p>
          )}
          <div className="inline-flex items-center px-4 py-2 bg-green-100 text-green-800 rounded-full text-sm font-medium">
            <Users className="h-4 w-4 mr-2" />
            Community Project in Progress
          </div>
        </div>

        {/* Contribution Options */}
        <div className="grid md:grid-cols-2 gap-8 mb-12">
          <Card className="border-2 border-indigo-200 hover:border-indigo-300 transition-colors">
            <CardHeader className="text-center">
              <Upload className="h-12 w-12 text-indigo-600 mx-auto mb-4" />
              <CardTitle className="text-xl text-gray-900">Share Your Stories</CardTitle>
            </CardHeader>
            <CardContent className="text-center">
              <p className="text-gray-600 mb-6">
                Upload photos, documents, audio recordings, or share memories to contribute to our club's history.
              </p>
              <Button 
                className="w-full bg-indigo-600 hover:bg-indigo-700"
                onClick={() => window.location.href = `/project/${project.share_id}`}
                data-testid="button-contribute-stories"
              >
                <Upload className="h-4 w-4 mr-2" />
                Start Contributing
              </Button>
            </CardContent>
          </Card>

          <Card className="border-2 border-gray-200 hover:border-gray-300 transition-colors">
            <CardHeader className="text-center">
              <Settings className="h-12 w-12 text-gray-600 mx-auto mb-4" />
              <CardTitle className="text-xl text-gray-900">Club Management</CardTitle>
            </CardHeader>
            <CardContent className="text-center">
              <p className="text-gray-600 mb-6">
                Access the private workspace to organize content, create chapters, and manage the book project.
              </p>
              <Button 
                variant="outline"
                className="w-full border-gray-300 hover:bg-gray-50"
                onClick={() => {
                  window.location.search = '?admin=true';
                }}
                data-testid="button-admin-access"
              >
                <Lock className="h-4 w-4 mr-2" />
                Admin Access
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Club Info */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">About This Project</h2>
          <div className="grid md:grid-cols-2 gap-6">
            <div>
              <h3 className="font-semibold text-gray-900 mb-2">How to Contribute</h3>
              <ul className="space-y-2 text-gray-600">
                <li>• Share photos with stories behind them</li>
                <li>• Record audio memories or interviews</li>
                <li>• Upload historical documents</li>
                <li>• Add captions and context to materials</li>
              </ul>
            </div>
            <div>
              <h3 className="font-semibold text-gray-900 mb-2">What Happens Next</h3>
              <ul className="space-y-2 text-gray-600">
                <li>• Content is organized by club coordinators</li>
                <li>• AI helps draft chapters from your stories</li>
                <li>• Club reviews and edits all content</li>
                <li>• Final book is professionally published</li>
              </ul>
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