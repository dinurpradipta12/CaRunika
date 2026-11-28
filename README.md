# Carousel Studio

**Carousel Studio** is a local-first, AI-powered carousel content production workspace built for creators, strategists, designers, and teams. It unifies ideation, scriptwriting, visual direction, Fabric.js canvas editing, multi-brand management, quality checking, batch generation, and native-resolution export in one minimalist workspace — with **zero login required**.

---

## Core Capabilities

- **Local-First Architecture (Dexie.js + IndexedDB)**: Projects, slides, uploaded images, reference moodboards, custom fonts, brands, version history snapshots, and content library items persist locally and work completely offline.
- **No Manual Login**: Opens directly with a personalized local workspace greeting (`Selamat pagi/siang/sore/malam, {Name}!`). Optional cloud sync uses silent Supabase Anonymous Auth in the background.
- **Fabric.js Interactive Canvas Editor**:
  - Three-panel layout: Left Creation Rail, Center Fabric Canvas Stage, Contextual Right Properties Panel, and Bottom Slide Filmstrip.
  - Text (`heading`, `paragraph`, `text`), shapes (`rect`, `circle`, `line`, `divider`), uploaded images, brand logos, and custom SVG assets.
  - Layer management (rename, reorder, hide, lock, group, ungroup), Align & Distribute, Undo/Redo history, Copy/Paste Slide, Copy/Paste Style, and keyboard shortcuts.
- **Modular Template & Layout Engine**:
  - 11 template categories (*Editorial Minimalist, Educational, Corporate, Pastel Modern, Typography Focus, Data & Statistics, Storytelling, Comparison, Listicle, Quote, Tutorial*).
  - 10 responsive layout engines (`editorial-cover`, `editorial-content`, `big-typography`, `numbered-list`, `quote`, `comparison`, `statistics`, `image-text`, `full-image`, `cta-closing`) applicable to current, selected, or all slides.
- **Universal Import Engine**:
  - Auto-detects and parses **CSV** (with column mapping & multi-project batch support), **TXT** (`PROJECT:` / `SLIDE N` or v1 `--- [layout:]` format), **JSON** (Zod canonical schema validated), and pasted AI outputs.
  - Includes downloadable templates in `public/templates/`.
- **AI Content Intelligence & Provider Adapter Architecture**:
  - **Prompt-Based Mode** (always functional without any API key): generates structured Ideas, 6 Angles, 6 Hook types, flexible Storylines, Canonical JSON Scripts, Rewrites, 7-point Content Evaluations, Slide Shortening, Visual Direction, and Captions, plus Copy Prompt / Copy JSON Schema / Copy Complete Instruction / Download Prompt TXT.
  - **API Mode**: `GeminiProvider` (default when configured), `OpenAIProvider`, and `GrokProvider` via secure Supabase Edge Functions.
- **Quality Checker & Reference Image System**:
  - Audits Text Quality, Design Quality (contrast, bounds, overflow, font consistency), and Carousel Quality before export with click-to-jump and explicit fix suggestions.
  - Stores reference moodboard images with design notes, local dominant-palette extraction, and optional AI Vision analysis.
- **Batch Carousel Generator**:
  - Converts multi-project CSVs or multiple script files into separate saved projects and supports one-click Batch ZIP export.
- **Advanced Export Center**:
  - Renders slides via an offscreen `fabric.StaticCanvas` pipeline at native pixel dimensions (`1080×1350`, `1080×1080`, `1080×1920`, or Custom `W×H`) to **PNG**, **JPG**, multi-page **PDF**, and **ZIP** (with optional canonical `project.json`), with progress tracking and retry for failed slides.
- **Custom Font Manager & Multi-Brand Workspace**:
  - Upload `TTF`, `OTF`, `WOFF`, `WOFF2` fonts stored directly in IndexedDB so fonts remain available across sessions, plus missing-font warnings and local system font scanning.
- **Global Theme Engine**:
  - 6 themes: *Light*, *Dark*, *Soft White*, *Pastel White*, *Pastel Purple*, and *Custom Theme* powered by semantic CSS variables.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS v4, Zustand, React Router, Lucide React
- **Canvas & Export**: Fabric.js v6, `jspdf`, `jszip`, `file-saver`
- **Local Storage & Validation**: Dexie.js (IndexedDB), Zod, PapaParse
- **Cloud (Optional)**: Supabase PostgreSQL, Supabase Storage, Supabase Edge Functions (Deno), Anonymous Auth
- **Testing**: Vitest, React Testing Library, `fake-indexeddb`, Playwright

---

## Running Locally

### 1. Install Dependencies
```bash
pnpm install
```

### 2. Start Development Server
```bash
pnpm run dev
```
Open `http://localhost:5173`. The app runs out of the box in **Local-First + Prompt-Based Mode** with zero environment variables required.

### 3. Build for Production
```bash
pnpm run typecheck
pnpm run build
pnpm run preview
```

---

## Environment Configuration (`.env.local` vs Supabase Secrets)

Copy `.env.example` to `.env.local` **only if** you want optional Supabase cloud sync and API-mode AI Edge Functions:

```env
# Put ONLY public client settings in .env.local (never AI provider API keys!)
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

> **Security Rule**: Never place `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `XAI_API_KEY` in `.env.local` or any `VITE_*` variable. All AI provider secrets live strictly server-side in Supabase Edge Function secrets.

---

## Supabase Setup Guide (Optional)

1. **Create a Supabase Project** and enable **Anonymous Sign-Ins** under **Authentication → Providers → Anonymous Sign-Ins**.
2. **Apply Database Migrations**:
   Run [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql) in the Supabase SQL Editor or via CLI:
   ```bash
   supabase db push
   ```
   This creates all 9 tables (`profiles`, `brands`, `projects`, `project_versions`, `templates`, `content_library`, `user_assets`, `user_fonts`, `sync_metadata`), indexes, `updated_at` triggers, owner-only RLS policies, and the 4 private Storage buckets (`carousel-assets`, `carousel-fonts`, `carousel-references`, `carousel-thumbnails`).
3. **Deploy Edge Functions**:
   ```bash
   supabase functions deploy ai-generate
   supabase functions deploy ai-rewrite
   supabase functions deploy ai-evaluate
   supabase functions deploy sync-project
   supabase functions deploy upload-asset
   ```
4. **Configure AI Provider Secrets** (set whichever providers you want to enable):
   - **Enable Google Gemini (Default)**:
     ```bash
     supabase secrets set GEMINI_API_KEY=your_gemini_key
     ```
   - **Enable OpenAI**:
     ```bash
     supabase secrets set OPENAI_API_KEY=your_openai_key
     ```
   - **Enable xAI Grok**:
     ```bash
     supabase secrets set XAI_API_KEY=your_xai_key
     ```

> **Important Note on Anonymous Auth Recovery**: Because Carousel Studio intentionally skips manual login screens, anonymous cloud identities are bound to the current browser profile. Before clearing browser data or switching devices, download a full workspace backup in **Settings → Storage & Sync → Export Full Backup (.JSON)**.

---

## Workflows Guide

### Using Prompt-Based Mode (No API Required)
1. Go to **AI Studio → Prompt Mode Export**.
2. Fill in Topic, Audience, Objective, Platform, Tone, Slide Count, and Visual Style.
3. Click **Copy Complete Instruction** (or **Download Prompt TXT**) and paste into Gemini, ChatGPT, or Grok.
4. Paste the AI's JSON response into the **Paste External AI JSON Output** box and click **Parse JSON & Open Editor**.

### Importing Scripts (CSV / TXT / JSON)
1. Open **Universal Import** (`/import`).
2. Download the sample CSV, TXT, or JSON template if needed.
3. Upload a file or paste content directly. For CSV files, adjust column mappings if your headers differ.
4. Review and edit parsed slides in the live preview table, pick a design template & Brand Kit, and click **Create Project & Open Editor**.

### Creating & Editing a Carousel
- Click **New Carousel** (`/create`) to start from Blank, Template, AI, or Import.
- Inside the Editor (`/editor/:projectId`), double-click text on the canvas to edit directly, or use the **Right Properties Panel** for fonts, weights, colors, alignment, spacing, opacity, rotation, and shadows.
- Manage elements in **Layers** (rename, lock, hide, reorder, group/ungroup) and slides in the bottom filmstrip (add, duplicate, copy/paste slide, copy/paste style, drag-and-drop reorder).
- Run **Quality** before exporting to catch text overflow, low contrast, out-of-bounds elements, or missing CTAs.

### Exporting
- Click **Export** in the Editor toolbar.
- Choose target dimensions (`1080×1350`, `1080×1080`, `1080×1920`, or Custom `W×H`) and format (**PNG**, **JPG**, **PDF**, or **ZIP**).
- Select Current Slide, Selected Slides, or All Slides and click **Export**.

---

## Testing

```bash
# Unit & Integration Tests (Vitest + React Testing Library + fake-indexeddb)
pnpm run test

# End-to-End Tests (Playwright)
pnpm run test:e2e
```
