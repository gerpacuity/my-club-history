# Hero Books MVP - Community History Platform

## Project Overview
A full-stack community history book platform that transforms volunteer uploads into AI-drafted chapters for community review. Real workflow: audio upload → Whisper transcription → GPT-5 synthesis → community review.

## Architecture Decisions
- **Stack**: React frontend + Express.js backend (FULLSTACK_JS template)
- **Database**: Supabase (PostgreSQL + Auth + Storage)
- **AI Services**: OpenAI GPT-5 + Whisper API (real integration, no mocks)
- **Authentication**: Supabase Auth (magic link)
- **File Storage**: Supabase Storage with signed URLs
- **Workflow**: Status-driven event loops (uploaded → transcribing → transcribed → drafting → pending_review)

## Technical Specifications
- **File Limits**: 100MB max audio files with intelligent chunking
- **Audio Processing**: ffmpeg-based chunking (20-25min segments), normalize & downsample to mono/16kHz before Whisper
- **Chunked Processing**: Large files automatically split for AI processing, results recombined
- **Mobile-First**: ≤3 screens design, Slow 3G performance target (≤15s)
- **Fallbacks**: Local Whisper backup for OpenAI rate limits
- **Rights Management**: Standard consent checkbox + contributor attribution

## Core Modules
1. **Volunteer Portal**: File upload + browser recording, progress tracking
2. **Transcription Service**: Whisper API with GPT-5 cleanup for Irish accents
3. **AI Synthesis**: GPT-5 chapter drafts with Hero Books style prompting
4. **Review Interface**: Paragraph-level comments + approve/reject workflow
5. **Status Dashboard**: Real-time progress indicators for all submissions

## User Preferences
- Real API integration required (no mock data)
- Direct-to-storage uploads via Supabase signed URLs
- Adapter pattern for provider switching
- Comprehensive logging for debugging

## Build Status
- **Started**: December 2024
- **Current Phase**: Initial scaffold and setup

## Recent Changes
- Project initialized with technical specifications
- Architecture decisions finalized based on detailed requirements
- Increased file size limit from 20MB to 100MB (December 2024)
- Implemented audio chunking pipeline with FFmpeg for large file processing
- Added AudioProcessor service for intelligent audio segmentation
- Updated Whisper integration to handle chunked processing and recombination