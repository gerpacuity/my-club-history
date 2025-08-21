import type { Express } from "express";
import { createServer, type Server } from "http";
import { db } from "./db";
import { submissions, comments, users } from "@shared/schema";
import { eq, desc, inArray } from "drizzle-orm";
import { ObjectStorageService } from "./objectStorage";
import { insertSubmissionSchema, insertCommentSchema } from "@shared/schema";
import { startEventLoop } from "./services/eventHandler";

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
          transcription: null,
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
          transcription: null,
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

  // Create a new submission
  app.post("/api/submissions", async (req, res) => {
    try {
      const validatedData = insertSubmissionSchema.parse(req.body);
      const { userEmail, audioFileURL } = req.body;
      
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
        status: 'uploaded'
      }).returning();

      res.json({ submission });
    } catch (error) {
      console.error("Submission creation error:", error);
      res.status(500).json({ error: "Failed to create submission" });
    }
  });

  // Get all submissions for status tracking
  app.get("/api/submissions", async (req, res) => {
    try {
      const allSubmissions = await db.select()
        .from(submissions)
        .orderBy(desc(submissions.created_at));

      res.json({ submissions: allSubmissions });
    } catch (error) {
      console.error("Submissions fetch error:", error);
      res.status(500).json({ error: "Failed to fetch submissions" });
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

  const httpServer = createServer(app);
  return httpServer;
}