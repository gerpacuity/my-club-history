import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Helper function to generate readable share IDs
function generateShareId(): string {
  const adjectives = ['amazing', 'brave', 'creative', 'dynamic', 'elegant', 'friendly', 'golden', 'historic', 'inspiring', 'joyful'];
  const nouns = ['stories', 'memories', 'voices', 'tales', 'legacy', 'heritage', 'chronicle', 'history', 'archive', 'collection'];
  const adjective = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  const number = Math.floor(Math.random() * 1000);
  return `${adjective}-${noun}-${number}`;
}

export const users = sqliteTable("users", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  email: text("email").notNull().unique(),
  name: text("name"),
  created_at: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// Helper function to generate admin passwords
function generateAdminPassword(): string {
  const words = ['canyon', 'river', 'forest', 'mountain', 'ocean', 'valley', 'bridge', 'garden', 'castle', 'tower'];
  const word = words[Math.floor(Math.random() * words.length)];
  const number = Math.floor(Math.random() * 10000);
  return `${word}-${number}`;
}

// Book projects to organize stories
export const bookProjects = sqliteTable("book_projects", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  title: text("title").notNull(),
  description: text("description"),
  status: text("status").notNull().default('active'), // active, completed, archived
  share_id: text("share_id").notNull().unique().$defaultFn(() => generateShareId()), // Unique shareable identifier
  admin_password: text("admin_password").notNull().$defaultFn(() => generateAdminPassword()), // Club-specific admin password
  cover_image_url: text("cover_image_url"),
  created_by: text("created_by").references(() => users.id).notNull(),
  created_at: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  updated_at: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

export const submissions = sqliteTable("submissions", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  user_id: text("user_id").references(() => users.id).notNull(),
  book_project_id: text("book_project_id").references(() => bookProjects.id),
  title: text("title").notNull(),
  contributor_name: text("contributor_name").notNull(),
  credit_name: text("credit_name").notNull(),
  time_period: text("time_period"),
  location: text("location"),
  notes: text("notes"),
  attribution_metadata: text("attribution_metadata"), // JSON string of detected attribution info
  attribution_summary: text("attribution_summary"), // Human-readable attribution summary
  has_consent: integer("has_consent", { mode: "boolean" }).notNull().default(false),
  
  // Unified Content Model Fields
  content_type: text("content_type").notNull().default('text'), // 'url' | 'text' | 'audio' | 'document' | 'image'
  raw_url: text("raw_url"), // Direct URL for 'url' content type (Claude processes during chapter generation)
  extracted_text: text("extracted_text"), // Processed content: transcripts, OCR text, or direct text input
  processing_status: text("processing_status").notNull().default('ready'), // 'ready' | 'processing' | 'completed' | 'failed'
  
  // Legacy fields (keeping for backward compatibility during migration)
  status: text("status").notNull().default('uploaded'), // uploaded -> transcribing -> transcribed -> approved/rejected
  moderation_status: text("moderation_status").default('pending'), // pending -> approved -> rejected -> flagged
  moderation_notes: text("moderation_notes"),
  moderated_by: text("moderated_by").references(() => users.id),
  moderated_at: integer("moderated_at", { mode: "timestamp" }),
  
  // File storage fields (for file-based content types)
  audio_file_path: text("audio_file_path"), // Object storage path
  original_filename: text("original_filename"), // Original filename when uploaded
  source_type: text("source_type").notNull().default('upload'), // 'upload', 'recording', 'youtube', 'weblink'
  source_url: text("source_url"), // Original URL for youtube/weblink imports
  source_metadata: text("source_metadata"), // JSON metadata from source (title, author, publish_date, etc.)
  retrieved_at: integer("retrieved_at", { mode: "timestamp" }), // When URL content was retrieved
  
  created_at: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  updated_at: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// New table for chapters (separate from interviews)
export const chapters = sqliteTable("chapters", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  book_project_id: text("book_project_id").references(() => bookProjects.id).notNull(),
  title: text("title").notNull(),
  content: text("content"), // GPT-5 synthesized chapter content
  status: text("status").notNull().default('draft'), // draft -> review -> approved
  source_interviews: text("source_interviews"), // JSON array of submission IDs
  chapter_order: integer("chapter_order").notNull().default(0),
  created_at: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  updated_at: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

export const comments = sqliteTable("comments", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  submission_id: text("submission_id").references(() => submissions.id).notNull(),
  paragraph_index: integer("paragraph_index").notNull(),
  user_id: text("user_id").references(() => users.id).notNull(),
  content: text("content").notNull(),
  type: text("type").notNull().default('comment'), // 'comment', 'approval', 'flag'
  created_at: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// Insert schemas
export const insertUserSchema = createInsertSchema(users).omit({
  id: true,
  created_at: true,
});

export const insertBookProjectSchema = createInsertSchema(bookProjects).omit({
  id: true,
  created_by: true,
  created_at: true,
  updated_at: true,
});

export const insertSubmissionSchema = createInsertSchema(submissions).omit({
  id: true,
  user_id: true,
  status: true,
  audio_file_path: true,
  created_at: true,
  updated_at: true,
});

export const insertCommentSchema = createInsertSchema(comments).omit({
  id: true,
  user_id: true,
  created_at: true,
});

export const insertChapterSchema = createInsertSchema(chapters).omit({
  id: true,
  created_at: true,
  updated_at: true,
});

// Types
export type User = typeof users.$inferSelect;
export type NewUser = z.infer<typeof insertUserSchema>;

export type BookProject = typeof bookProjects.$inferSelect;
export type NewBookProject = z.infer<typeof insertBookProjectSchema>;

export type Submission = typeof submissions.$inferSelect;
export type NewSubmission = z.infer<typeof insertSubmissionSchema>;

export type Comment = typeof comments.$inferSelect;
export type NewComment = z.infer<typeof insertCommentSchema>;

export type Chapter = typeof chapters.$inferSelect;
export type NewChapter = z.infer<typeof insertChapterSchema>;
