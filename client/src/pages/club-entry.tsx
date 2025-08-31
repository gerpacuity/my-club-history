import { useState } from 'react';
import { useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BookOpen, ArrowRight, Shield } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import myClubHistoryLogo from '@assets/my-club-history-logo.png';
import booksBackground from '@assets/Screenshot 2025-08-24 132042_1756670685351.png';

export default function ClubEntry() {
  const [clubCode, setClubCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clubCode.trim()) return;

    setIsLoading(true);

    try {
      // Check if club exists by trying to fetch the project
      const response = await fetch(`/api/book-projects/by-share-id/${clubCode.trim()}`);
      
      if (response.ok) {
        const project = await response.json();
        // Redirect to club's public page
        setLocation(`/club/${clubCode.trim()}`);
      } else {
        toast({
          title: "Club not found",
          description: "Please check your club code and try again.",
          variant: "destructive"
        });
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Unable to access club. Please try again.",
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div 
      className="min-h-screen relative"
      style={{
        backgroundImage: `linear-gradient(rgba(30, 58, 138, 0.85), rgba(67, 56, 202, 0.85)), url(${booksBackground})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat'
      }}
    >
      {/* Hero Section */}
      <div className="relative">
        <div className="max-w-4xl mx-auto px-6 py-16 text-center">
          {/* Logo */}
          <div className="w-48 h-48 mx-auto mb-8 rounded-2xl overflow-hidden shadow-lg">
            <img 
              src={myClubHistoryLogo} 
              alt="My Club History" 
              className="w-full h-full object-contain bg-white"
            />
          </div>
          
          {/* Main Heading */}
          <h1 className="text-5xl font-bold text-white mb-6">
            My Club History
          </h1>
          <p className="text-xl text-blue-100 mb-8 max-w-2xl mx-auto">
            Transform your community stories into published history. 
            Enter your club code to access your private workspace.
          </p>
          
          {/* Hero Books Admin Link */}
          <div className="mb-8">
            <a 
              href="/admin" 
              className="inline-flex items-center text-sm text-yellow-400 hover:text-yellow-300 font-medium"
              data-testid="link-hero-admin"
            >
              <Shield className="h-4 w-4 mr-1" />
              Hero Books Admin Dashboard
            </a>
          </div>

          {/* Club Code Entry */}
          <Card className="max-w-md mx-auto shadow-xl border-0 bg-white/80 backdrop-blur">
            <CardHeader className="text-center pb-4">
              <CardTitle className="flex items-center justify-center text-xl font-semibold text-gray-800">
                <BookOpen className="h-6 w-6 mr-2 text-blue-600" />
                Access Your Club
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <Input
                    type="text"
                    placeholder="Enter your club code (e.g., amazing-stories-123)"
                    value={clubCode}
                    onChange={(e) => setClubCode(e.target.value)}
                    className="text-center text-lg p-4 border-2 border-gray-200 focus:border-indigo-500"
                    data-testid="input-club-code"
                  />
                </div>
                <Button 
                  type="submit" 
                  className="w-full bg-yellow-500 hover:bg-yellow-600 text-lg p-4 text-gray-900 font-semibold"
                  disabled={isLoading || !clubCode.trim()}
                  data-testid="button-enter-club"
                >
                  {isLoading ? (
                    "Finding your club..."
                  ) : (
                    <>
                      Enter Club Workspace
                      <ArrowRight className="h-5 w-5 ml-2" />
                    </>
                  )}
                </Button>
              </form>
              
              <div className="mt-6 text-sm text-gray-600 text-center">
                <p>Don't have a club code?</p>
                <p>Contact your club coordinator or visit your club's contribution page directly.</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Features Section */}
      <div className="bg-white py-16">
        <div className="max-w-6xl mx-auto px-6">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-bold text-gray-900 mb-4">
              Your Private Club Publishing Platform
            </h2>
            <p className="text-lg text-gray-600">
              Everything your club needs to create, organize, and publish your community history.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            <div className="text-center">
              <div className="w-16 h-16 bg-yellow-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <BookOpen className="h-8 w-8 text-yellow-600" />
              </div>
              <h3 className="text-xl font-semibold text-gray-900 mb-2">Collect Stories</h3>
              <p className="text-gray-600">
                Members can easily upload audio recordings, photos, documents, and memories through your club's private workspace.
              </p>
            </div>

            <div className="text-center">
              <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <i className="fas fa-magic text-2xl text-blue-600"></i>
              </div>
              <h3 className="text-xl font-semibold text-gray-900 mb-2">AI-Powered Drafts</h3>
              <p className="text-gray-600">
                Our AI transforms your collected stories into polished chapter drafts, maintaining your club's unique voice and style.
              </p>
            </div>

            <div className="text-center">
              <div className="w-16 h-16 bg-indigo-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <i className="fas fa-book text-2xl text-indigo-600"></i>
              </div>
              <h3 className="text-xl font-semibold text-gray-900 mb-2">Professional Publishing</h3>
              <p className="text-gray-600">
                From first story to finished book - we handle the entire publishing process for your club's history.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="bg-gray-50 py-8 border-t border-gray-200">
        <div className="max-w-4xl mx-auto px-6 text-center">
          <div className="flex items-center justify-center space-x-3 mb-4">
            <div className="w-8 h-8 rounded overflow-hidden">
              <img 
                src={myClubHistoryLogo} 
                alt="My Club History" 
                className="w-full h-full object-contain"
              />
            </div>
            <span className="font-semibold text-gray-900">My Club History</span>
          </div>
          <p className="text-sm text-gray-600">
            © 2025 My Club History. Transform stories into history.
          </p>
        </div>
      </footer>
    </div>
  );
}