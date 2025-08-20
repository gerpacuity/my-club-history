# **Replit Agent Prompt Script – Hero Books MVP**

**System Context (for the AI Agent):**
We are building a first-pass MVP for the **Hero Books platform**, which transforms how community history books are created.

* Volunteers upload **audio recordings, photos, and stories**.
* AI transcribes and synthesises those into **draft chapters**.
* Communities review and validate content for accuracy.

The MVP must prove the loop: **raw uploads → AI draft → community review** in a single workflow.

**Target**: Steps 2-4 of production workflow (Content Research & Collection → Content Creation → Editorial & Quality Control)

## **Development Directives**

1. **Overall Architecture**
   * Build a **single full-stack web app** in Replit (React/Next.js frontend + Node.js backend).
   * Treat each core function (transcription, synthesis, storage, notifications) as a **service wrapper** with a clear interface.
   * Do **not** hard-code vendor APIs; create config files/env vars to swap providers if needed.

2. **Data Layer**
   * Use Supabase or Firebase as JSON-friendly storage.
   * Schema should be **flexible but structured** - define expected fields for each content type but allow extensions.
   * Include status tracking for workflow steps (`"status": "uploaded"`, `"transcribing"`, `"ready_for_review"`).
   * Support contributor attribution and a rights flag (`"contributor": "John Murphy"`, `"rights": "ok_to_publish"`).

3. **Starting Integrations**
   * **Transcription**: Whisper API (optimized for Irish accent handling)
   * **Content Synthesis**: GPT-5 API (latest model with enhanced reasoning)
   * **Platform**: Single OpenAI account for both services
   * **Resilience**: Each service wrapper should have consistent interface and graceful fallback handling

4. **Core Modules to Implement**

   **Volunteer Contribution Portal**
   * Web UI for uploads: audio, images, text stories.
   * Authentication: simple (email/password or magic link).
   * Progress tracker (e.g., "2 of 5 interviews uploaded").
   * Mobile-first layout.

   **Transcription Service**
   * Accept audio in common formats.
   * Run transcription via Whisper API.
   * Post-process transcript with GPT-5 to clean filler words and handle Irish dialects.
   * Return JSON: `{ transcript, cleaned_text, metadata }`.

   **Digital Shoebox (Content Collection)**
   * Upload photos/docs with metadata form ("who, when, what significance").
   * Optional OCR for text in scanned docs.
   * Store file + metadata together.

   **AI Synthesis Engine**
   * Input: transcripts, stories, photos (metadata).
   * Output: draft chapter text (Hero Books style).
   * Style enforcement via prompt template file (editable, not hard-coded).
   * Save drafts with versioning.

   **Community Review Layer**
   * Simple web reader for draft chapters.
   * Inline comments per section.
   * Approve/reject toggles.
   * Optional notifications (email/SMS via pluggable service like Twilio).

5. **Cross-Cutting Concerns**
   * **Status-driven workflow**: Use database status flags rather than direct API waterfalls (upload changes status → background process picks up → updates status).
   * **Service interfaces**: All external services return consistent format: `{ success: true/false, data: {...}, error: null }`.
   * **Visual feedback**: Clear progress indicators for async operations ("Uploading..." → "Transcribing..." → "Ready for Review").
   * **Basic logging**: Log all API calls, status changes, and errors for debugging.
   * UX must be minimal and simple, tested against "volunteers comfortable with WhatsApp."

---

## **Development Best Practices**

* **Stack Versions**: Use stable, locked versions (Node 20 LTS, Next.js 14+) to prevent silent breaks.
* **Dev Setup**: Include setup script that handles environment variables and database initialization.
* **Error Handling**: Implement basic logging and graceful degradation from day one.
* **Mobile Testing**: Test core workflow on mobile devices with slow connections.
* **Health Checks**: Include simple endpoint to verify system status.

---

## **Immediate Build Tasks (MVP)**

1. Scaffold project repo with React frontend + Node.js backend.
2. Implement **upload portal** with audio/image/text upload, stored in Supabase.
3. Add **transcription pipeline** (Whisper API + GPT-5 cleanup).
4. Implement **basic synthesis engine** (transcript → draft text, using GPT-5).
5. Build **review UI** to display draft chapter + allow inline comments.

---

## **Non-Goals (for this build)**

* Do not implement full publishing layout automation.
* Do not build multi-club orchestration dashboards.
* Do not optimise performance beyond MVP needs.

---

### **Prompt to Replit Agent**

*"You are building a first-pass MVP for the Hero Books platform. Use the functional spec above to scaffold a single full-stack web app in Replit. Ensure all external APIs are abstracted via service wrappers with consistent interfaces and status-driven workflows rather than direct API waterfalls. Prioritise the happy path: volunteer uploads audio → status-driven transcription pipeline → GPT-5 synthesis → reviewer UI with clear progress feedback. Build for mobile-first use with stable, locked dependencies, include basic error handling and logging, and make the UX as simple as WhatsApp. Use OpenAI's Whisper API for transcription and GPT-5 API for content synthesis with graceful fallback handling."*