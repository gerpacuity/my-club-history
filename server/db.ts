import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import * as schema from "@shared/schema";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

const sqlite = new Database("hero-books.db");
export const db = drizzle(sqlite, { schema });

// Initialize database tables
export async function initializeDatabase() {
  try {
    // Create tables manually since we can't use migrations
    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
        email TEXT NOT NULL UNIQUE,
        name TEXT,
        created_at INTEGER DEFAULT (unixepoch() * 1000)
      );

      CREATE TABLE IF NOT EXISTS submissions (
        id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
        user_id TEXT NOT NULL REFERENCES users(id),
        title TEXT NOT NULL,
        contributor_name TEXT NOT NULL,
        credit_name TEXT NOT NULL,
        time_period TEXT,
        location TEXT,
        notes TEXT,
        has_consent INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'uploaded',
        audio_file_path TEXT,
        transcription TEXT,
        chapter_draft TEXT,
        created_at INTEGER DEFAULT (unixepoch() * 1000),
        updated_at INTEGER DEFAULT (unixepoch() * 1000)
      );

      CREATE TABLE IF NOT EXISTS comments (
        id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
        submission_id TEXT NOT NULL REFERENCES submissions(id),
        paragraph_index INTEGER NOT NULL,
        user_id TEXT NOT NULL REFERENCES users(id),
        content TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'comment',
        created_at INTEGER DEFAULT (unixepoch() * 1000)
      );
    `);

    console.log("Database initialized successfully");
  } catch (error) {
    console.error("Database initialization error:", error);
  }
}
