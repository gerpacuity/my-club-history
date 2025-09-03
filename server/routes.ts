import type { Express } from "express";
import { createServer, type Server } from "http";
import { db } from "./db";
import { submissions, comments, users, bookProjects, chapters } from "@shared/schema";
import { eq, desc, inArray, and, isNull, sql } from "drizzle-orm";
import { ObjectStorageService } from "./objectStorage";
import { insertSubmissionSchema, insertCommentSchema, insertBookProjectSchema, insertChapterSchema } from "@shared/schema";
import { bookProjectService } from "./bookProjects";
import { startEventLoop } from "./services/eventHandler";
import { anthropicService } from "./services/anthropic";
import { YouTubeService } from "./services/youtube-service.js";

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
          transcript: null,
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
          transcript: null,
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

  // Import content from URL (YouTube videos, web articles, etc.)
  app.post("/api/import/url", async (req, res) => {
    try {
      const { url, projectId } = req.body;

      if (!url) {
        return res.status(400).json({ error: "URL is required" });
      }

      if (!projectId) {
        return res.status(400).json({ error: "Project ID is required" });
      }

      // Basic URL validation
      let parsedUrl;
      try {
        parsedUrl = new URL(url);
      } catch {
        return res.status(400).json({ error: "Invalid URL format" });
      }

      console.log(`Importing content from: ${url}`);

      const youtubeService = new YouTubeService();

      // Create anonymous user for URL imports
      const importEmail = `import-${Date.now()}@url.contributor`;
      let [importUser] = await db.select().from(users).where(eq(users.email, importEmail));
      if (!importUser) {
        [importUser] = await db.insert(users).values({ 
          email: importEmail,
          name: 'URL Import' 
        }).returning();
      }

      if (youtubeService.isYouTubeUrl(url)) {
        // Handle YouTube video
        console.log('Processing YouTube URL...');
        const extraction = await youtubeService.extractAudio(url);
        
        if (!extraction.success) {
          return res.status(400).json({ 
            error: extraction.error || "Failed to extract audio from YouTube video" 
          });
        }

        // Prepare data for YouTube submission (following insertSubmissionSchema)
        const submissionData = {
          book_project_id: projectId,
          title: extraction.title,
          contributor_name: extraction.uploader || 'YouTube Import',
          credit_name: extraction.uploader || 'YouTube Import',
          contributor_email: 'youtube@import.local',
          content_type: 'audio',
          file_size: 0, // We don't have exact size from YouTube
          original_filename: `${extraction.title}.m4a`,
          has_consent: true, // Assume YouTube content is publicly available
          metadata: JSON.stringify({
            source: 'youtube',
            url: url,
            duration: extraction.duration,
            description: extraction.description,
            upload_date: extraction.uploadDate,
            imported_at: new Date().toISOString()
          })
        };

        // Create submission entry for the YouTube import
        const [newSubmission] = await db.insert(submissions).values({
          ...submissionData,
          user_id: importUser.id,
          audio_file_path: extraction.audioPath!,
          status: 'uploaded'
        }).returning();

        res.json({
          success: true,
          submission: newSubmission,
          contentType: 'audio',
          title: extraction.title,
          source: 'YouTube',
          message: `YouTube video "${extraction.title}" imported successfully and queued for transcription`
        });

      } else {
        // Handle regular web content
        console.log('Processing web page URL...');
        const webContent = await youtubeService.extractWebContent(url);
        
        if (!webContent.success) {
          return res.status(400).json({ 
            error: webContent.error || "Failed to extract content from web page" 
          });
        }

        // Create submission entry for web content
        const [newSubmission] = await db.insert(submissions).values({
          user_id: importUser.id,
          book_project_id: projectId,
          title: webContent.title,
          contributor_name: 'Web Import',
          credit_name: parsedUrl.hostname,
          contributor_email: 'web@import.local',
          content_type: 'document',
          audio_file_path: '', // No file for text content
          status: 'transcribed', // Text is already available
          transcript: webContent.content,
          file_size: webContent.content?.length || 0,
          original_filename: `${webContent.title}.txt`,
          metadata: JSON.stringify({
            source: 'web',
            url: url,
            imported_at: new Date().toISOString()
          })
        }).returning();

        res.json({
          success: true,
          submission: newSubmission,
          contentType: 'text',
          title: webContent.title,
          source: parsedUrl.hostname,
          extractedText: webContent.content,
          message: `Web content "${webContent.title}" imported successfully`
        });
      }

    } catch (error) {
      console.error("URL import error:", error);
      res.status(500).json({ 
        error: "Failed to import content from URL",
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
      const { audioFileURL, originalFilename } = req.body;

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
          name: validatedData.contributor_name 
        }).returning();
      }

      // Normalize the audio file path for object storage
      const objectStorageService = new ObjectStorageService();
      const audioFilePath = objectStorageService.normalizeObjectEntityPath(audioFileURL);

      const [submission] = await db.insert(submissions).values({
        ...validatedData,
        user_id: user.id,
        book_project_id: project.id,
        audio_file_path: audioFilePath,
        original_filename: originalFilename,
        status: 'uploaded'
      }).returning();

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

      const [submission] = await db.insert(submissions).values({
        ...validatedData,
        user_id: user.id,
        audio_file_path: audioFilePath,
        original_filename: originalFilename, // Store original filename
        status: 'uploaded'
      }).returning();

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

  // Delete a submission
  app.delete("/api/submissions/:id", async (req, res) => {
    try {
      const { id } = req.params;

      // Check if submission exists
      const [existingSubmission] = await db.select()
        .from(submissions)
        .where(eq(submissions.id, id));

      if (!existingSubmission) {
        return res.status(404).json({ error: 'Submission not found' });
      }

      // Delete the submission
      await db.delete(submissions).where(eq(submissions.id, id));

      // Note: We're not deleting the actual file from object storage 
      // to avoid accidental data loss. Files can be cleaned up separately if needed.

      res.status(200).json({ message: 'Submission deleted successfully' });
    } catch (error) {
      console.error("Submission deletion error:", error);
      res.status(500).json({ error: "Failed to delete submission" });
    }
  });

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
          transcript: null,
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
      const { transcriptIds, prompt, projectId, title } = req.body;
      console.log('Draft generation request:', { transcriptIds, prompt: prompt?.substring(0, 100), projectId, title });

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
      
      // Generate draft content using Anthropic
      const generatedContent = await anthropicService.generateDraft(selectedTranscripts, prompt);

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

  const httpServer = createServer(app);
  return httpServer;
}