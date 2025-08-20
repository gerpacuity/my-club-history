import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/use-auth";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";

// Pages
import UploadPage from "@/pages/upload";
import StatusPage from "@/pages/status";
import ReviewPage from "@/pages/review";
import NotFound from "@/pages/not-found";

function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, loading, signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [isSigningIn, setIsSigningIn] = useState(false);
  const { toast } = useToast();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex items-center space-x-2">
          <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
          <span>Loading...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    const handleSignIn = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!email) return;

      setIsSigningIn(true);
      try {
        const result = await signIn(email);
        if (result.error) {
          toast({
            title: "Sign In Error",
            description: result.error,
            variant: "destructive"
          });
        } else {
          toast({
            title: "Magic Link Sent",
            description: "Check your email for a sign-in link."
          });
        }
      } catch (error) {
        toast({
          title: "Error",
          description: "Failed to send magic link",
          variant: "destructive"
        });
      } finally {
        setIsSigningIn(false);
      }
    };

    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Card className="w-full max-w-md mx-4">
          <CardHeader className="text-center">
            <div className="w-16 h-16 bg-primary rounded-lg flex items-center justify-center mx-auto mb-4">
              <i className="fas fa-book-open text-white text-2xl"></i>
            </div>
            <CardTitle className="text-2xl">Welcome to Hero Books</CardTitle>
            <p className="text-sm text-gray-600">Sign in to share your community stories</p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <Input 
                  type="email"
                  placeholder="Enter your email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  data-testid="input-email"
                />
              </div>
              <Button 
                type="submit" 
                className="w-full bg-primary hover:bg-blue-700"
                disabled={isSigningIn}
                data-testid="button-sign-in"
              >
                {isSigningIn ? (
                  <>
                    <i className="fas fa-spinner fa-spin mr-2"></i>
                    Sending Magic Link...
                  </>
                ) : (
                  <>
                    <i className="fas fa-magic mr-2"></i>
                    Send Magic Link
                  </>
                )}
              </Button>
            </form>
            <div className="mt-4 text-xs text-gray-500 text-center">
              <p>We'll send you a secure link to sign in without a password.</p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}

function AppHeader() {
  const { user, signOut } = useAuth();

  return (
    <header className="bg-white shadow-sm border-b border-gray-200 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center">
              <i className="fas fa-book-open text-white text-lg"></i>
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">Hero Books</h1>
              <p className="text-xs text-gray-500">Community History Platform</p>
            </div>
          </div>
          <div className="flex items-center space-x-4">
            <div className="flex items-center space-x-2 text-sm">
              <div className="w-8 h-8 bg-primary rounded-full flex items-center justify-center">
                <span className="text-white font-medium">
                  {user?.name?.charAt(0) || user?.email?.charAt(0) || 'U'}
                </span>
              </div>
              <span className="hidden sm:inline font-medium">{user?.name || user?.email}</span>
            </div>
            <Button 
              variant="ghost" 
              size="sm" 
              onClick={signOut}
              data-testid="button-sign-out"
            >
              <i className="fas fa-sign-out-alt"></i>
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
}

function MainNavigation() {
  return (
    <nav className="mb-8">
      <div className="flex space-x-1 bg-white p-1 rounded-lg shadow-sm">
        <Button 
          variant="default" 
          className="flex-1 justify-center"
          asChild
          data-testid="nav-upload"
        >
          <a href="/">
            <i className="fas fa-upload mr-2"></i>
            Upload
          </a>
        </Button>
        <Button 
          variant="ghost" 
          className="flex-1 justify-center hover:bg-gray-50"
          asChild
          data-testid="nav-status"
        >
          <a href="/status">
            <i className="fas fa-list mr-2"></i>
            Status
          </a>
        </Button>
        <Button 
          variant="ghost" 
          className="flex-1 justify-center hover:bg-gray-50"
          asChild
          data-testid="nav-review"
        >
          <a href="/review">
            <i className="fas fa-eye mr-2"></i>
            Review
          </a>
        </Button>
      </div>
    </nav>
  );
}

function AppFooter() {
  return (
    <footer className="bg-white border-t border-gray-200 mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col md:flex-row justify-between items-center">
          <div className="flex items-center space-x-3 mb-4 md:mb-0">
            <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center">
              <i className="fas fa-book-open text-white text-sm"></i>
            </div>
            <span className="font-semibold text-gray-900">Hero Books</span>
          </div>
          <div className="flex items-center space-x-6 text-sm text-gray-600">
            <a href="#" className="hover:text-primary transition-colors">Data Retention Policy</a>
            <a href="#" className="hover:text-primary transition-colors">Privacy</a>
            <a href="#" className="hover:text-primary transition-colors">Support</a>
            <button className="hover:text-red-600 transition-colors">Delete My Data</button>
          </div>
        </div>
        <div className="mt-4 pt-4 border-t border-gray-100 text-center text-xs text-gray-500">
          <p>© 2025 Hero Books. Preserving community stories through AI-assisted curation.</p>
        </div>
      </div>
    </footer>
  );
}

function Router() {
  return (
    <AuthGuard>
      <div className="min-h-screen bg-background">
        <AppHeader />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <MainNavigation />
          <Switch>
            <Route path="/" component={UploadPage} />
            <Route path="/upload" component={UploadPage} />
            <Route path="/status" component={StatusPage} />
            <Route path="/review" component={ReviewPage} />
            <Route component={NotFound} />
          </Switch>
        </div>
        <AppFooter />
      </div>
    </AuthGuard>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
