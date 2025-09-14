import { sql } from "drizzle-orm";
import { pgTable, varchar, text, integer, boolean, timestamp } from "drizzle-orm/pg-core";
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

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: varchar("email").notNull().unique(),
  password: varchar("password"), // Optional - public contributors don't need passwords
  name: varchar("name"),
  created_at: timestamp("created_at").defaultNow(),
});

// Helper function to generate admin passwords
function generateAdminPassword(): string {
  const words = ['canyon', 'river', 'forest', 'mountain', 'ocean', 'valley', 'bridge', 'garden', 'castle', 'tower'];
  const word = words[Math.floor(Math.random() * words.length)];
  const number = Math.floor(Math.random() * 10000);
  return `${word}-${number}`;
}

// Book projects to organize stories
export const bookProjects = pgTable("book_projects", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  title: varchar("title").notNull(),
  description: text("description"),
  keywords: text("keywords").array(), // Keywords for relevance filtering
  context: text("context"), // Project context for AI relevance scoring
  status: varchar("status").notNull().default('active'), // active, completed, archived
  share_id: varchar("share_id").notNull().unique().default(sql`substr(md5(random()::text), 1, 10)`), // Unique shareable identifier
  admin_password: varchar("admin_password").notNull().default(sql`concat('hero-', floor(random() * 10000)::text)`), // Club-specific admin password
  cover_image_url: varchar("cover_image_url"),
  created_by: varchar("created_by").references(() => users.id).notNull(),
  created_at: timestamp("created_at").defaultNow(),
  updated_at: timestamp("updated_at").defaultNow(),
});

export const submissions = pgTable("submissions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: varchar("user_id").references(() => users.id).notNull(),
  book_project_id: varchar("book_project_id").references(() => bookProjects.id),
  title: varchar("title").notNull(),
  contributor_name: varchar("contributor_name").notNull(),
  credit_name: varchar("credit_name").notNull(),
  time_period: varchar("time_period"),
  location: varchar("location"),
  notes: text("notes"),
  attribution_metadata: text("attribution_metadata"), // JSON string of detected attribution info
  attribution_summary: text("attribution_summary"), // Human-readable attribution summary
  has_consent: boolean("has_consent").notNull().default(false),
  
  // Unified Content Model Fields
  content_type: varchar("content_type").notNull().default('text'), // 'url' | 'text' | 'audio' | 'document' | 'image'
  raw_url: varchar("raw_url"), // Direct URL for 'url' content type (Claude processes during chapter generation)
  extracted_text: text("extracted_text"), // Processed content: transcripts, OCR text, or direct text input
  processing_status: varchar("processing_status").notNull().default('ready'), // 'ready' | 'processing' | 'completed' | 'failed'
  processing_mode: varchar("processing_mode").notNull().default('legacy'), // 'legacy' | 'v2' for document pipeline
  
  // Legacy fields (keeping for backward compatibility during migration)
  status: varchar("status").notNull().default('uploaded'), // uploaded -> transcribing -> transcribed -> approved/rejected
  moderation_status: varchar("moderation_status").default('pending'), // pending -> approved -> rejected -> flagged
  moderation_notes: text("moderation_notes"),
  moderated_by: varchar("moderated_by").references(() => users.id),
  moderated_at: timestamp("moderated_at"),
  
  // File storage fields (for file-based content types)
  audio_file_path: varchar("audio_file_path"), // Object storage path
  original_filename: varchar("original_filename"), // Original filename when uploaded
  source_type: varchar("source_type").notNull().default('upload'), // 'upload', 'recording', 'youtube', 'weblink'
  source_url: varchar("source_url"), // Original URL for youtube/weblink imports
  source_metadata: text("source_metadata"), // JSON metadata from source (title, author, publish_date, etc.)
  retrieved_at: timestamp("retrieved_at"), // When URL content was retrieved
  
  created_at: timestamp("created_at").defaultNow(),
  updated_at: timestamp("updated_at").defaultNow(),
});

// New table for chapters (separate from interviews)
export const chapters = pgTable("chapters", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  book_project_id: varchar("book_project_id").references(() => bookProjects.id).notNull(),
  title: varchar("title").notNull(),
  content: text("content"), // GPT-5 synthesized chapter content
  status: varchar("status").notNull().default('draft'), // draft -> review -> approved
  source_interviews: text("source_interviews"), // JSON array of submission IDs
  chapter_order: integer("chapter_order").notNull().default(0),
  created_at: timestamp("created_at").defaultNow(),
  updated_at: timestamp("updated_at").defaultNow(),
});

export const comments = pgTable("comments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  submission_id: varchar("submission_id").references(() => submissions.id).notNull(),
  paragraph_index: integer("paragraph_index").notNull(),
  user_id: varchar("user_id").references(() => users.id).notNull(),
  content: text("content").notNull(),
  type: varchar("type").notNull().default('comment'), // 'comment', 'approval', 'flag'
  created_at: timestamp("created_at").defaultNow(),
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

// New document processing pipeline tables
export const documents = pgTable("documents", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  submission_id: varchar("submission_id").references(() => submissions.id),
  title: varchar("title").notNull(),
  period: varchar("period"),
  location: varchar("location"),
  contributor: varchar("contributor"),
  file_path: varchar("file_path"), // Object storage path for the uploaded PDF
  extract_intent: boolean("extract_intent").notNull().default(false), // Stage 1: User wants text extraction?
  status: varchar("status").notNull().default('uploaded'), // uploaded -> processing -> transcribed
  external_ocr_needed: boolean("external_ocr_needed").notNull().default(false), // Flagged for external OCR processing
  external_ocr_text: text("external_ocr_text"), // Text pasted from external OCR (Gemini results)
  created_at: timestamp("created_at").defaultNow(),
});

export const pages = pgTable("pages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  doc_id: varchar("doc_id").notNull().references(() => documents.id),
  page_num: integer("page_num").notNull(),
  width: integer("width"), // PDF page width for overlay positioning
  height: integer("height"), // PDF page height for overlay positioning
  thumb_url: varchar("thumb_url"),
});

export const sections = pgTable("sections", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  doc_id: varchar("doc_id").notNull().references(() => documents.id),
  page_id: varchar("page_id").notNull().references(() => pages.id),
  bbox: text("bbox").notNull(), // JSON bounding box {x, y, width, height}
  preview_text: text("preview_text"),
  section_type: varchar("section_type"), // article | ad | header | caption
  relevance_score: integer("relevance_score"),
  selected: boolean("selected").notNull().default(false),
});

export const extractions = pgTable("extractions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  section_id: varchar("section_id").references(() => sections.id), // Optional - null for full-document extractions
  doc_id: varchar("doc_id").references(() => documents.id), // Track document directly for full-document processing
  page_number: integer("page_number"), // Page number for full-document extractions
  ocr_provider: varchar("ocr_provider").notNull(), // tesseract | gpt5-vision | gcloud-vision | gcloud-vision-full
  text: text("text"),
  confidence: varchar("confidence"), // Store as string for flexibility
  tokens_used: integer("tokens_used"),
  extraction_type: varchar("extraction_type").default('section'), // 'section' | 'ocr_full'
  created_at: timestamp("created_at").defaultNow(),
});

export const stories = pgTable("stories", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  doc_id: varchar("doc_id").notNull().references(() => documents.id),
  title: varchar("title"),
  text: text("text"),
  section_ids: text("section_ids").notNull(), // JSON array of section IDs
});

export const provenance = pgTable("provenance", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  story_id: varchar("story_id").notNull().references(() => stories.id),
  page_id: varchar("page_id").notNull().references(() => pages.id),
  bbox: text("bbox").notNull(), // JSON bounding box
  char_start: integer("char_start").notNull(),
  char_end: integer("char_end").notNull(),
});

// Insert schemas for new tables
export const insertDocumentSchema = createInsertSchema(documents).omit({
  id: true,
  created_at: true,
});

export const insertPageSchema = createInsertSchema(pages).omit({
  id: true,
});

export const insertSectionSchema = createInsertSchema(sections).omit({
  id: true,
});

export const insertExtractionSchema = createInsertSchema(extractions).omit({
  id: true,
});

export const insertStorySchema = createInsertSchema(stories).omit({
  id: true,
});

export const insertProvenanceSchema = createInsertSchema(provenance).omit({
  id: true,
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

// New types for document processing
export type Document = typeof documents.$inferSelect;
export type NewDocument = z.infer<typeof insertDocumentSchema>;

export type Page = typeof pages.$inferSelect;
export type NewPage = z.infer<typeof insertPageSchema>;

export type Section = typeof sections.$inferSelect;
export type NewSection = z.infer<typeof insertSectionSchema>;

export type Extraction = typeof extractions.$inferSelect;
export type NewExtraction = z.infer<typeof insertExtractionSchema>;

export type Story = typeof stories.$inferSelect;
export type NewStory = z.infer<typeof insertStorySchema>;

export type Provenance = typeof provenance.$inferSelect;
export type NewProvenance = z.infer<typeof insertProvenanceSchema>;
