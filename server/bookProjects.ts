import { eq } from "drizzle-orm";
import { db } from "./db";
import { bookProjects, submissions, chapters } from "@shared/schema";
import type { BookProject, NewBookProject } from "@shared/schema";

export class BookProjectService {
  async createProject(data: NewBookProject, userId: string): Promise<BookProject> {
    const [project] = await db
      .insert(bookProjects)
      .values({
        ...data,
        created_by: userId,
      })
      .returning();
    
    return project;
  }

  async getAllProjects(): Promise<BookProject[]> {
    return db.select().from(bookProjects);
  }

  async getProjectById(id: string): Promise<BookProject | undefined> {
    const [project] = await db
      .select()
      .from(bookProjects)
      .where(eq(bookProjects.id, id));
    
    return project;
  }

  async updateProject(id: string, data: Partial<NewBookProject>): Promise<BookProject | undefined> {
    const [project] = await db
      .update(bookProjects)
      .set({
        ...data,
        updated_at: new Date(),
      })
      .where(eq(bookProjects.id, id))
      .returning();
    
    return project;
  }

  async deleteProject(id: string): Promise<void> {
    // First delete all associated chapters to avoid foreign key constraint
    await db.delete(chapters).where(eq(chapters.book_project_id, id));
    
    // Then delete all associated submissions to avoid foreign key constraint
    await db.delete(submissions).where(eq(submissions.book_project_id, id));
    
    // Finally delete the project
    await db.delete(bookProjects).where(eq(bookProjects.id, id));
  }

  async getProjectStats(id: string) {
    const projectSubmissions = await db
      .select()
      .from(submissions)
      .where(eq(submissions.book_project_id, id));

    // Count unique contributors (by name)
    const uniqueContributors = new Set();
    projectSubmissions.forEach(submission => {
      if (submission.contributor_name) {
        uniqueContributors.add(submission.contributor_name);
      }
    });

    return {
      totalStories: projectSubmissions.length,
      contributors: uniqueContributors.size,
      transcribed: projectSubmissions.filter(s => s.status === 'transcribed').length,
      processing: projectSubmissions.filter(s => s.status === 'transcribing').length,
      uploaded: projectSubmissions.filter(s => s.status === 'uploaded').length,
    };
  }
}

export const bookProjectService = new BookProjectService();