import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = sqliteTable("users", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  email: text("email").notNull().unique(),
  name: text("name"),
  created_at: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

export const submissions = sqliteTable("submissions", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  user_id: text("user_id").references(() => users.id).notNull(),
  title: text("title").notNull(),
  contributor_name: text("contributor_name").notNull(),
  credit_name: text("credit_name").notNull(),
  time_period: text("time_period"),
  location: text("location"),
  notes: text("notes"),
  has_consent: integer("has_consent", { mode: "boolean" }).notNull().default(false),
  status: text("status").notNull().default('uploaded'), // uploaded -> transcribing -> transcribed
  audio_file_path: text("audio_file_path"), // Object storage path
  transcription: text("transcription"), // Whisper result - final transcript ready for use
  chapter_draft: text("chapter_draft"), // Will be removed - chapters handled separately
  created_at: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  updated_at: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// New table for chapters (separate from interviews)
export const chapters = sqliteTable("chapters", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  title: text("title").notNull(),
  content: text("content"), // GPT-5 synthesized chapter content
  status: text("status").notNull().default('draft'), // draft -> review -> approved
  source_interviews: text("source_interviews"), // JSON array of submission IDs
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

export const insertSubmissionSchema = createInsertSchema(submissions).omit({
  id: true,
  user_id: true,
  status: true,
  audio_file_path: true,
  transcription: true,
  chapter_draft: true,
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
export type InsertUser = z.infer<typeof insertUserSchema>;

export type Submission = typeof submissions.$inferSelect;
export type InsertSubmission = z.infer<typeof insertSubmissionSchema>;

export type Chapter = typeof chapters.$inferSelect;
export type InsertChapter = z.infer<typeof insertChapterSchema>;

export type Comment = typeof comments.$inferSelect;
export type InsertComment = z.infer<typeof insertCommentSchema>;
