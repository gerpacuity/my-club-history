import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import * as schema from "@shared/schema";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

// Helper function to generate readable share IDs
function generateShareId(): string {
  const adjectives = ['amazing', 'brave', 'creative', 'dynamic', 'elegant', 'friendly', 'golden', 'historic', 'inspiring', 'joyful'];
  const nouns = ['stories', 'memories', 'voices', 'tales', 'legacy', 'heritage', 'chronicle', 'history', 'archive', 'collection'];
  const adjective = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  const number = Math.floor(Math.random() * 1000);
  return `${adjective}-${noun}-${number}`;
}

const sqlite = new Database("hero-books.db");
// Enable foreign key constraints
sqlite.pragma('foreign_keys = ON');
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

      CREATE TABLE IF NOT EXISTS book_projects (
        id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
        title TEXT NOT NULL,
        description TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        share_id TEXT NOT NULL UNIQUE,
        cover_image_url TEXT,
        created_by TEXT NOT NULL REFERENCES users(id),
        created_at INTEGER DEFAULT (unixepoch() * 1000),
        updated_at INTEGER DEFAULT (unixepoch() * 1000)
      );

      CREATE TABLE IF NOT EXISTS submissions (
        id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
        user_id TEXT NOT NULL REFERENCES users(id),
        book_project_id TEXT REFERENCES book_projects(id),
        title TEXT NOT NULL,
        contributor_name TEXT NOT NULL,
        credit_name TEXT NOT NULL,
        time_period TEXT,
        location TEXT,
        notes TEXT,
        attribution_metadata TEXT,
        attribution_summary TEXT,
        has_consent INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'uploaded',
        moderation_status TEXT DEFAULT 'pending',
        moderation_notes TEXT,
        moderated_by TEXT REFERENCES users(id),
        moderated_at INTEGER,
        audio_file_path TEXT,
        transcript TEXT,
        created_at INTEGER DEFAULT (unixepoch() * 1000),
        updated_at INTEGER DEFAULT (unixepoch() * 1000)
      );

      CREATE TABLE IF NOT EXISTS chapters (
        id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
        book_project_id TEXT NOT NULL REFERENCES book_projects(id),
        title TEXT NOT NULL,
        content TEXT,
        status TEXT NOT NULL DEFAULT 'draft',
        source_interviews TEXT,
        chapter_order INTEGER NOT NULL DEFAULT 0,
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

    // Add new columns for URL import support if they don't exist
    try {
      sqlite.exec(`
        ALTER TABLE submissions ADD COLUMN source_type TEXT DEFAULT 'upload';
      `);
    } catch (error) {
      // Column might already exist, ignore error
    }

    try {
      sqlite.exec(`
        ALTER TABLE submissions ADD COLUMN source_url TEXT;
      `);
    } catch (error) {
      // Column might already exist, ignore error
    }

    try {
      sqlite.exec(`
        ALTER TABLE submissions ADD COLUMN source_metadata TEXT;
      `);
    } catch (error) {
      // Column might already exist, ignore error
    }

    try {
      sqlite.exec(`
        ALTER TABLE submissions ADD COLUMN retrieved_at INTEGER;
      `);
    } catch (error) {
      // Column might already exist, ignore error
    }

    try {
      sqlite.exec(`
        ALTER TABLE submissions ADD COLUMN original_filename TEXT;
      `);
    } catch (error) {
      // Column might already exist, ignore error
    }

    try {
      sqlite.exec(`
        ALTER TABLE submissions ADD COLUMN file_type TEXT;
      `);
    } catch (error) {
      // Column might already exist, ignore error
    }

    // Add share_id column to book_projects if it doesn't exist
    try {
      sqlite.exec(`
        ALTER TABLE book_projects ADD COLUMN share_id TEXT;
      `);
    } catch (error) {
      // Column might already exist, ignore error
    }

    // Generate share_ids for existing projects that don't have one
    try {
      const projectsWithoutShareId = sqlite.prepare(`
        SELECT id FROM book_projects WHERE share_id IS NULL
      `).all();

      for (const project of projectsWithoutShareId) {
        const shareId = generateShareId();
        sqlite.prepare(`
          UPDATE book_projects SET share_id = ? WHERE id = ?
        `).run(shareId, project.id);
      }
    } catch (error) {
      console.error("Error generating share IDs:", error);
    }

    console.log("Database initialized successfully");
  } catch (error) {
    console.error("Database initialization error:", error);
  }
}
