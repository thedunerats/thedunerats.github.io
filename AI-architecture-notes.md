# Personal AI Assistant — Architecture Notes

Exported from session on 2026-12-21.

---

## 1. Initial Idea — "Ask Richard" Portfolio Assistant

Suggested as a feature that would make the site genuinely stand out. A floating chat
widget (or a `chat <question>` command wired into the existing terminal) that answers
natural language questions about experience, skills, and availability.

Example interaction:

```
visitor@richard.dev:~$ ask what cloud platforms has richard used?
> Richard has worked with AWS (data pipelines at Principal), Azure
  (Kubernetes/microservices at JLG), and Docker across multiple roles.
```

### Why it makes sense for a portfolio
- Recruiters and collaborators can ask natural questions without reading the whole page
- Demonstrates API/ML integration skills
- Integrates naturally with the existing terminal easter egg
- Almost no personal sites have this

### Implementation path options considered

| Approach             | Cost              | Complexity | Backend needed? |
|----------------------|-------------------|------------|-----------------|
| Cloudflare Workers AI (Llama 3.1 8B) | Free tier | Low | No (edge function) |
| Vercel Edge Function + OpenAI (gpt-4o-mini) | ~$0.01/1k visitors | Low | Vercel deploy |
| Groq + React (llama-3.1-8b, free API) | Free | Low | No (Groq key ok client-side) |
| Transformers.js in-browser RAG | Free forever | High | No (100% static) |

**Recommendation:** Groq free tier is the sweet spot — fastest inference available,
free, and can be called from the browser for a portfolio context. Prepopulate a system
prompt with the resume as context.

The easiest starting point: add `ask <question>` to the existing terminal. The
terminal infrastructure already exists — it's just one new command that calls an API
and streams the response into the terminal output.

---

## 2. Requirement: Personally Edit / Train the Model in Post

The goal: be able to update what the AI knows (new job, new project, change tone)
WITHOUT redeploying the site, and potentially adjust how the AI sounds over time.

### Key distinction

| Goal                                      | What you actually need     | Complexity |
|-------------------------------------------|----------------------------|------------|
| Update what the AI **knows** about you    | Editable knowledge base (RAG) | Low     |
| Change how the AI **sounds**              | Fine-tuning                | Medium–High |

For a portfolio, you almost certainly want **both** — a RAG knowledge base you can
edit without redeploying, plus a tuned persona so it sounds like you.

### Proposed architecture

```
┌─────────────────────────────────────────────────────┐
│                   Your Portfolio                     │
│                                                      │
│  Terminal / Chat widget                              │
│         │                                            │
│         ▼                                            │
│  Edge function (Vercel / Cloudflare Worker)         │
│         │                                            │
│         ├─► Embeds the question                      │
│         ├─► Retrieves relevant chunks from Supabase  │
│         └─► Sends [system prompt + chunks + question]│
│             to Groq (or OpenAI fine-tuned model)     │
└─────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────┐
│              Admin Panel (password-protected)        │
│                                                      │
│  You edit these in a UI:                            │
│  ┌─────────────────┐   ┌────────────────────────┐  │
│  │  Knowledge docs  │   │  System prompt / voice  │  │
│  │  (bio, exp,      │   │  (tone, boundaries,     │  │
│  │  projects, FAQs) │   │  personality)           │  │
│  └─────────────────┘   └────────────────────────┘  │
│                                                      │
│  You review here:                                   │
│  ┌────────────────────────────────────────────────┐ │
│  │  Conversation log — what are people asking?    │ │
│  │  Flag bad answers, improve docs in response    │ │
│  └────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────┘
```

### The editable knowledge base (RAG side)

**Supabase** (free tier) is the ideal backend:
- Stores knowledge documents as rows in a table (bio, each job, each project, fun
  facts, FAQ pairs, etc.)
- Has built-in **pgvector** for semantic similarity search
- An admin page (password-protected) on the site itself lets you edit like a CMS
- Change your job? Update one row. New project? Add a row.
- **Zero redeployment needed**

Example knowledge table schema:

```
id | category   | title               | content                            | embedding
---+------------+---------------------+------------------------------------+----------
1  | experience | Airlock Digital     | "Software Engineer, Jun 2026..."   | [vector]
2  | skills     | Backend             | "Python, Java, Spring Boot..."     | [vector]
3  | faq        | Availability        | "Currently employed but open..."   | [vector]
4  | fun        | Personal            | "Outside of work I..."             | [vector]
```

### The persona layer (fine-tuning side)

**Option A — Prompt engineering** (start here):
Write a detailed system prompt stored in Supabase:

> "You are a conversational AI representing Richard Bassin's portfolio. You speak in
> first person as Richard. You are confident but not arrogant, technical but accessible.
> You never make up work history. If you don't know something, say so and suggest they
> use the contact form..."

You edit this in your admin panel; it takes effect immediately.

**Option B — OpenAI fine-tuning** (go here later):
Once you have ~50+ example conversations saved in your conversation log, export them
as training data and fine-tune `gpt-4o-mini`. Gives you a model that genuinely sounds
like you wrote it. Cost: roughly $5–20 for a portfolio-sized fine-tune.

### Phased build plan

| Phase | What                                | Complexity | Enables                          |
|-------|-------------------------------------|------------|----------------------------------|
| 1     | Supabase KB + Groq API + terminal   | Low        | Working AI, no admin yet         |
| 2     | Admin panel (CRUD KB + system prompt + logs) | Medium | Live updates, no redeploy |
| 3     | Fine-tuning pipeline                | Low-Med    | Genuine "Richard voice"          |

---

## 3. Requirement: Minimize External Model Calls + Free Tier Only

Revised architecture goal: avoid paying for LLM inference, run as much as possible
in the browser itself.

### Key insight

For a portfolio chatbot, 95% of real questions are "find the right fact and present it"
— not creative generation. This means **semantic search + structured templates** covers
almost everything without a generative LLM.

### Recommended free stack

```
┌────────────────────────────────────────────────────────────┐
│  BROWSER (zero API calls, everything cached after first load)│
│                                                            │
│  1. Transformers.js  ←── all-MiniLM-L6-v2 (25MB, cached) │
│     Embeds the user's question into a vector               │
│                                                            │
│  2. Cosine similarity against precomputed chunk vectors     │
│     Retrieves the 2-3 most relevant knowledge chunks        │
│                                                            │
│  3. Template formatter                                     │
│     Wraps retrieved text in a natural-sounding response    │
│                                                            │
│  4. (Optional) flan-t5-small (80MB, cached)               │
│     Only invoked for open-ended questions templates can't  │
│     handle cleanly. Synthesizes from retrieved chunks.     │
└────────────────────────────────────────────────────────────┘
```

**Total runtime cost: $0. No API calls. Works offline after first visit.**

### Tiered architecture

**Tier 1 — Fully static (simplest, start here)**

Knowledge base as a markdown directory in the repo:

```
knowledge/
  bio.md
  skills.md
  experience-airlock.md
  experience-principal.md
  experience-jlg.md
  experience-wellsfargo.md
  experience-revature.md
  projects.md
  faq.md          ← "Is Richard available?" etc.
  personality.md  ← fun facts, voice, what NOT to say
```

A build script (`npm run embed`) embeds all files at build time using
`all-MiniLM-L6-v2`, outputs `knowledge-vectors.json` baked into the bundle.

Update cycle: edit markdown file → git commit → ~30s auto-deploy on Netlify.

**Tier 2 — Live updates without redeploying**

Add Supabase free tier:
- Knowledge docs stored with pgvector embeddings
- Supabase Edge Function re-embeds new/updated docs using their built-in `gte-small`
  model (free, no external API call)
- Password-protected `/admin` page on the site becomes the editing UI
- Next visitor's question immediately hits the updated knowledge

**What "training" actually means in this model:**

| What you want                        | How to do it free                            |
|--------------------------------------|----------------------------------------------|
| AI knows new facts                   | Add/edit a markdown doc, re-embed            |
| AI sounds more like you              | Edit `personality.md` — injected as system prompt |
| AI refuses certain questions         | Add a `boundaries.md` constraint doc         |
| AI gets better at weird questions    | Log conversations → export → fine-tune       |
| Completely offline persona           | Fine-tune Phi-3.5-mini locally, export to ONNX, serve via Transformers.js |

### Performance of in-browser FEM by mesh size

| Mesh size | Elements | JS performance    | WebGPU performance |
|-----------|----------|-------------------|--------------------|
| Tiny      | ~100     | < 1 second        | < 1ms              |
| Small     | ~1,000   | 1-5 seconds       | ~10ms              |
| Medium    | ~10,000  | 30-120 seconds    | ~100ms             |
| Large     | ~100,000 | Hours (infeasible)| ~1-2 seconds       |

---

## 4. Security / .gitignore Considerations

Since the GitHub repo is public (linked from the site), certain files need protection.

### The fundamental client-side constraint

Anything prefixed `VITE_` gets **baked directly into the JavaScript bundle** at build
time. Anyone can find it in DevTools → Network → JS chunk. The `.gitignore` is a
secondary concern — the bundle itself is public.

### What is and isn't safe

| Secret                          | Visible in bundle? | Safe?                         |
|---------------------------------|--------------------|-------------------------------|
| `VITE_SUPABASE_URL`             | Yes                | ✅ URLs are public by design  |
| `VITE_SUPABASE_ANON_KEY`        | Yes                | ✅ Protected by RLS policies  |
| `SUPABASE_SERVICE_ROLE_KEY`     | —                  | ⛔ Never in Vite code         |
| Admin passwords                 | —                  | ⛔ Use Supabase Auth instead  |
| `OPENAI_API_KEY`                | —                  | ⛔ Only in edge functions     |

### Current .gitignore gap

The existing `.gitignore` **does not exclude `.env` files**. This must be fixed before
creating any credential files. Add:

```
.env
.env.local
.env.production
.env.*.local
```

Also create a `.env.example` (committed) showing what variables are needed:

```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
# Service role key — only used in edge functions, never in Vite code
SUPABASE_SERVICE_ROLE_KEY=
```

### For admin panel authentication

Use **Supabase Auth** (email/password, free tier) rather than storing a password
anywhere in the codebase. Admin logs in via Supabase's auth flow; the anon key +
Row Level Security policies enforce access control.

---

## 5. Deployment Note — Netlify vs GitHub Pages

A `netlify.toml` has already been created at the repo root. Netlify is required for:
- Edge functions (for the Supabase admin embedding endpoint)
- Server-side environment variables that never touch the bundle
- The `/admin` route with proper auth

The migration is zero-downtime since there is no custom domain — `thedunerats.github.io`
stays live the entire time and Netlify gives a separate `*.netlify.app` URL to verify
before switching.

**netlify.toml (already in repo):**

```toml
[build]
  base    = "cv-website"
  command = "npm run build"
  publish = "dist"

[build.environment]
  NODE_VERSION = "20"

[[redirects]]
  from   = "/*"
  to     = "/index.html"
  status = 200
```

---

## 6. Recommended First Implementation Steps

1. Fix `.gitignore` to exclude `.env` files  
2. Create `.env.example`  
3. Set up Supabase project (free tier):
   - Enable pgvector extension
   - Create `knowledge_docs` table with embedding column
   - Create `conversations` table for logging
4. Write `scripts/embed.ts` — embeds all `knowledge/*.md` files at build time  
5. Add `ask <question>` command to the existing terminal (Tier 1 — static JSON vectors)  
6. Add Supabase vector search as a Tier 2 upgrade (live admin updates)  
7. Build password-protected `/admin` page using Supabase Auth  
8. (Later) Export conversation log → fine-tune `gpt-4o-mini` for persona  
