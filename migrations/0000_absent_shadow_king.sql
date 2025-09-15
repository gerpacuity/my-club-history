CREATE TABLE "book_projects" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar NOT NULL,
	"description" text,
	"keywords" text[],
	"context" text,
	"status" varchar DEFAULT 'active' NOT NULL,
	"share_id" varchar DEFAULT substr(md5(random()::text), 1, 10) NOT NULL,
	"admin_password" varchar DEFAULT concat('hero-', floor(random() * 10000)::text) NOT NULL,
	"cover_image_url" varchar,
	"created_by" varchar NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "book_projects_share_id_unique" UNIQUE("share_id")
);
--> statement-breakpoint
CREATE TABLE "chapters" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_project_id" varchar NOT NULL,
	"title" varchar NOT NULL,
	"content" text,
	"status" varchar DEFAULT 'draft' NOT NULL,
	"source_interviews" text,
	"chapter_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "comments" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" varchar NOT NULL,
	"paragraph_index" integer NOT NULL,
	"user_id" varchar NOT NULL,
	"content" text NOT NULL,
	"type" varchar DEFAULT 'comment' NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" varchar,
	"title" varchar NOT NULL,
	"period" varchar,
	"location" varchar,
	"contributor" varchar,
	"file_path" varchar,
	"extract_intent" boolean DEFAULT false NOT NULL,
	"status" varchar DEFAULT 'uploaded' NOT NULL,
	"external_ocr_needed" boolean DEFAULT false NOT NULL,
	"external_ocr_text" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "extractions" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"section_id" varchar,
	"doc_id" varchar,
	"page_number" integer,
	"ocr_provider" varchar NOT NULL,
	"text" text,
	"confidence" varchar,
	"tokens_used" integer,
	"extraction_type" varchar DEFAULT 'section',
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "pages" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"doc_id" varchar NOT NULL,
	"page_num" integer NOT NULL,
	"width" integer,
	"height" integer,
	"thumb_url" varchar
);
--> statement-breakpoint
CREATE TABLE "provenance" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"story_id" varchar NOT NULL,
	"page_id" varchar NOT NULL,
	"bbox" text NOT NULL,
	"char_start" integer NOT NULL,
	"char_end" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sections" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"doc_id" varchar NOT NULL,
	"page_id" varchar NOT NULL,
	"bbox" text NOT NULL,
	"preview_text" text,
	"section_type" varchar,
	"relevance_score" integer,
	"selected" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stories" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"doc_id" varchar NOT NULL,
	"title" varchar,
	"text" text,
	"section_ids" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "submissions" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" varchar NOT NULL,
	"book_project_id" varchar,
	"title" varchar NOT NULL,
	"contributor_name" varchar NOT NULL,
	"credit_name" varchar NOT NULL,
	"time_period" varchar,
	"location" varchar,
	"notes" text,
	"attribution_metadata" text,
	"attribution_summary" text,
	"has_consent" boolean DEFAULT false NOT NULL,
	"content_type" varchar DEFAULT 'text' NOT NULL,
	"raw_url" varchar,
	"extracted_text" text,
	"processing_status" varchar DEFAULT 'ready' NOT NULL,
	"processing_mode" varchar DEFAULT 'legacy' NOT NULL,
	"status" varchar DEFAULT 'uploaded' NOT NULL,
	"moderation_status" varchar DEFAULT 'pending',
	"moderation_notes" text,
	"moderated_by" varchar,
	"moderated_at" timestamp,
	"audio_file_path" varchar,
	"original_filename" varchar,
	"source_type" varchar DEFAULT 'upload' NOT NULL,
	"source_url" varchar,
	"source_metadata" text,
	"retrieved_at" timestamp,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar NOT NULL,
	"password" varchar,
	"name" varchar,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "book_projects" ADD CONSTRAINT "book_projects_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapters" ADD CONSTRAINT "chapters_book_project_id_book_projects_id_fk" FOREIGN KEY ("book_project_id") REFERENCES "public"."book_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extractions" ADD CONSTRAINT "extractions_section_id_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."sections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extractions" ADD CONSTRAINT "extractions_doc_id_documents_id_fk" FOREIGN KEY ("doc_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_doc_id_documents_id_fk" FOREIGN KEY ("doc_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provenance" ADD CONSTRAINT "provenance_story_id_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provenance" ADD CONSTRAINT "provenance_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sections" ADD CONSTRAINT "sections_doc_id_documents_id_fk" FOREIGN KEY ("doc_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sections" ADD CONSTRAINT "sections_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stories" ADD CONSTRAINT "stories_doc_id_documents_id_fk" FOREIGN KEY ("doc_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_book_project_id_book_projects_id_fk" FOREIGN KEY ("book_project_id") REFERENCES "public"."book_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_moderated_by_users_id_fk" FOREIGN KEY ("moderated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;