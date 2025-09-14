import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
// Session-based authentication middleware

declare module 'express-session' {
  interface SessionData {
    isAdmin?: boolean;
    adminAuthTime?: number;
  }
}

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    name?: string;
  };
}

// Placeholder for user authentication - not used in current implementation
export function authenticateUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  res.status(501).json({ error: 'User authentication not implemented' });
}

// Placeholder for optional authentication - not used in current implementation
export function optionalAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  next(); // Skip authentication for now
}

// Admin authentication middleware
export function requireAdminAuth(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const session = req.session;

  if (!session?.isAdmin) {
    res.status(401).json({ error: 'Admin authentication required' });
    return;
  }

  // Check if session is expired (24 hours)
  if (session.adminAuthTime && (Date.now() - session.adminAuthTime) > 24 * 60 * 60 * 1000) {
    session.isAdmin = false;
    session.adminAuthTime = undefined;
    res.status(401).json({ error: 'Admin session expired' });
    return;
  }

  next();
}

// Admin login function with secure password verification
export function authenticateAdmin(password: string): boolean {
  // Get admin password from environment variables
  const adminPassword = process.env.ADMIN_PASSWORD;
  
  if (!adminPassword) {
    console.error('ADMIN_PASSWORD environment variable is not set');
    return false;
  }

  // Check if the environment password is already hashed
  if (adminPassword.startsWith('$2a$') || adminPassword.startsWith('$2b$')) {
    // Password is hashed, use bcrypt compare
    try {
      return bcrypt.compareSync(password, adminPassword);
    } catch (error) {
      console.error('Error comparing hashed admin password:', error);
      return false;
    }
  } else {
    // Password is plain text, compare directly (for backward compatibility)
    // In production, this should be hashed
    console.warn('Warning: ADMIN_PASSWORD is stored in plain text. Consider hashing it.');
    return password === adminPassword;
  }
}
