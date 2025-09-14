import { useState, useEffect } from 'react';

export function useAdminAuth() {
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);

  // Check admin session status from server
  const checkAdminStatus = async () => {
    try {
      const response = await fetch('/api/admin/status', {
        credentials: 'include' // Important: include cookies for session
      });
      
      if (response.ok) {
        const data = await response.json();
        setIsAdmin(data.authenticated || false);
      } else {
        setIsAdmin(false);
      }
    } catch (error) {
      console.error('Failed to check admin status:', error);
      setIsAdmin(false);
    }
  };

  useEffect(() => {
    checkAdminStatus().finally(() => setLoading(false));
  }, []);

  const authenticate = async (password: string): Promise<boolean> => {
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include', // Important: include cookies for session
        body: JSON.stringify({ password }),
      });

      if (response.ok) {
        setIsAdmin(true);
        return true;
      } else {
        setIsAdmin(false);
        return false;
      }
    } catch (error) {
      console.error('Authentication failed:', error);
      setIsAdmin(false);
      return false;
    }
  };

  const logout = async () => {
    try {
      await fetch('/api/admin/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch (error) {
      console.error('Logout failed:', error);
    } finally {
      setIsAdmin(false);
    }
  };

  return {
    isAdmin,
    loading,
    authenticate,
    logout,
    checkAdminStatus, // Expose for manual refresh
  };
}