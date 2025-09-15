import type { Express } from "express";
import { createServer, type Server } from "http";
import { db } from "./db";
import { submissions, comments, users, bookProjects, chapters, documents, sections, pages, extractions, stories, provenance } from "@shared/schema";
import { eq, desc, inArray, and, isNull, sql } from "drizzle-orm";
import { ObjectStorageService } from "./objectStorage";
import { insertSubmissionSchema, insertCommentSchema, insertBookProjectSchema, insertChapterSchema } from "@shared/schema";
import { bookProjectService } from "./bookProjects";
import { startEventLoop } from "./services/eventHandler";
import { anthropicService } from "./services/anthropic";
import { YouTubeService } from "./services/youtube-service.js";
// Google Cloud Vision OCR imports removed - using external OCR workflow now
import { pdfTextExtractionService } from "./services/pdfTextExtraction";
import { requireAdminAuth, authenticateAdmin } from "./middleware/auth";
import { contentFilterService } from "./services/contentFilterService";

// Start the event processing loop
startEventLoop();

export async function registerRoutes(app: Express): Promise<Server> {
  // Health check endpoint
  app.get("/api/health", (req, res) => {
    res.json({ 
      status: "ok", 
      timestamp: new Date().toISOString(),
      services: {
        database: "connected",
        gladia: process.env.GLADIA_API_KEY ? "configured" : "missing",
        object_storage: "configured"
      }
    });
  });

  // ADMIN AUTHENTICATION ENDPOINTS
  
  // Admin login endpoint
  app.post("/api/admin/login", (req, res) => {
    try {
      const { password } = req.body;

      if (!password) {
        return res.status(400).json({ error: "Password is required" });
      }

      if (authenticateAdmin(password)) {
        req.session.isAdmin = true;
        req.session.adminAuthTime = Date.now();
        res.json({ 
          success: true, 
          message: "Admin authentication successful",
          expiresIn: 24 * 60 * 60 * 1000 // 24 hours in milliseconds
        });
      } else {
        res.status(401).json({ error: "Invalid admin password" });
      }
    } catch (error) {
      console.error("Admin login error:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // Admin logout endpoint
  app.post("/api/admin/logout", (req, res) => {
    try {
      req.session.isAdmin = false;
      req.session.adminAuthTime = undefined;
      res.json({ success: true, message: "Admin logout successful" });
    } catch (error) {
      console.error("Admin logout error:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // Check admin session status
  app.get("/api/admin/status", (req, res) => {
    try {
      const session = req.session;
      const isAdmin = session?.isAdmin === true;
      const isExpired = session?.adminAuthTime && 
        (Date.now() - session.adminAuthTime) > 24 * 60 * 60 * 1000;

      if (isExpired && session) {
        session.isAdmin = false;
        session.adminAuthTime = undefined;
      }

      res.json({ 
        isAdmin: isAdmin && !isExpired,
        authenticated: isAdmin && !isExpired,
        sessionExpiry: session?.adminAuthTime ? 
          new Date(session.adminAuthTime + 24 * 60 * 60 * 1000).toISOString() : null
      });
    } catch (error) {
      console.error("Admin status error:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // Admin endpoint to clean up test submissions
  app.delete("/api/admin/cleanup-tests", async (req, res) => {
    try {
      // Delete all submissions with test-related titles (case insensitive)
      const deleted = await db.delete(submissions)
        .where(inArray(submissions.title, ['Test 1', 'Test 2', 'Test 3', 'test 1', 'test 2', 'test 3']))
        .returning();
      
      res.json({ 
        message: 'Test submissions cleaned up', 
        deletedCount: deleted.length,
        deletedTitles: deleted.map(s => s.title)
      });
    } catch (error) {
      console.error('Cleanup error:', error);
      res.status(500).json({ error: 'Failed to cleanup test submissions' });
    }
  });

  // Admin endpoint to reset stuck submissions back to uploaded for reprocessing
  app.post("/api/admin/reset-stuck", async (req, res) => {
    try {
      const reset = await db.update(submissions)
        .set({ 
          status: 'uploaded',
          extracted_text: null,
          updated_at: new Date()
        })
        .where(inArray(submissions.status, ['transcribing', 'error']))
        .returning();
      
      res.json({ 
        message: 'Stuck submissions reset for reprocessing', 
        resetCount: reset.length,
        resetSubmissions: reset.map(s => ({ id: s.id, title: s.title }))
      });
    } catch (error) {
      console.error('Reset error:', error);
      res.status(500).json({ error: 'Failed to reset stuck submissions' });
    }
  });

  // Admin endpoint to reset a specific submission for reprocessing
  app.post("/api/admin/reset-submission/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const reset = await db.update(submissions)
        .set({ 
          status: 'uploaded',
          extracted_text: null,
          updated_at: new Date()
        })
        .where(eq(submissions.id, id))
        .returning();
      
      if (reset.length === 0) {
        return res.status(404).json({ error: 'Submission not found' });
      }
      
      res.json({ 
        message: 'Submission reset for reprocessing', 
        submission: { id: reset[0].id, title: reset[0].title }
      });
    } catch (error) {
      console.error('Reset submission error:', error);
      res.status(500).json({ error: 'Failed to reset submission' });
    }
  });

  // Simple auth - in a real app you'd want proper authentication
  app.post("/api/auth/signup", async (req, res) => {
    try {
      const { email, name } = req.body;

      if (!email) {
        return res.status(400).json({ error: "Email is required" });
      }

      // Create or get user  
      let [user] = await db.select().from(users).where(eq(users.email, email));
      
      if (!user) {
        [user] = await db.insert(users).values({ email, name }).returning();
      }

      res.json({ user });
    } catch (error) {
      console.error("Signup error:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // Get upload URL for audio files
  app.post("/api/upload/url", async (req, res) => {
    try {
      const objectStorageService = new ObjectStorageService();
      const uploadURL = await objectStorageService.getObjectEntityUploadURL();
      res.json({ uploadUrl: uploadURL });
    } catch (error) {
      console.error("Upload URL error:", error);
      res.status(500).json({ error: "Failed to generate upload URL" });
    }
  });

  // Import URL (validation only, no content extraction)
  app.post("/api/import/url", async (req, res) => {
    try {
      const { url, projectId } = req.body;

      if (!url) {
        return res.status(400).json({ error: "URL is required" });
      }

      if (!projectId) {
        return res.status(400).json({ error: "Project ID is required" });
      }

      // URL format validation
      let parsedUrl;
      try {
        parsedUrl = new URL(url);
      } catch {
        return res.status(400).json({ error: "Invalid URL format" });
      }

      // Only allow http/https protocols
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        return res.status(400).json({ error: "Only HTTP and HTTPS URLs are allowed" });
      }

      console.log(`Validating URL: ${url}`);

      // Validate URL is accessible with a simple HEAD request
      try {
        const response = await fetch(url, {
          method: 'HEAD',
          headers: {
            'User-Agent': 'ClubHistory-Bot/1.0',
          },
          signal: AbortSignal.timeout(10000) // 10 second timeout
        });

        if (!response.ok) {
          return res.status(400).json({ 
            error: `URL returned ${response.status}: ${response.statusText}` 
          });
        }

        // Get basic metadata
        const contentType = response.headers.get('content-type') || '';
        const isVideoSite = url.includes('youtube.com') || url.includes('youtu.be') || 
                           url.includes('vimeo.com') || url.includes('tiktok.com');
        
        // Determine title from URL if possible
        let title = parsedUrl.pathname.split('/').pop() || parsedUrl.hostname;
        if (title.includes('.')) {
          title = title.split('.')[0]; // Remove file extensions
        }
        title = title.replace(/[-_]/g, ' ').replace(/\b\w/g, l => l.toUpperCase()) || 'Web Article';

        res.json({
          success: true,
          contentType: 'url', // New content type for URLs
          title: title,
          source: parsedUrl.hostname,
          url: url, // Store the raw URL
          metadata: {
            url: url,
            hostname: parsedUrl.hostname,
            contentType: contentType,
            isVideoSite: isVideoSite,
            imported_at: new Date().toISOString()
          }
        });

      } catch (fetchError) {
        console.error('URL validation failed:', fetchError);
        return res.status(400).json({ 
          error: "Could not access this URL. Please check that it's publicly accessible.",
          details: fetchError instanceof Error ? fetchError.message : "Network error"
        });
      }

    } catch (error) {
      console.error("URL import error:", error);
      res.status(500).json({ 
        error: "Failed to validate URL",
        details: error instanceof Error ? error.message : "Unknown error"
      });
    }
  });

  // PUBLIC ROUTES FOR SHAREABLE PROJECTS

  // Get public project info by share ID (no auth required)
  app.get("/api/public/project/:shareId", async (req, res) => {
    try {
      const { shareId } = req.params;

      const [project] = await db
        .select({
          id: bookProjects.id,
          title: bookProjects.title,
          description: bookProjects.description,
          share_id: bookProjects.share_id,
          status: bookProjects.status
        })
        .from(bookProjects)
        .where(eq(bookProjects.share_id, shareId));

      if (!project) {
        return res.status(404).json({ error: "Project not found" });
      }

      if (project.status !== 'active') {
        return res.status(404).json({ error: "Project is not accepting contributions" });
      }

      res.json({ project });
    } catch (error) {
      console.error("Public project fetch error:", error);
      res.status(500).json({ error: "Failed to fetch project" });
    }
  });

  // Submit content to public project (no auth required)
  app.post("/api/public/project/:shareId/submit", async (req, res) => {
    try {
      const { shareId } = req.params;
      const validatedData = insertSubmissionSchema.parse(req.body);
      const { audioFileURL, originalFilename, extractIntent } = req.body;

      if (!validatedData.has_consent) {
        return res.status(400).json({ error: "Consent is required" });
      }

      // Find project by share ID
      const [project] = await db
        .select()
        .from(bookProjects)
        .where(eq(bookProjects.share_id, shareId));

      if (!project) {
        return res.status(404).json({ error: "Project not found" });
      }

      if (project.status !== 'active') {
        return res.status(400).json({ error: "Project is not accepting contributions" });
      }

      // Create anonymous user for public submissions
      const anonymousEmail = `anonymous-${Date.now()}@public.contributor`;
      let [user] = await db.select().from(users).where(eq(users.email, anonymousEmail));
      if (!user) {
        [user] = await db.insert(users).values({ 
          email: anonymousEmail,
          // No password required for public contributors
          name: validatedData.contributor_name 
        }).returning();
      }

      // Handle different content types
      let audioFilePath = '';
      let status = 'uploaded';

      // Only process audio file path if we have an audio file URL
      if (audioFileURL && audioFileURL.trim()) {
        const objectStorageService = new ObjectStorageService();
        audioFilePath = objectStorageService.normalizeObjectEntityPath(audioFileURL);
      }
      
      // If it's text-only content (has extracted_text but no file), mark as transcribed immediately
      if (validatedData.extracted_text && validatedData.extracted_text.trim() && !audioFileURL) {
        status = 'transcribed';
      }
      
      // If it's a URL submission, mark as transcribed immediately (no processing needed)
      if (validatedData.source_type === 'weblink' || validatedData.content_type === 'url') {
        status = 'transcribed';
      }

      const [submission] = await db.insert(submissions).values({
        ...validatedData,
        user_id: user.id,
        book_project_id: project.id,
        audio_file_path: audioFilePath,
        original_filename: originalFilename || '',
        status: status
      }).returning();

      // Stage 1: Create document record for ALL document/image files
      console.log('Stage 1 OCR Workflow - Checking conditions:', {
        extractIntent: extractIntent,
        hasAudioFilePath: !!audioFilePath,
        audioFilePath: audioFilePath,
        contentType: validatedData.content_type,
        submissionId: submission.id,
        submissionTitle: validatedData.title
      });

      if (audioFilePath && (validatedData.content_type === 'document' || validatedData.content_type === 'image')) {
        console.log('Stage 1 OCR Workflow - Creating document record for document/image upload');
        
        const [document] = await db.insert(documents).values({
          submission_id: submission.id,
          title: validatedData.title,
          file_path: audioFilePath, // Object storage path for Google Cloud processing
          extract_intent: !!extractIntent, // Store the original extractIntent flag for OCR processing
          status: 'uploaded'
        }).returning();

        console.log('Stage 1 OCR Workflow - Document record created successfully:', {
          documentId: document.id,
          submissionId: submission.id,
          extractIntent: !!extractIntent,
          contentType: validatedData.content_type,
          filePath: audioFilePath
        });
      } else {
        console.log('Stage 1 OCR Workflow - Skipping document creation. Conditions not met:', {
          extractIntentValue: extractIntent,
          filePathMet: !!audioFilePath,
          contentTypeMet: validatedData.content_type === 'document' || validatedData.content_type === 'image',
          contentType: validatedData.content_type
        });
      }

      res.json({ 
        submission: {
          id: submission.id,
          title: submission.title,
          status: submission.status,
          created_at: submission.created_at
        },
        message: "Your contribution has been successfully submitted!"
      });
    } catch (error) {
      console.error("Public submission error:", error);
      res.status(500).json({ error: "Failed to submit contribution" });
    }
  });

  // Create a new submission
  app.post("/api/submissions", async (req, res) => {
    try {
      const validatedData = insertSubmissionSchema.parse(req.body);
      const { userEmail, audioFileURL, originalFilename } = req.body;
      
      if (!validatedData.has_consent) {
        return res.status(400).json({ error: "Consent is required" });
      }

      if (!userEmail) {
        return res.status(400).json({ error: "User email is required" });
      }

      // Get or create user
      let [user] = await db.select().from(users).where(eq(users.email, userEmail));
      if (!user) {
        [user] = await db.insert(users).values({ email: userEmail }).returning();
      }

      // Normalize the audio file path for object storage
      const objectStorageService = new ObjectStorageService();
      const audioFilePath = objectStorageService.normalizeObjectEntityPath(audioFileURL);

      // Determine initial status based on content type
      let initialStatus = 'uploaded';
      
      // If it's text-only content (has extracted_text but no file), mark as transcribed immediately
      if (validatedData.extracted_text && validatedData.extracted_text.trim() && !audioFileURL) {
        initialStatus = 'transcribed';
      }
      
      // If it's a URL submission, mark as transcribed immediately (no processing needed)
      if (validatedData.source_type === 'weblink' || validatedData.content_type === 'url') {
        initialStatus = 'transcribed';
      }

      const [submission] = await db.insert(submissions).values({
        ...validatedData,
        user_id: user.id,
        audio_file_path: audioFilePath,
        original_filename: originalFilename, // Store original filename
        status: initialStatus
      }).returning();

      // Create document record for document/image uploads in private submission endpoint
      const { extractIntent } = req.body;
      if (audioFilePath && (validatedData.content_type === 'document' || validatedData.content_type === 'image')) {
        console.log('Private submission - Creating document record for document/image upload:', {
          submissionId: submission.id,
          contentType: validatedData.content_type,
          filePath: audioFilePath,
          extractIntent: !!extractIntent
        });
        
        const [document] = await db.insert(documents).values({
          submission_id: submission.id,
          title: validatedData.title,
          file_path: audioFilePath,
          extract_intent: !!extractIntent, // Store the original extractIntent flag for OCR processing
          status: 'uploaded'
        }).returning();

        console.log('Private submission - Document record created successfully:', {
          documentId: document.id,
          submissionId: submission.id
        });
      }

      res.json({ submission });
    } catch (error) {
      console.error("Submission creation error:", error);
      res.status(500).json({ error: "Failed to create submission" });
    }
  });

  // Get all submissions for status tracking (admin only)
  app.get("/api/submissions", async (req, res) => {
    try {
      const { project_id } = req.query;
      
      let query = db.select().from(submissions);
      
      // Filter by project if specified
      if (project_id) {
        query = query.where(eq(submissions.book_project_id, project_id as string));
      }
      
      const allSubmissions = await query.orderBy(desc(submissions.created_at));

      res.json({ submissions: allSubmissions });
    } catch (error) {
      console.error("Submissions fetch error:", error);
      res.status(500).json({ error: "Failed to fetch submissions" });
    }
  });

  // Get chapters filtered by project
  app.get("/api/chapters", async (req, res) => {
    try {
      const { project_id } = req.query;
      
      let query = db.select().from(chapters);
      
      // Filter by project if specified  
      if (project_id) {
        query = query.where(eq(chapters.book_project_id, project_id as string));
      }
      
      const allChapters = await query.orderBy(desc(chapters.updated_at));

      res.json({ chapters: allChapters });
    } catch (error) {
      console.error("Chapters fetch error:", error);
      res.status(500).json({ error: "Failed to fetch chapters" });
    }
  });

  // REMOVED: Unprotected deletion route that caused security issues and foreign key violations
  // Proper hierarchical deletion with authentication is implemented later in the file

  // Moderate submission (approve/reject/flag)
  app.post("/api/submissions/:id/moderate", async (req, res) => {
    try {
      const { id } = req.params;
      const { action, notes } = req.body; // action: 'approve', 'reject', 'flag'

      if (!['approve', 'reject', 'flag'].includes(action)) {
        return res.status(400).json({ error: 'Invalid moderation action' });
      }

      const moderationStatus = action === 'approve' ? 'approved' : 
                              action === 'reject' ? 'rejected' : 'flagged';

      // Update moderation status (don't set moderated_by to avoid foreign key constraint)
      const [updatedSubmission] = await db
        .update(submissions)
        .set({
          moderation_status: moderationStatus,
          moderation_notes: notes || null,
          moderated_at: new Date(),
          updated_at: new Date(),
        })
        .where(eq(submissions.id, id))
        .returning();

      if (!updatedSubmission) {
        return res.status(404).json({ error: 'Submission not found' });
      }

      res.json({ 
        message: `Submission ${action}d successfully`,
        submission: updatedSubmission 
      });
    } catch (error) {
      console.error('Error moderating submission:', error);
      res.status(500).json({ error: 'Failed to moderate submission' });
    }
  });

  // Get a specific submission with its chapter draft
  app.get("/api/submissions/:id", async (req, res) => {
    try {
      const [submission] = await db.select()
        .from(submissions)
        .where(eq(submissions.id, req.params.id));

      if (!submission) {
        return res.status(404).json({ error: "Submission not found" });
      }

      // Get comments for this submission
      const submissionComments = await db.select()
        .from(comments)
        .where(eq(comments.submission_id, submission.id))
        .orderBy(desc(comments.created_at));

      res.json({ 
        submission,
        comments: submissionComments
      });
    } catch (error) {
      console.error("Submission fetch error:", error);
      res.status(500).json({ error: "Failed to fetch submission" });
    }
  });

  // Add a comment to a submission
  app.post("/api/submissions/:id/comments", async (req, res) => {
    try {
      const validatedData = insertCommentSchema.parse(req.body);
      const { userEmail } = req.body;

      if (!userEmail) {
        return res.status(400).json({ error: "User email is required" });
      }

      // Get or create user
      let [user] = await db.select().from(users).where(eq(users.email, userEmail));
      if (!user) {
        [user] = await db.insert(users).values({ email: userEmail }).returning();
      }

      const [comment] = await db.insert(comments).values({
        ...validatedData,
        submission_id: req.params.id,
        user_id: user.id
      }).returning();

      res.json({ comment });
    } catch (error) {
      console.error("Comment creation error:", error);
      res.status(500).json({ error: "Failed to create comment" });
    }
  });

  // Get download URL for a submission's audio file
  app.get("/api/submissions/:id/download-url", async (req, res) => {
    try {
      const [submission] = await db
        .select()
        .from(submissions)
        .where(eq(submissions.id, req.params.id));

      if (!submission) {
        return res.status(404).json({ error: "Submission not found" });
      }

      if (!submission.audio_file_path) {
        return res.status(404).json({ error: "No audio file found for this submission" });
      }

      // Create download URL pointing to our objects endpoint
      const downloadUrl = `/objects/${submission.audio_file_path.replace('/objects/', '')}`;
      
      res.json({ 
        downloadUrl, 
        filename: submission.original_filename || 'audio-file.mp3',
        title: submission.title 
      });
    } catch (error) {
      console.error("Error getting download URL:", error);
      res.status(500).json({ error: "Failed to get download URL" });
    }
  });

  // Serve private objects (audio files, etc.)
  app.get("/objects/:objectPath(*)", async (req, res) => {
    const objectStorageService = new ObjectStorageService();
    try {
      const objectFile = await objectStorageService.getObjectEntityFile(req.path);
      objectStorageService.downloadObject(objectFile, res);
    } catch (error) {
      console.error("Error serving object:", error);
      res.status(404).json({ error: "Object not found" });
    }
  });

  // Book project routes
  app.get("/api/book-projects", async (req, res) => {
    try {
      const projects = await bookProjectService.getAllProjects();
      
      // Add stats to each project
      const projectsWithStats = await Promise.all(
        projects.map(async (project) => {
          const stats = await bookProjectService.getProjectStats(project.id);
          return { ...project, stats };
        })
      );
      
      res.json({ projects: projectsWithStats });
    } catch (error) {
      console.error('Error fetching book projects:', error);
      res.status(500).json({ error: 'Failed to fetch book projects' });
    }
  });

  app.post("/api/book-projects", async (req, res) => {
    try {
      const data = insertBookProjectSchema.parse(req.body);
      let userId = req.headers['user-id'] as string;
      
      // If no user-id provided, get the first available user or create a default one
      if (!userId) {
        const existingUsers = await db.select().from(users).limit(1);
        if (existingUsers.length > 0) {
          userId = existingUsers[0].id;
        } else {
          // Create a default user if none exists
          const [defaultUser] = await db.insert(users).values({
            email: 'admin@herobooks.local',
            name: 'System Admin'
          }).returning();
          userId = defaultUser.id;
        }
      }
      

      
      const project = await bookProjectService.createProject(data, userId);
      res.status(201).json({ project });
    } catch (error) {
      console.error('Error creating book project:', error);
      res.status(500).json({ error: 'Failed to create book project' });
    }
  });

  app.get("/api/book-projects/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const project = await bookProjectService.getProjectById(id);
      
      if (!project) {
        return res.status(404).json({ error: 'Book project not found' });
      }

      const stats = await bookProjectService.getProjectStats(id);
      res.json({ project, stats });
    } catch (error) {
      console.error('Error fetching book project:', error);
      res.status(500).json({ error: 'Failed to fetch book project' });
    }
  });

  // Get project by share_id for club entry
  app.get("/api/book-projects/by-share-id/:shareId", async (req, res) => {
    try {
      const { shareId } = req.params;
      const [project] = await db.select()
        .from(bookProjects)
        .where(eq(bookProjects.share_id, shareId));
      
      if (!project) {
        return res.status(404).json({ error: 'Club not found' });
      }
      
      res.json({ project });
    } catch (error) {
      console.error('Error fetching project by share_id:', error);
      res.status(500).json({ error: 'Failed to fetch club' });
    }
  });

  // Verify club admin password
  app.post("/api/book-projects/verify-admin-password", async (req, res) => {
    try {
      const { share_id, password } = req.body;
      
      if (!share_id || !password) {
        return res.status(400).json({ error: "Share ID and password are required" });
      }
      
      const [project] = await db.select()
        .from(bookProjects)
        .where(eq(bookProjects.share_id, share_id));
      
      if (!project) {
        return res.status(404).json({ error: "Project not found" });
      }
      
      if (project.admin_password === password) {
        // Set admin session for OCR operations
        req.session.isAdmin = true;
        req.session.adminAuthTime = Date.now();
        res.json({ success: true });
      } else {
        res.status(401).json({ error: "Invalid password" });
      }
    } catch (error) {
      console.error("Error verifying admin password:", error);
      res.status(500).json({ error: "Failed to verify password" });
    }
  });

  // Update club admin password (Hero Books admin only)
  app.put("/api/book-projects/:id/admin-password", async (req, res) => {
    try {
      const { id } = req.params;
      const { admin_password } = req.body;
      
      if (!admin_password) {
        return res.status(400).json({ error: "New password is required" });
      }
      
      const [updatedProject] = await db.update(bookProjects)
        .set({ 
          admin_password,
          updated_at: new Date()
        })
        .where(eq(bookProjects.id, id))
        .returning();
      
      if (!updatedProject) {
        return res.status(404).json({ error: "Project not found" });
      }
      
      res.json({ 
        success: true, 
        message: "Admin password updated successfully",
        admin_password: updatedProject.admin_password
      });
    } catch (error) {
      console.error("Error updating admin password:", error);
      res.status(500).json({ error: "Failed to update admin password" });
    }
  });

  app.put("/api/book-projects/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const data = insertBookProjectSchema.partial().parse(req.body);
      
      const project = await bookProjectService.updateProject(id, data);
      
      if (!project) {
        return res.status(404).json({ error: 'Book project not found' });
      }

      res.json({ project });
    } catch (error) {
      console.error('Error updating book project:', error);
      res.status(500).json({ error: 'Failed to update book project' });
    }
  });

  app.delete("/api/book-projects/:id", async (req, res) => {
    try {
      const { id } = req.params;
      await bookProjectService.deleteProject(id);
      res.json({ message: 'Book project deleted successfully' });
    } catch (error) {
      console.error('Error deleting book project:', error);
      res.status(500).json({ error: 'Failed to delete book project' });
    }
  });

  // Stage 2 API: Get documents waiting for section selection
  app.get("/api/documents/pending-selection", async (req, res) => {
    try {
      const pendingDocuments = await db
        .select({
          id: documents.id,
          title: documents.title,
          file_path: documents.file_path,
          status: documents.status,
          submission_id: documents.submission_id,
          created_at: documents.created_at
        })
        .from(documents)
        .where(and(
          eq(documents.extract_intent, true),
          inArray(documents.status, ['uploaded', 'analyzed'])
        ))
        .orderBy(desc(documents.created_at));

      res.json({ documents: pendingDocuments });
    } catch (error) {
      console.error('Error fetching pending documents:', error);
      res.status(500).json({ error: 'Failed to fetch pending documents' });
    }
  });

  // Stage 2 API: Analyze document layout and save sections
  app.post("/api/documents/:id/analyze-layout", async (req, res) => {
    try {
      const { id } = req.params;
      
      // Get document from database
      const [document] = await db.select().from(documents).where(eq(documents.id, id));
      if (!document) {
        return res.status(404).json({ error: 'Document not found' });
      }

      // Cost control: Check if we can process OCR for this document
      if (!canProcessOCR(document.id)) {
        return res.status(429).json({ 
          error: 'OCR processing limit exceeded for this document. Please contact support.' 
        });
      }

      // Idempotency: Check for existing pages/sections and clean them up
      const existingPages = await db.select().from(pages).where(eq(pages.doc_id, id));
      if (existingPages.length > 0) {
        // Delete existing sections first (foreign key constraint)
        await db.delete(sections).where(eq(sections.doc_id, id));
        // Then delete existing pages  
        await db.delete(pages).where(eq(pages.doc_id, id));
        console.log(`Cleaned up ${existingPages.length} existing pages for document ${id}`);
      }

      // Download file from object storage
      const objectStorageService = new ObjectStorageService();
      const fileBuffer = await objectStorageService.downloadFileAsBuffer(document.file_path);
      
      // Determine MIME type from file path
      const mimeType = document.file_path.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg';
      
      // Track OCR usage before processing
      trackOCRUsage(document.id, 1);
      
      // Analyze document layout using Google Cloud
      const layoutSections = await analyzeDocumentLayout(fileBuffer, mimeType);
      
      // Create a page record (assuming single page for now)
      const [page] = await db.insert(pages).values({
        doc_id: document.id,
        page_num: 1,
        width: 2000, // Standard width from PDF conversion
        height: 2800, // Standard height from PDF conversion
        thumb_url: `/api/documents/${document.id}/image`
      }).returning();

      // Save layout sections to database
      const sectionsData = layoutSections.map(section => ({
        doc_id: document.id,
        page_id: page.id,
        bbox: JSON.stringify(section.bbox),
        preview_text: section.text.substring(0, 200), // First 200 chars for preview
        section_type: section.type,
        selected: false // Default to not selected
      }));

      // Only insert if there are sections to save
      const savedSections = sectionsData.length > 0 
        ? await db.insert(sections).values(sectionsData).returning()
        : [];

      // Update document status to indicate analysis is complete
      await db.update(documents)
        .set({ 
          status: 'analyzed',
          updated_at: new Date()
        })
        .where(eq(documents.id, document.id));

      res.json({ 
        message: 'Document layout analyzed successfully',
        sections: savedSections.length,
        page,
        documentId: document.id
      });
    } catch (error) {
      console.error('Error analyzing document layout:', error);
      res.status(500).json({ error: 'Failed to analyze document layout' });
    }
  });

  // Stage 2 API: Get document with sections for selection interface
  app.get("/api/documents/:id/sections", async (req, res) => {
    try {
      const { id } = req.params;
      
      // Get document with its pages and sections
      const [document] = await db.select().from(documents).where(eq(documents.id, id));
      if (!document) {
        return res.status(404).json({ error: 'Document not found' });
      }

      const documentPages = await db.select().from(pages).where(eq(pages.doc_id, id));
      const documentSections = await db.select().from(sections).where(eq(sections.doc_id, id));

      res.json({
        document,
        pages: documentPages,
        sections: documentSections.map(section => ({
          ...section,
          bbox: JSON.parse(section.bbox) // Parse JSON bbox back to object
        }))
      });
    } catch (error) {
      console.error('Error fetching document sections:', error);
      res.status(500).json({ error: 'Failed to fetch document sections' });
    }
  });

  // Stage 2 API: Update section selection
  app.put("/api/sections/:id/select", async (req, res) => {
    try {
      const { id } = req.params;
      const { selected } = req.body;
      
      const [updatedSection] = await db.update(sections)
        .set({ selected })
        .where(eq(sections.id, id))
        .returning();

      if (!updatedSection) {
        return res.status(404).json({ error: 'Section not found' });
      }

      res.json({ section: updatedSection });
    } catch (error) {
      console.error('Error updating section selection:', error);
      res.status(500).json({ error: 'Failed to update section selection' });
    }
  });

  // Stage 2 API: Get document image for PDF viewer
  app.get("/api/documents/:id/image", async (req, res) => {
    try {
      const { id } = req.params;
      
      // Get document from database  
      const [document] = await db.select().from(documents).where(eq(documents.id, id));
      if (!document) {
        return res.status(404).json({ error: 'Document not found' });
      }

      // Download and convert file to image
      const objectStorageService = new ObjectStorageService();
      const fileBuffer = await objectStorageService.downloadFileAsBuffer(document.file_path);
      
      let imageBuffer: Buffer;
      if (document.file_path.toLowerCase().endsWith('.pdf')) {
        // Convert PDF to image using the same function as Google Cloud service
        imageBuffer = await convertPdfToImage(fileBuffer);
        res.set('Content-Type', 'image/png');
      } else {
        // Return image as-is
        imageBuffer = fileBuffer;
        res.set('Content-Type', 'image/jpeg');
      }
      
      res.send(imageBuffer);
    } catch (error) {
      console.error('Error serving document image:', error);
      res.status(500).json({ error: 'Failed to serve document image' });
    }
  });

  // Stage 3 API: Process selected sections with OCR
  app.post("/api/documents/:id/process-sections", requireAdminAuth, async (req, res) => {
    try {
      const { id } = req.params;
      
      // Get document from database
      const [document] = await db.select().from(documents).where(eq(documents.id, id));
      if (!document) {
        return res.status(404).json({ error: 'Document not found' });
      }

      // We'll check per-section OCR limits during processing

      // Get selected sections for this document
      const selectedSections = await db
        .select()
        .from(sections)
        .where(and(
          eq(sections.doc_id, document.id),
          eq(sections.selected, true)
        ));

      if (selectedSections.length === 0) {
        return res.status(400).json({ error: 'No sections selected for OCR processing' });
      }

      // Download document file
      const objectStorageService = new ObjectStorageService();
      const fileBuffer = await objectStorageService.downloadFileAsBuffer(document.file_path);
      const mimeType = document.file_path.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg';

      // Process each selected section
      const results = [];
      let totalTokensUsed = 0;

      // Group sections by page for efficient processing
      const sectionsByPage = new Map<string, typeof selectedSections>();
      for (const section of selectedSections) {
        const pageId = section.page_id;
        if (!sectionsByPage.has(pageId)) {
          sectionsByPage.set(pageId, []);
        }
        sectionsByPage.get(pageId)!.push(section);
      }

      // Get page information for proper rendering
      const pageIds = Array.from(sectionsByPage.keys());
      const pagesData = await db
        .select()
        .from(pages)
        .where(inArray(pages.id, pageIds));
      
      const pageMap = new Map(pagesData.map(p => [p.id, p]));

      for (const [pageId, sectionsOnPage] of sectionsByPage) {
        const pageData = pageMap.get(pageId);
        if (!pageData) {
          console.error(`Stage 3 OCR - Page data not found for page ${pageId}`);
          continue;
        }

        try {
          // Convert the specific page to image
          let pageImageBuffer: Buffer;
          if (mimeType === 'application/pdf') {
            pageImageBuffer = await convertPdfPageToImage(fileBuffer, pageData.page_num);
          } else {
            pageImageBuffer = fileBuffer;
          }

          // Process each section on this page
          for (const section of sectionsOnPage) {
            try {
              // Check per-section OCR limits
              const canProcessSection = canProcessOCR(`${document.id}-section-${section.id}`);
              if (!canProcessSection) {
                console.log(`Stage 3 OCR - Skipping section ${section.id} due to usage limits`);
                results.push({
                  sectionId: section.id,
                  error: 'OCR usage limit exceeded for this section',
                  text: '',
                  confidence: 0,
                  tokensUsed: 0
                });
                continue;
              }

              console.log(`Stage 3 OCR - Processing section ${section.id} on page ${pageData.page_num} (${section.section_type})`);
              
              // Parse bbox from JSON and scale coordinates
              const bbox = JSON.parse(section.bbox);
              
              // Scale bbox coordinates from Stage 2 analysis dimensions to rendered image dimensions
              // Stage 2 analysis uses original PDF dimensions, but our rendered image has fixed dimensions
              const originalDimensions = {
                width: pageData.width || 2000,  // Original PDF page width
                height: pageData.height || 2800  // Original PDF page height
              };
              
              const renderedDimensions = {
                width: 2000,   // Our pdf2pic render width
                height: 2800   // Our pdf2pic render height
              };
              
              const scaledBbox = scaleBbox(bbox, originalDimensions, renderedDimensions);
              
              // Crop the section from the page image
              const croppedImage = await cropImageRegion(pageImageBuffer, scaledBbox);
              
              // Extract text from the cropped region using Google Cloud Vision OCR
              const ocrResult = await extractTextFromRegion(croppedImage);
              
              // Estimate tokens used (rough calculation)
              const tokensUsed = Math.ceil(ocrResult.text.length / 4);
              totalTokensUsed += tokensUsed;
              
              // Track per-section usage
              trackOCRUsage(`${document.id}-section-${section.id}`, tokensUsed);
              
              // Store extraction result in database with confidence as number
              const [extraction] = await db.insert(extractions).values({
                section_id: section.id,
                ocr_provider: 'gcloud-vision',
                text: ocrResult.text,
                confidence: Math.round(ocrResult.confidence * 100).toString(), // Store as percentage string for now
                tokens_used: tokensUsed
              }).returning();

              results.push({
                sectionId: section.id,
                extractionId: extraction.id,
                text: ocrResult.text,
                confidence: ocrResult.confidence,
                tokensUsed,
                pageNum: pageData.page_num
              });

              console.log(`Stage 3 OCR - Section ${section.id}: ${ocrResult.text.length} chars, confidence: ${Math.round(ocrResult.confidence * 100)}%`);
              
            } catch (sectionError) {
              console.error(`Stage 3 OCR - Error processing section ${section.id}:`, sectionError);
              results.push({
                sectionId: section.id,
                error: sectionError instanceof Error ? sectionError.message : 'Unknown error',
                text: '',
                confidence: 0,
                tokensUsed: 0,
                pageNum: pageData.page_num
              });
            }
          }
        } catch (pageError) {
          console.error(`Stage 3 OCR - Error processing page ${pageData.page_num}:`, pageError);
          // Mark all sections on this page as failed
          for (const section of sectionsOnPage) {
            results.push({
              sectionId: section.id,
              error: `Page processing failed: ${pageError instanceof Error ? pageError.message : 'Unknown error'}`,
              text: '',
              confidence: 0,
              tokensUsed: 0,
              pageNum: pageData.page_num
            });
          }
        }
      }

      // Track overall document OCR usage
      trackOCRUsage(document.id, totalTokensUsed);

      // Only update document status to 'processed' if at least one section succeeded
      const successfulResults = results.filter(r => !r.error);
      const newStatus = successfulResults.length > 0 ? 'processed' : 'error';
      
      await db.update(documents)
        .set({ 
          status: newStatus,
          updated_at: new Date()
        })
        .where(eq(documents.id, document.id));

      const successCount = results.filter(r => !r.error).length;
      console.log(`Stage 3 OCR - Completed processing ${selectedSections.length} sections (${successCount} successful), total tokens: ${totalTokensUsed}`);

      res.json({
        message: successCount > 0 ? 
          `Successfully processed ${successCount}/${selectedSections.length} sections with OCR` :
          `Failed to process any of ${selectedSections.length} sections`,
        results,
        totalTokensUsed,
        documentId: document.id,
        successCount,
        totalSections: selectedSections.length
      });

    } catch (error) {
      console.error('Stage 3 OCR - Error processing sections:', error);
      res.status(500).json({ error: 'Failed to process selected sections' });
    }
  });

  // Simplified Full-Document OCR API: Process entire document (up to 20 pages)
  app.post("/api/documents/:id/ocr-full", requireAdminAuth, async (req, res) => {
    try {
      const { id } = req.params;
      
      // Get document from database
      const [document] = await db.select().from(documents).where(eq(documents.id, id));
      if (!document) {
        return res.status(404).json({ error: 'Document not found' });
      }

      // Cost control: Check if we can process OCR for this document
      if (!canProcessOCR(document.id, 25)) { // Allow higher limit for full-document processing
        return res.status(429).json({ 
          error: 'OCR processing limit exceeded for this document. Please contact support.' 
        });
      }

      // Download document file
      const objectStorageService = new ObjectStorageService();
      const fileBuffer = await objectStorageService.downloadFileAsBuffer(document.file_path);
      
      // Detect file type by checking magic bytes instead of filename
      const isPDF = fileBuffer.length > 4 && fileBuffer.toString('ascii', 0, 4) === '%PDF';
      const mimeType = isPDF ? 'application/pdf' : 'image/jpeg';
      
      console.log(`Full-Document OCR - File type detection: ${isPDF ? 'PDF' : 'Image'} (buffer size: ${fileBuffer.length} bytes)`);

      let totalPages = 1;
      let results = [];
      let totalTokensUsed = 0;

      if (mimeType === 'application/pdf') {
        console.log(`Hybrid PDF Processing - Starting analysis for document ${id}`);
        
        // Step 1: Attempt direct text extraction first
        const textExtractionResult = await pdfTextExtractionService.extractTextFromPDF(fileBuffer);
        console.log(`Hybrid PDF Processing - Text extraction result: success=${textExtractionResult.success}, text-based=${textExtractionResult.isTextBased}, ${textExtractionResult.wordCount} words`);
        
        totalPages = textExtractionResult.pageCount;
        
        // Enforce 20-page limit
        if (totalPages > 20) {
          return res.status(400).json({ 
            error: `Document has ${totalPages} pages. Full-document processing is limited to 20 pages maximum. Please use the section-based processing for larger documents.`
          });
        }
        
        if (textExtractionResult.success && textExtractionResult.isTextBased) {
          // Success: Use extracted text directly (much faster and cheaper)
          console.log(`Hybrid PDF Processing - Using text extraction (${textExtractionResult.extractionTime}ms)`);
          
          const pageResults = await pdfTextExtractionService.extractTextByPages(fileBuffer);
          
          for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
            const pageData = pageResults.pages[pageNum - 1] || { text: '', wordCount: 0 };
            
            // Minimal token usage for text extraction (much lower cost)
            const tokensUsed = Math.max(1, Math.ceil(pageData.text.length / 100)); // Much lower token count
            totalTokensUsed += tokensUsed;
            
            // Track usage with text extraction identifier
            trackOCRUsage(`${document.id}-text-extract-${pageNum}`, tokensUsed);
            
            // Store extraction result in database
            const [extraction] = await db.insert(extractions).values({
              section_id: null,
              doc_id: document.id,
              page_number: pageNum,
              ocr_provider: 'pdf-text-extraction', // New provider type
              text: pageData.text,
              confidence: textExtractionResult.confidence === 'high' ? '95' : 
                         textExtractionResult.confidence === 'medium' ? '75' : '50',
              tokens_used: tokensUsed,
              extraction_type: 'text_extraction'
            }).returning();

            results.push({
              pageNumber: pageNum,
              extractionId: extraction.id,
              text: pageData.text,
              confidence: textExtractionResult.confidence === 'high' ? 0.95 : 
                         textExtractionResult.confidence === 'medium' ? 0.75 : 0.50,
              tokensUsed,
              wordCount: pageData.wordCount,
              method: 'text_extraction'
            });
          }
          
          console.log(`Hybrid PDF Processing - Text extraction completed: ${totalPages} pages, ${totalTokensUsed} tokens, ${textExtractionResult.wordCount} total words`);
          
        } else {
          // Fallback: Use OCR for scanned/image-based PDFs
          console.log(`Hybrid PDF Processing - Falling back to OCR processing`);
          
          try {
            const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
            const loadingTask = pdfjsLib.getDocument({ 
              data: new Uint8Array(fileBuffer),
              useSystemFonts: true,
              useWorkerFetch: false,
              isEvalSupported: false,
              disableFontFace: true
            });
            const pdf = await loadingTask.promise;
            totalPages = pdf.numPages;

            console.log(`Hybrid PDF Processing - OCR processing ${totalPages} pages for document ${id}`);

            // Process each page with OCR
            for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
              try {
                console.log(`Hybrid PDF Processing - OCR page ${pageNum}/${totalPages}`);
                
                // Convert specific page to image
                const pageImageBuffer = await convertPdfPageToImage(fileBuffer, pageNum);
                
                // Extract text from entire page using Google Cloud Vision OCR
                const ocrResult = await extractTextFromRegion(pageImageBuffer);
                
                // Standard OCR token calculation (higher cost)
                const tokensUsed = Math.ceil(ocrResult.text.length / 4);
                totalTokensUsed += tokensUsed;
                
                // Track per-page usage
                trackOCRUsage(`${document.id}-ocr-page-${pageNum}`, tokensUsed);
                
                // Store extraction result in database
                const [extraction] = await db.insert(extractions).values({
                  section_id: null,
                  doc_id: document.id,
                  page_number: pageNum,
                  ocr_provider: 'gcloud-vision-full',
                  text: ocrResult.text,
                  confidence: Math.round(ocrResult.confidence * 100).toString(),
                  tokens_used: tokensUsed,
                  extraction_type: 'ocr_full'
                }).returning();

                results.push({
                  pageNumber: pageNum,
                  extractionId: extraction.id,
                  text: ocrResult.text,
                  confidence: ocrResult.confidence,
                  tokensUsed,
                  wordCount: ocrResult.text.split(/\s+/).filter(word => word.length > 0).length,
                  method: 'ocr_processing'
                });

                console.log(`Hybrid PDF Processing - OCR Page ${pageNum}: ${ocrResult.text.length} chars, confidence: ${Math.round(ocrResult.confidence * 100)}%, tokens: ${tokensUsed}`);
                
              } catch (pageError) {
                console.error(`Hybrid PDF Processing - Error OCR processing page ${pageNum}:`, pageError);
                
                // Store error record
                const [errorExtraction] = await db.insert(extractions).values({
                  section_id: null,
                  doc_id: document.id,
                  page_number: pageNum,
                  ocr_provider: 'gcloud-vision-full',
                  text: `Error processing page: ${pageError instanceof Error ? pageError.message : 'Unknown error'}`,
                  confidence: '0',
                  tokens_used: 0,
                  extraction_type: 'ocr_full'
                }).returning();

                results.push({
                  pageNumber: pageNum,
                  extractionId: errorExtraction.id,
                  text: '',
                  confidence: 0,
                  tokensUsed: 0,
                  wordCount: 0,
                  method: 'ocr_processing',
                  error: pageError instanceof Error ? pageError.message : 'Unknown error'
                });
              }
            }
          } catch (pdfError) {
            console.error('Hybrid PDF Processing - Error in OCR fallback:', pdfError);
            return res.status(500).json({ error: 'Failed to process PDF document with both text extraction and OCR' });
          }
        }
      } else {
        // For single images, process directly
        console.log(`Full-Document OCR - Processing single image for document ${id}`);
        
        try {
          const ocrResult = await extractTextFromRegion(fileBuffer);
          const tokensUsed = Math.ceil(ocrResult.text.length / 4);
          totalTokensUsed += tokensUsed;
          
          trackOCRUsage(`${document.id}-full-image`, tokensUsed);
          
          const [extraction] = await db.insert(extractions).values({
            section_id: null,
            doc_id: document.id,
            page_number: 1,
            ocr_provider: 'gcloud-vision-full',
            text: ocrResult.text,
            confidence: Math.round(ocrResult.confidence * 100).toString(),
            tokens_used: tokensUsed,
            extraction_type: 'ocr_full'
          }).returning();

          results.push({
            pageNumber: 1,
            extractionId: extraction.id,
            text: ocrResult.text,
            confidence: ocrResult.confidence,
            tokensUsed,
            wordCount: ocrResult.text.split(/\s+/).filter(word => word.length > 0).length,
            method: 'ocr_processing'
          });

          console.log(`Full-Document OCR - Image: ${ocrResult.text.length} chars, confidence: ${Math.round(ocrResult.confidence * 100)}%`);
          
        } catch (imageError) {
          console.error('Full-Document OCR - Error processing image:', imageError);
          return res.status(500).json({ error: 'Failed to process image document' });
        }
      }

      // Update document usage tracking
      trackOCRUsage(document.id, totalTokensUsed);

      // Update document status to 'processed'
      await db.update(documents)
        .set({ 
          status: 'processed',
          updated_at: new Date()
        })
        .where(eq(documents.id, document.id));

      const successCount = results.filter(r => !r.error).length;
      const totalWords = results.reduce((sum, r) => sum + (r.wordCount || 0), 0);
      const avgConfidence = results.filter(r => !r.error).reduce((sum, r) => sum + r.confidence, 0) / Math.max(successCount, 1);
      
      // Determine processing method statistics
      const textExtractionPages = results.filter(r => r.method === 'text_extraction').length;
      const ocrPages = results.filter(r => r.method === 'ocr_processing').length;
      const processingMethod = textExtractionPages > 0 ? 
        (ocrPages > 0 ? 'hybrid' : 'text_extraction') : 
        'ocr_processing';
      
      console.log(`Hybrid PDF Processing - Completed processing ${totalPages} pages (${successCount} successful), method: ${processingMethod}, tokens: ${totalTokensUsed}, words: ${totalWords}`);

      res.json({
        message: successCount > 0 ? 
          `Successfully extracted text from ${successCount}/${totalPages} pages using ${processingMethod} method` :
          `Failed to extract text from ${totalPages} pages`,
        results,
        summary: {
          totalPages,
          successfulPages: successCount,
          failedPages: totalPages - successCount,
          totalTokensUsed,
          totalWords,
          averageConfidence: Math.round(avgConfidence * 100),
          processingType: 'hybrid_document', // Updated to indicate hybrid capability
          processingMethod, // 'text_extraction', 'ocr_processing', or 'hybrid'
          textExtractionPages,
          ocrPages,
          costEfficiency: textExtractionPages > 0 ? 
            `${Math.round((textExtractionPages / totalPages) * 100)}% cost reduction through text extraction` : 
            'Standard OCR processing costs',
          documentId: document.id
        }
      });

    } catch (error) {
      console.error('Hybrid PDF Processing - Error processing document:', error);
      res.status(500).json({ error: 'Failed to process document with hybrid text extraction and OCR' });
    }
  });

  // Fix photo submissions stuck in error status
  app.post("/api/fix-photo-errors", async (req, res) => {
    try {
      const updatedSubmissions = await db
        .update(submissions)
        .set({ 
          status: 'uploaded',
          updated_at: new Date()
        })
        .where(eq(submissions.status, 'error'))
        .returning();

      res.json({ 
        message: `Fixed ${updatedSubmissions.length} error submissions - they will be reprocessed`,
        fixedCount: updatedSubmissions.length
      });
    } catch (error) {
      console.error('Error fixing photo submissions:', error);
      res.status(500).json({ error: 'Failed to fix photo submissions' });
    }
  });

  // Test endpoint to reset the new submission for testing
  app.post("/api/test/reset-latest-submission", async (req, res) => {
    try {
      const [updatedSubmission] = await db
        .update(submissions)
        .set({ 
          status: 'uploaded',
          extracted_text: null,
          updated_at: new Date()
        })
        .where(eq(submissions.id, '93126a34-b3d0-4697-b66e-41035e2ab8da'))
        .returning();

      res.json({ 
        message: 'Reset latest submission for testing transcription fix',
        submission: updatedSubmission
      });
    } catch (error) {
      console.error('Error resetting test submission:', error);
      res.status(500).json({ error: 'Failed to reset test submission' });
    }
  });

  // DRAFTS API ENDPOINTS
  
  // Get all drafts (with optional project filter)
  app.get("/api/drafts", async (req, res) => {
    try {
      const { project } = req.query;
      
      let allDrafts;
      if (project) {
        allDrafts = await db.select()
          .from(chapters)
          .where(eq(chapters.book_project_id, project as string))
          .orderBy(desc(chapters.created_at));
      } else {
        allDrafts = await db.select()
          .from(chapters)
          .orderBy(desc(chapters.created_at));
      }
      
      res.json({ drafts: allDrafts });
    } catch (error) {
      console.error("Drafts fetch error:", error);
      res.status(500).json({ error: "Failed to fetch drafts" });
    }
  });

  // Generate new draft using Anthropic
  app.post("/api/drafts/generate", async (req, res) => {
    try {
      const { transcriptIds, prompt, projectId, title, targetLength, writingStyle, tone } = req.body;
      console.log('Draft generation request:', { transcriptIds, prompt: prompt?.substring(0, 100), projectId, title, targetLength, writingStyle, tone });

      if (!transcriptIds || !Array.isArray(transcriptIds) || transcriptIds.length === 0) {
        return res.status(400).json({ error: "No transcript IDs provided" });
      }

      if (!projectId) {
        return res.status(400).json({ error: "Project ID is required" });
      }

      // Check if Anthropic API key is available
      if (!process.env.ANTHROPIC_API_KEY) {
        return res.status(500).json({ 
          error: "AI service not configured",
          details: "Anthropic API key is missing - please set ANTHROPIC_API_KEY environment variable"
        });
      }

      // Fetch the selected transcripts
      const selectedTranscripts = await db.select()
        .from(submissions)
        .where(inArray(submissions.id, transcriptIds));

      console.log(`Found ${selectedTranscripts.length} transcripts for generation`);

      if (selectedTranscripts.length === 0) {
        return res.status(404).json({ error: "No transcripts found" });
      }

      // Use provided title or generate from contributor names
      const finalTitle = title || `Chapter: ${selectedTranscripts.map(t => t.contributor_name).join(', ')}`;

      console.log('Starting AI generation with Anthropic...');
      
      // Generate draft content using Anthropic with structured parameters
      const generatedContent = await anthropicService.generateDraftWithParameters(
        selectedTranscripts, 
        {
          customPrompt: prompt,
          targetLength,
          writingStyle,
          tone
        }
      );

      console.log('AI generation completed successfully');

      // Save the draft to database
      const [newDraft] = await db.insert(chapters).values({
        book_project_id: projectId,
        title: finalTitle,
        content: generatedContent,
        status: 'draft',
        source_interviews: JSON.stringify(transcriptIds),
        chapter_order: 0
      }).returning();

      console.log('Draft saved to database:', newDraft.id);

      res.json({ 
        message: "Draft generated successfully", 
        draft: newDraft 
      });
    } catch (error) {
      console.error("Draft generation error:", error);
      res.status(500).json({ 
        error: "Failed to generate draft",
        details: error instanceof Error ? error.message : "Unknown error"
      });
    }
  });

  // Update existing draft
  app.put("/api/drafts/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const { content, title } = req.body;

      const updateData: any = {
        updated_at: new Date()
      };

      if (content !== undefined) updateData.content = content;
      if (title !== undefined) updateData.title = title;

      const [updatedDraft] = await db
        .update(chapters)
        .set(updateData)
        .where(eq(chapters.id, id))
        .returning();

      if (!updatedDraft) {
        return res.status(404).json({ error: 'Draft not found' });
      }

      res.json({ 
        message: "Draft updated successfully", 
        draft: updatedDraft 
      });
    } catch (error) {
      console.error("Draft update error:", error);
      res.status(500).json({ error: "Failed to update draft" });
    }
  });

  // Refine an existing chapter with AI
  app.post("/api/drafts/:id/refine", async (req, res) => {
    try {
      const { id } = req.params;
      const { instructions } = req.body;

      if (!instructions || !instructions.trim()) {
        return res.status(400).json({ error: "Refinement instructions are required" });
      }

      // Get the existing chapter
      const [existingChapter] = await db.select()
        .from(chapters)
        .where(eq(chapters.id, id));

      if (!existingChapter) {
        return res.status(404).json({ error: 'Chapter not found' });
      }

      if (!existingChapter.content) {
        return res.status(400).json({ error: 'Chapter has no content to refine' });
      }

      // Get original source submissions for full context
      let originalSources: any[] = [];
      if (existingChapter.source_interviews) {
        try {
          const sourceIds = JSON.parse(existingChapter.source_interviews);
          originalSources = await db.select()
            .from(submissions)
            .where(inArray(submissions.id, sourceIds));
        } catch (error) {
          console.error('Error parsing source interviews:', error);
        }
      }

      // Use Anthropic service to refine with full context
      const refinedContent = await anthropicService.improveExistingDraftWithSources(
        existingChapter.content,
        originalSources,
        instructions.trim()
      );

      // Update the chapter with refined content
      const [updatedChapter] = await db
        .update(chapters)
        .set({
          content: refinedContent,
          updated_at: new Date()
        })
        .where(eq(chapters.id, id))
        .returning();

      res.json({ 
        message: "Chapter refined successfully", 
        chapter: updatedChapter 
      });

    } catch (error) {
      console.error("Chapter refinement error:", error);
      res.status(500).json({ 
        error: "Failed to refine chapter",
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Delete draft
  app.delete("/api/drafts/:id", async (req, res) => {
    try {
      const { id } = req.params;

      // Check if draft exists
      const [existingDraft] = await db.select()
        .from(chapters)
        .where(eq(chapters.id, id));

      if (!existingDraft) {
        return res.status(404).json({ error: 'Draft not found' });
      }

      // Delete the draft
      await db.delete(chapters).where(eq(chapters.id, id));

      res.status(200).json({ message: 'Draft deleted successfully' });
    } catch (error) {
      console.error("Draft deletion error:", error);
      res.status(500).json({ error: "Failed to delete draft" });
    }
  });

  // === DOCUMENT PROCESSING PIPELINE API ===
  
  // Process PDF document (Phase 1: Ingestion & Section Detection)
  app.post("/api/documents/process", async (req, res) => {
    try {
      const { submissionId } = req.body;
      
      if (!submissionId) {
        return res.status(400).json({ error: 'Submission ID is required' });
      }

      // Get submission details from database
      const submission = await db
        .select()
        .from(submissions)
        .where(eq(submissions.id, submissionId))
        .limit(1);

      if (submission.length === 0) {
        return res.status(404).json({ error: 'Submission not found' });
      }

      const submissionData = submission[0];
      
      // Only process document content types with safe file paths
      if (!submissionData.audio_file_path || submissionData.content_type !== 'document') {
        return res.status(400).json({ error: 'Submission is not a document or has no file path' });
      }

      // Get object file from storage and download content
      const { ObjectStorageService } = await import('./objectStorage');
      const storageService = new ObjectStorageService();
      
      let documentFile;
      let documentBuffer: Buffer;
      
      try {
        documentFile = await storageService.getObjectEntityFile(submissionData.audio_file_path);
        
        // Download document content from object storage
        const stream = documentFile.createReadStream();
        const chunks: Buffer[] = [];
        
        for await (const chunk of stream) {
          chunks.push(chunk);
        }
        
        documentBuffer = Buffer.concat(chunks);
        
        if (documentBuffer.length === 0) {
          throw new Error('Downloaded file is empty');
        }
        
        console.log(`Downloaded document from object storage: ${documentBuffer.length} bytes`);
      } catch (downloadError) {
        console.error(`Failed to download document from object storage: ${submissionData.audio_file_path}`, downloadError);
        return res.status(500).json({ 
          error: 'Failed to download document from storage',
          details: downloadError instanceof Error ? downloadError.message : 'Unknown download error'
        });
      }
      
      const { documentProcessor } = await import('./services/documentProcessor');
      
      // Process document using the downloaded buffer
      const result = await documentProcessor.processDocument(documentBuffer, {
        title: submissionData.title,
        period: submissionData.time_period || undefined,
        location: submissionData.location || undefined,
        contributor: submissionData.contributor_name,
        submissionId: submissionData.id
      });

      // Update submission processing mode
      await db
        .update(submissions)
        .set({ 
          processing_mode: 'v2',
          processing_status: 'completed'
        })
        .where(eq(submissions.id, submissionId));

      res.json({ 
        message: 'Document processed successfully',
        docId: result.docId,
        pages: result.pages.length,
        sections: result.pages.reduce((sum, page) => sum + page.sections.length, 0),
        // Note: Use GET /api/documents/:docId/sections to retrieve actual section data with IDs
      });

    } catch (error) {
      console.error('Document processing error:', error);
      res.status(500).json({ 
        error: 'Failed to process document',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Score sections for relevance (Phase 2: GPT-5 Mini Relevance Scoring)
  app.post("/api/documents/:docId/score-relevance", async (req, res) => {
    try {
      const { docId } = req.params;
      const { projectId, threshold = 6 } = req.body;

      if (!projectId) {
        return res.status(400).json({ error: 'Project ID is required' });
      }

      const { relevanceScorer } = await import('./services/relevanceScorer');
      const { documentProcessor } = await import('./services/documentProcessor');
      
      // Get document sections
      const document = await documentProcessor.getDocument(docId);
      
      const sectionInputs = document.sections.map(section => ({
        sectionId: section.id,
        sectionText: section.preview_text || '',
        sectionType: section.section_type || 'text',
        documentTitle: document.title,
        period: document.period || undefined,
        location: document.location || undefined
      }));

      const results = await relevanceScorer.scoreSections(sectionInputs, projectId, threshold);
      
      res.json({
        message: 'Relevance scoring completed',
        totalSections: results.length,
        relevantSections: results.filter(r => r.score >= threshold).length,
        threshold,
        results
      });

    } catch (error) {
      console.error('Relevance scoring error:', error);
      res.status(500).json({ 
        error: 'Failed to score section relevance',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });


  // Get document details with sections and pages
  app.get("/api/documents/:docId", async (req, res) => {
    try {
      const { docId } = req.params;
      
      const { documentProcessor } = await import('./services/documentProcessor');
      const document = await documentProcessor.getDocument(docId);
      
      res.json(document);

    } catch (error) {
      console.error('Get document error:', error);
      res.status(500).json({ 
        error: 'Failed to retrieve document',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Get sections for a document
  app.get("/api/documents/:docId/sections", async (req, res) => {
    try {
      const { docId } = req.params;
      
      const sectionsData = await db
        .select()
        .from(sections)
        .where(eq(sections.doc_id, docId))
        .orderBy(sections.id);
      
      res.json({ sections: sectionsData });

    } catch (error) {
      console.error('Get sections error:', error);
      res.status(500).json({ 
        error: 'Failed to retrieve sections',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Update section (toggle selection, update relevance score)
  app.patch("/api/sections/:sectionId", async (req, res) => {
    try {
      const { sectionId } = req.params;
      const { selected, relevance_score } = req.body;
      
      const updateData: any = {};
      if (typeof selected === 'boolean') {
        updateData.selected = selected;
      }
      if (typeof relevance_score === 'number') {
        updateData.relevance_score = relevance_score;
      }

      if (Object.keys(updateData).length === 0) {
        return res.status(400).json({ error: 'No valid update fields provided' });
      }

      await db
        .update(sections)
        .set(updateData)
        .where(eq(sections.id, sectionId));
      
      res.json({ message: 'Section updated successfully' });

    } catch (error) {
      console.error('Update section error:', error);
      res.status(500).json({ 
        error: 'Failed to update section',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Get story with full details
  app.get("/api/stories/:storyId", async (req, res) => {
    try {
      const { storyId } = req.params;
      
      const { ocrProcessor } = await import('./services/ocrProcessor');
      const story = await ocrProcessor.getStory(storyId);
      
      res.json(story);

    } catch (error) {
      console.error('Get story error:', error);
      res.status(500).json({ 
        error: 'Failed to retrieve story',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Find document by submission ID
  app.get("/api/submissions/:submissionId/document", async (req, res) => {
    try {
      const { submissionId } = req.params;
      
      const documentsData = await db
        .select()
        .from(documents)
        .where(eq(documents.submission_id, submissionId))
        .limit(1);
      
      if (documentsData.length === 0) {
        return res.status(404).json({ error: 'No document found for this submission' });
      }

      const { documentProcessor } = await import('./services/documentProcessor');
      const document = await documentProcessor.getDocument(documentsData[0].id);
      
      res.json(document);

    } catch (error) {
      console.error('Get document by submission error:', error);
      res.status(500).json({ 
        error: 'Failed to retrieve document',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Update section selection (deprecated in favor of PATCH /sections/:id)
  app.put("/api/sections/:sectionId/select", async (req, res) => {
    try {
      const { sectionId } = req.params;
      const { selected } = req.body;
      
      const { relevanceScorer } = await import('./services/relevanceScorer');
      await relevanceScorer.setSectionSelected(sectionId, selected === true);
      
      res.json({ message: 'Section selection updated' });

    } catch (error) {
      console.error('Section selection error:', error);
      res.status(500).json({ 
        error: 'Failed to update section selection',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Get all stories for a document
  app.get("/api/documents/:docId/stories", async (req, res) => {
    try {
      const { docId } = req.params;
      
      const { ocrProcessor } = await import('./services/ocrProcessor');
      const stories = await ocrProcessor.getDocumentStories(docId);
      
      res.json(stories);

    } catch (error) {
      console.error('Get document stories error:', error);
      res.status(500).json({ 
        error: 'Failed to retrieve document stories',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // ========================================
  // Google Cloud OCR - 3-Stage Workflow
  // ========================================

  // Stage 2: Analyze document layout using Google Cloud Document AI
  app.post("/api/documents/:docId/analyze-layout", async (req, res) => {
    try {
      const { docId } = req.params;
      
      // Get document from database
      const document = await db.select().from(documents).where(eq(documents.id, docId)).limit(1);
      if (document.length === 0) {
        return res.status(404).json({ error: 'Document not found' });
      }

      if (!document[0].extract_intent) {
        return res.status(400).json({ error: 'Document not marked for text extraction' });
      }

      if (!document[0].file_path) {
        return res.status(400).json({ error: 'Document file path not found' });
      }

      // Download document from object storage
      const objectStorage = new ObjectStorageService();
      const fileBuffer = await objectStorage.downloadFileAsBuffer(document[0].file_path);

      // Check cost controls before processing
      if (!canProcessOCR(docId, 10)) {
        return res.status(429).json({ 
          error: 'OCR request limit exceeded for this document',
          limit: 10
        });
      }

      // Analyze layout with Google Cloud Vision
      const layoutSections = await analyzeDocumentLayout(fileBuffer, 'application/pdf');

      // Track usage after successful processing
      const usage = trackOCRUsage(docId, 1); // Count layout analysis as 1 request

      // Create page record (assuming single page for PDF)
      const pageResult = await db.insert(pages).values({
        doc_id: docId,
        page_num: 1,
        width: 1000, // Default width - will be updated by frontend
        height: 1400, // Default height - will be updated by frontend
      }).returning();

      const pageId = pageResult[0].id;

      // Store detected sections in database
      const sectionPromises = layoutSections.map(section => 
        db.insert(sections).values({
          doc_id: docId,
          page_id: pageId,
          bbox: JSON.stringify(section.bbox),
          preview_text: section.text.substring(0, 200), // First 200 chars as preview
          section_type: section.type,
          selected: false,
        })
      );

      await Promise.all(sectionPromises);

      res.json({
        message: 'Document layout analyzed successfully',
        pageId,
        sectionsFound: layoutSections.length,
        sections: layoutSections,
        usage: {
          requestCount: usage.requestCount,
          totalTokens: usage.totalTokens,
          remainingRequests: Math.max(0, 10 - usage.requestCount)
        }
      });

    } catch (error) {
      console.error('Layout analysis error:', error);
      res.status(500).json({
        error: 'Failed to analyze document layout',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Stage 2: Update page dimensions (called from frontend after PDF rendering)
  app.patch("/api/pages/:pageId/dimensions", async (req, res) => {
    try {
      const { pageId } = req.params;
      const { width, height } = req.body;

      if (!width || !height || width <= 0 || height <= 0) {
        return res.status(400).json({ error: 'Valid width and height are required' });
      }

      await db.update(pages)
        .set({ width, height })
        .where(eq(pages.id, pageId));

      res.json({ message: 'Page dimensions updated successfully' });

    } catch (error) {
      console.error('Update page dimensions error:', error);
      res.status(500).json({
        error: 'Failed to update page dimensions',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Stage 2: Toggle section selection
  app.patch("/api/sections/:sectionId/toggle", async (req, res) => {
    try {
      const { sectionId } = req.params;
      const { selected } = req.body;

      await db.update(sections)
        .set({ selected })
        .where(eq(sections.id, sectionId));

      res.json({ message: 'Section selection updated successfully' });

    } catch (error) {
      console.error('Toggle section selection error:', error);
      res.status(500).json({
        error: 'Failed to update section selection',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Stage 3: OCR selected sections using Google Cloud Vision
  app.post("/api/documents/:docId/ocr-sections", async (req, res) => {
    try {
      const { docId } = req.params;
      const { imageBlob, sectionId, languageHint } = req.body;

      // Check OCR usage limits BEFORE processing
      if (!canProcessOCR(docId, 10)) {
        return res.status(429).json({ 
          error: 'OCR request limit exceeded for this document',
          limit: 10
        });
      }

      if (!imageBlob || !sectionId) {
        return res.status(400).json({ error: 'Image blob and section ID are required' });
      }

      // Convert base64 image to buffer
      const imageBuffer = Buffer.from(imageBlob, 'base64');

      // Extract text using Google Cloud Vision OCR
      const ocrResult = await extractTextFromRegion(imageBuffer, languageHint);

      // Store extraction result
      const extractionResult = await db.insert(extractions).values({
        section_id: sectionId,
        ocr_provider: 'gcloud-vision',
        text: ocrResult.text,
        confidence: ocrResult.confidence.toString(),
        tokens_used: Math.ceil(ocrResult.text.length / 4), // Rough token estimate
      }).returning();

      // Track OCR usage
      const usage = trackOCRUsage(docId, Math.ceil(ocrResult.text.length / 4));

      res.json({
        message: 'OCR extraction completed successfully',
        extractionId: extractionResult[0].id,
        text: ocrResult.text,
        confidence: ocrResult.confidence,
        language: ocrResult.language,
        usage: {
          requestCount: usage.requestCount,
          totalTokens: usage.totalTokens,
          remainingRequests: Math.max(0, 10 - usage.requestCount)
        }
      });

    } catch (error) {
      console.error('OCR extraction error:', error);
      res.status(500).json({
        error: 'Failed to extract text from region',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Get document with full details for the 3-stage workflow
  app.get("/api/documents/:docId/full", async (req, res) => {
    try {
      const { docId } = req.params;

      // Get document with pages, sections, and extractions
      const document = await db.select().from(documents).where(eq(documents.id, docId)).limit(1);
      
      if (document.length === 0) {
        return res.status(404).json({ error: 'Document not found' });
      }

      const documentPages = await db.select().from(pages).where(eq(pages.doc_id, docId));
      
      const documentSections = await db.select().from(sections).where(eq(sections.doc_id, docId));
      
      // Get extractions for each section
      const sectionsWithExtractions = await Promise.all(
        documentSections.map(async (section) => {
          const sectionExtractions = await db.select()
            .from(extractions)
            .where(eq(extractions.section_id, section.id));
          
          return {
            ...section,
            extractions: sectionExtractions
          };
        })
      );

      res.json({
        document: document[0],
        pages: documentPages,
        sections: sectionsWithExtractions,
      });

    } catch (error) {
      console.error('Get full document error:', error);
      res.status(500).json({
        error: 'Failed to retrieve document details',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // AI-based content filtering endpoint
  app.post("/api/documents/:id/filter-content", async (req, res) => {
    try {
      const { id: documentId } = req.params;
      const { subject, context, keywords, excludeKeywords, projectId } = req.body;

      if (!subject) {
        return res.status(400).json({ 
          error: "Subject is required for content filtering" 
        });
      }

      console.log(`[API] Starting content filtering for document ${documentId} with subject: ${subject}`);

      const filterCriteria = {
        subject,
        context,
        keywords: keywords || [],
        excludeKeywords: excludeKeywords || []
      };

      // Use the content filtering service
      const filterResponse = await contentFilterService.filterDocumentContent(
        documentId, 
        filterCriteria,
        projectId
      );

      console.log(`[API] Content filtering completed: ${filterResponse.results.length} relevant sections found`);

      res.json({
        success: true,
        message: `Content filtering completed - found ${filterResponse.results.length} relevant sections`,
        data: filterResponse
      });

    } catch (error) {
      console.error('[API] Content filtering error:', error);
      
      if (error instanceof Error) {
        if (error.message.includes('not found')) {
          return res.status(404).json({ 
            error: error.message 
          });
        }
        if (error.message.includes('No full-document OCR extractions')) {
          return res.status(400).json({ 
            error: "This document has not been processed with full-document OCR yet. Please run OCR extraction first.",
            details: error.message
          });
        }
        if (error.message.includes('API key not configured')) {
          return res.status(503).json({ 
            error: "AI content filtering is not available - missing API configuration",
            details: error.message
          });
        }
      }

      res.status(500).json({
        error: 'Failed to filter document content',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Get previously filtered content for a document
  app.get("/api/documents/:id/filtered-content", async (req, res) => {
    try {
      const { id: documentId } = req.params;

      console.log(`[API] Retrieving filtered content for document ${documentId}`);

      const filteredContent = await contentFilterService.getFilteredContent(documentId);

      if (filteredContent.length === 0) {
        return res.json({
          success: true,
          message: "No filtered content found for this document",
          data: {
            documentId,
            results: []
          }
        });
      }

      res.json({
        success: true,
        message: `Found ${filteredContent.length} previously filtered sections`,
        data: {
          documentId,
          results: filteredContent
        }
      });

    } catch (error) {
      console.error('[API] Get filtered content error:', error);
      res.status(500).json({
        error: 'Failed to retrieve filtered content',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // External OCR Workflow Endpoints
  
  // Mark document as needing external OCR processing
  app.post("/api/documents/:id/mark-external", requireAdminAuth, async (req, res) => {
    try {
      const { id } = req.params;
      
      // Check if document exists
      const [document] = await db.select()
        .from(documents)
        .where(eq(documents.id, id));
      
      if (!document) {
        return res.status(404).json({ error: 'Document not found' });
      }
      
      // Mark as needing external OCR AND block automated processing
      await db.transaction(async (tx) => {
        // Update document to block automated OCR pipeline
        await tx.update(documents)
          .set({ 
            external_ocr_needed: true,
            status: 'external_pending', // Block automated processing
            updated_at: new Date()
          })
          .where(eq(documents.id, id));
        
        // Also update related submission to prevent event loop processing
        if (document.submission_id) {
          await tx.update(submissions)
            .set({
              processing_status: 'external_ocr', // Clear flag to prevent auto-processing
              updated_at: new Date()
            })
            .where(eq(submissions.id, document.submission_id));
        }
      });
      
      console.log(`[EXTERNAL-OCR] Document ${id} marked for external OCR processing`);
      
      res.json({
        success: true,
        message: 'Document marked for external OCR processing',
        documentId: id,
        workflow: {
          step1: 'Document flagged for external OCR',
          step2: 'Process with Gemini 2.5 Flash manually',
          step3: 'Paste results using /paste-external-text endpoint'
        }
      });
      
    } catch (error) {
      console.error('[EXTERNAL-OCR] Mark external error:', error);
      res.status(500).json({
        error: 'Failed to mark document for external OCR',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });
  
  // Paste external OCR results and update submission
  app.post("/api/documents/:id/paste-external-text", requireAdminAuth, async (req, res) => {
    try {
      const { id } = req.params;
      const { text } = req.body;
      
      // Validate input
      if (!text || typeof text !== 'string' || text.trim().length === 0) {
        return res.status(400).json({ error: 'Text content is required and must be non-empty' });
      }
      
      // Limit text size to prevent abuse (500KB max)
      if (text.length > 500000) {
        return res.status(400).json({ error: 'Text content too large (max 500KB)' });
      }
      
      // Check if document exists and is marked for external OCR
      const [document] = await db.select()
        .from(documents)
        .where(eq(documents.id, id));
      
      if (!document) {
        return res.status(404).json({ error: 'Document not found' });
      }
      
      if (!document.external_ocr_needed) {
        return res.status(400).json({ 
          error: 'Document is not marked for external OCR processing',
          hint: 'Use /mark-external endpoint first'
        });
      }
      
      const cleanedText = text.trim();
      
      // Start transaction to update both document and submission
      await db.transaction(async (tx) => {
        // Update document with external OCR text
        await tx.update(documents)
          .set({ 
            external_ocr_text: cleanedText,
            external_ocr_needed: false, // Clear the flag since we now have results
            status: 'transcribed',
            updated_at: new Date()
          })
          .where(eq(documents.id, id));
        
        // Update related submission with extracted text and status
        if (document.submission_id) {
          await tx.update(submissions)
            .set({
              extracted_text: cleanedText,
              status: 'transcribed',
              processing_status: 'completed',
              updated_at: new Date()
            })
            .where(eq(submissions.id, document.submission_id));
        }
      });
      
      console.log(`[EXTERNAL-OCR] Document ${id} updated with ${cleanedText.length} characters of external OCR text`);
      
      res.json({
        success: true,
        message: 'External OCR text saved successfully',
        documentId: id,
        submissionId: document.submission_id,
        textLength: cleanedText.length,
        wordCount: cleanedText.split(/\s+/).length,
        status: {
          document: 'transcribed',
          submission: 'transcribed',
          processing: 'completed'
        }
      });
      
    } catch (error) {
      console.error('[EXTERNAL-OCR] Paste external text error:', error);
      res.status(500).json({
        error: 'Failed to save external OCR text',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Proper hierarchical deletion route for submissions with foreign key handling
  app.delete("/api/submissions/:id", requireAdminAuth, async (req, res) => {
    const { id } = req.params;
    
    try {
      
      // Check if submission exists before starting transaction
      const [existingSubmission] = await db.select({ id: submissions.id })
        .from(submissions)
        .where(eq(submissions.id, id));
      
      if (!existingSubmission) {
        return res.status(404).json({ error: `Submission ${id} not found` });
      }
      
      console.log(`[DELETE] Starting hierarchical deletion for submission ${id}`);
      
      // Start transaction to ensure all deletions complete or none do
      await db.transaction(async (tx) => {
        // Step 1: Get all related IDs first to avoid Drizzle subquery issues
        const relatedDocuments = await tx.select({ id: documents.id })
          .from(documents)
          .where(eq(documents.submission_id, id));
        
        const docIds = relatedDocuments.map(doc => doc.id);
        console.log(`[DELETE] Found ${docIds.length} related documents for submission ${id}`);
        
        if (docIds.length > 0) {
          // Get all stories for these documents
          const relatedStories = await tx.select({ id: stories.id })
            .from(stories)
            .where(inArray(stories.doc_id, docIds));
          const storyIds = relatedStories.map(story => story.id);
          
          // Get all pages for these documents  
          const relatedPages = await tx.select({ id: pages.id })
            .from(pages)
            .where(inArray(pages.doc_id, docIds));
          const pageIds = relatedPages.map(page => page.id);
          
          // Get all sections for these documents
          const relatedSections = await tx.select({ id: sections.id })
            .from(sections)
            .where(inArray(sections.doc_id, docIds));
          const sectionIds = relatedSections.map(section => section.id);
          
          console.log(`[DELETE] Found ${storyIds.length} stories, ${pageIds.length} pages, ${sectionIds.length} sections`);
          
          // Step 2: Delete provenance records (references both stories and pages)
          let provenanceDeleted = 0;
          if (storyIds.length > 0) {
            const deletedByStory = await tx.delete(provenance)
              .where(inArray(provenance.story_id, storyIds))
              .returning();
            provenanceDeleted += deletedByStory.length;
          }
          if (pageIds.length > 0) {
            const deletedByPage = await tx.delete(provenance)
              .where(inArray(provenance.page_id, pageIds))
              .returning();
            provenanceDeleted += deletedByPage.length;
          }
          console.log(`[DELETE] Deleted ${provenanceDeleted} provenance records`);
          
          // Step 3: Delete stories (references documents)
          if (storyIds.length > 0) {
            const deletedStories = await tx.delete(stories)
              .where(inArray(stories.doc_id, docIds))
              .returning();
            console.log(`[DELETE] Deleted ${deletedStories.length} stories`);
          }
          
          // Step 4: Delete extractions (references sections and documents) 
          let extractionsDeleted = 0;
          if (sectionIds.length > 0) {
            const deletedBySections = await tx.delete(extractions)
              .where(inArray(extractions.section_id, sectionIds))
              .returning();
            extractionsDeleted += deletedBySections.length;
          }
          if (docIds.length > 0) {
            const deletedByDocs = await tx.delete(extractions)
              .where(inArray(extractions.doc_id, docIds))
              .returning();
            extractionsDeleted += deletedByDocs.length;
          }
          console.log(`[DELETE] Deleted ${extractionsDeleted} extractions`);
          
          // Step 5: Delete sections (references documents and pages)
          if (sectionIds.length > 0) {
            const deletedSections = await tx.delete(sections)
              .where(inArray(sections.doc_id, docIds))
              .returning();
            console.log(`[DELETE] Deleted ${deletedSections.length} sections`);
          }
          
          // Step 6: Delete pages (references documents)
          if (pageIds.length > 0) {
            const deletedPages = await tx.delete(pages)
              .where(inArray(pages.doc_id, docIds))
              .returning();
            console.log(`[DELETE] Deleted ${deletedPages.length} pages`);
          }
          
          // Step 7: Delete documents (references submissions)
          const deletedDocuments = await tx.delete(documents)
            .where(eq(documents.submission_id, id))
            .returning();
          console.log(`[DELETE] Deleted ${deletedDocuments.length} documents`);
        }
        
        // Step 8: Delete comments (references submissions)
        const deletedComments = await tx.delete(comments)
          .where(eq(comments.submission_id, id))
          .returning();
        console.log(`[DELETE] Deleted ${deletedComments.length} comments`);
        
        // Step 9: Finally delete the submission itself
        const deletedSubmission = await tx.delete(submissions)
          .where(eq(submissions.id, id))
          .returning();
        
        console.log(`[DELETE] Successfully deleted submission ${id} and all ${deletedSubmission.length} related records`);
      });
      
      res.json({
        success: true,
        message: `Submission ${id} and all related records deleted successfully`
      });
      
    } catch (error) {
      console.error(`[DELETE] Error deleting submission ${id}:`, error);
      
      res.status(500).json({
        error: 'Failed to delete submission',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}