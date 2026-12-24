# Blueprint: AI Product-to-Execution Platform (Phase 1)

Turns an unstructured product brief into a structured, reviewable Product Requirements Document:
functional and non-functional requirements, epics, user stories and acceptance criteria.

Phase 1 covers authentication, organizations with role-based access, projects, product briefs,
AI PRD generation with server-side validation, PRD review/editing/versioning/approval, and a dashboard.
Phases 2 (execution engine) and 3 (integrations) are **not** implemented; the architecture leaves room for them (see [Extending](#extending-to-phases-2-and-3)).

---

## Contents

- [Quick start](#quick-start)
- [Configuring the LLM](#configuring-the-llm)
- [Repository structure](#repository-structure)
- [Architecture](#architecture)
- [Authentication](#authentication)
- [PRD generation workflow](#prd-generation-workflow)
- [Database schema](#database-schema)
- [API reference](#api-reference)
- [Environment variables](#environment-variables)
- [Testing](#testing)
- [Known limitations](#known-limitations)

---

## Quick start

### With Docker Compose (MongoDB + backend + frontend)

```bash
cp .env.example .env
# Set JWT_ACCESS_SECRET and JWT_REFRESH_SECRET (openssl rand -base64 48), and the LLM settings below.
docker compose up --build
```

- App: http://localhost:5173
- API: http://localhost:4000/api (health: `/api/health`)
- MongoDB: `mongodb://localhost:27017/ai_platform`

The compose stack runs the **development** targets (hot reload; `src/` folders are bind-mounted).
Images are rebuilt on every `docker compose up` (`pull_policy: build`), so new npm dependencies are always
installed. MongoDB data (`mongo-data`) and uploaded documents (`backend-uploads`) live in named volumes that
survive rebuilds and `docker compose down`; only `docker compose down -v` deletes them.

File watching polls by default because Docker Desktop bind mounts often don't deliver change events. Set
`DOCKER_FILE_POLLING=false` in your shell (or `.env`) to turn polling off on Linux.

If the app looks out of date after pulling or switching branches:

```bash
git branch --show-current && git log --oneline -1   # is the code you expect checked out?
docker compose up --build -d                          # rebuild images and recreate containers
docker compose logs backend --tail 50                 # backend must reach "API listening on :4000"
```

Then hard-refresh the browser (Ctrl+Shift+R / Cmd+Shift+R).
Both Dockerfiles also have a `prod` target (compiled backend as a non-root user; frontend as static files behind nginx, which proxies `/api`).

### Without Docker

Requirements: Node.js 22+, and MongoDB 7 (local, `docker run -p 27017:27017 mongo:7`, or Atlas).

```bash
# Backend
cd backend
cp ../.env.example .env        # edit secrets, MONGODB_URI, LLM settings
npm install
npm run dev                    # http://localhost:4000

# Frontend (new terminal)
cd frontend
npm install
npm run dev                    # http://localhost:5173, proxies /api to :4000
```

Then open http://localhost:5173, register, create an organization, create a project, write the brief and submit it.

---

## Configuring the LLM

PRD generation needs an LLM API key. **Without one, everything else works**, and generation returns
`503 AI_NOT_CONFIGURED` with a clear message. The UI shows a banner and disables the generate buttons. No fake output is ever produced.

| Provider | Settings |
|---|---|
| Google Gemini (default) | `GEMINI_API_KEY=...` and optionally `GEMINI_MODEL` (defaults to `gemini-3.8-flash`). `LLM_PROVIDER` can stay unset: Gemini is picked whenever `GEMINI_API_KEY` is present. |
| Anthropic Claude | `LLM_PROVIDER=anthropic`, `LLM_API_KEY=sk-ant-...`. `LLM_MODEL` defaults to `claude-opus-5-5`. |
| OpenAI or any OpenAI-compatible API (Azure proxy, Groq, Ollama, ...) | `LLM_PROVIDER=openai`, `LLM_API_KEY=...`, `LLM_MODEL=<model>`, optional `LLM_BASE_URL`. |

- **Gemini** uses the official `@google/genai` SDK (`backend/src/modules/ai/gemini.service.ts`) with JSON output (`responseMimeType: application/json` + `responseJsonSchema`) and maps blocked, truncated, invalid-key, unknown-model, quota and timeout failures to clear errors. `GeminiService` is reusable: `generateJson()` for any schema, `generatePrd()` for a validated PRD. The key is sent in a request header, only from the backend, and is redacted from error messages.
- **Gemini reliability.** Responses are streamed, so a long PRD no longer holds a silent connection open for minutes, which proxies, NAT and Node's 300-second header timeout can cut. The service retries only transient failures, with exponential backoff and full jitter, honouring Gemini's `RetryInfo` delay: dropped or refused connections, stalled or cut-off streams, timeouts, 408, 5xx and per-minute 429s. Invalid API keys, invalid requests, unknown models and exhausted daily (or zero) quotas fail on the first attempt with a message that says what to fix. Retries repeat only the model call; the PRD is saved once, by the run that started it, so a retried or late call can never add a duplicate version. Tune with `GEMINI_MAX_ATTEMPTS` (4), `GEMINI_STREAM_IDLE_TIMEOUT_MS` (120000), `GEMINI_TOTAL_TIMEOUT_MS` (2 x `LLM_TIMEOUT_MS`), `GEMINI_RETRY_BASE_DELAY_MS` (2000) and `GEMINI_RETRY_MAX_DELAY_MS` (30000). Each retry and final failure is logged with its cause (for example `ECONNRESET` or `503 UNAVAILABLE`), never the key.
- **Gemini model fallback.** Google's Gemini models are often overloaded and answer `503 UNAVAILABLE` for minutes at a time, so retrying the same model mostly waits for the same error. When `GEMINI_MODEL` is overloaded, out of quota, rate limited for longer than `GEMINI_RETRY_MAX_DELAY_MS`, or not available to your key, the next model in `GEMINI_FALLBACK_MODELS` (default `gemini-3.6-flash,gemini-3.5-flash-lite`) is used. The PRD records which model produced it. Set `GEMINI_FALLBACK_MODELS=` (empty) to turn this off.
- **Diagnosing Gemini errors.** `docker compose exec backend npm run gemini:check` (add `-- 10` for 10 requests per model) checks that your key can see each configured model, sends a few tiny requests to each without retries, and prints exactly what Google answered: HTTP status, Google's error status and message, quota and retry details, and timing. The key is never printed.
- **Anthropic** uses the official SDK with structured outputs (`output_config.format: json_schema`), streaming (PRDs are long), and server-side refusal fallbacks (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`), so a declined request is retried on a fallback model automatically. Remove `fallbacks`/`betas` in `anthropic.provider.ts` if you don't want that.
- **OpenAI-compatible** uses JSON mode with the schema in the prompt.
- Either way, the response is validated with Zod on the server before anything is saved.

`GET /api/ai/status` reports whether generation is configured (never the key).

---

## Repository structure

```
.
├── backend/
│   ├── src/
│   │   ├── app.ts / server.ts          Express app factory; boot, graceful shutdown
│   │   ├── config/                     env (Zod-validated), db, logger (pino), roles & permissions
│   │   ├── middleware/                 auth (JWT), authorize (org membership + permissions), validate (Zod), errorHandler
│   │   ├── modules/
│   │   │   ├── auth/                   register/login/google/refresh/logout, token + refresh-token store
│   │   │   ├── users/                  user model, profile, password change
│   │   │   ├── organizations/          orgs, members, roles, join codes
│   │   │   ├── projects/               projects, list/search/filter, dashboard stats
│   │   │   ├── requirements/           product brief, PRD, PRD versions, approval
│   │   │   └── ai/                     provider interface, Gemini service + Anthropic/OpenAI providers, PRD schema, prompt
│   │   ├── routes/index.ts             mounts all module routers under /api
│   │   └── utils/                      AppError, response envelope, ObjectId validation, in-process job runner
│   ├── tests/                          Vitest + Supertest against a real MongoDB
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── api/                        DTO types + TanStack Query hooks
│   │   ├── stores/auth.ts              Zustand session store (access token in memory)
│   │   ├── lib/api.ts                  fetch client: auth header, org header, single-flight token refresh
│   │   ├── components/ui/              shadcn/ui-style primitives (Radix + Tailwind + cva)
│   │   ├── components/prd/             PRD viewer/editor, version history
│   │   ├── components/                 app shell, guards, project list/forms, badges, empty states
│   │   └── pages/                      the 9 pages
│   ├── nginx.conf                      used by the prod image
│   └── Dockerfile
├── e2e/                                Playwright browser walkthrough of the whole workflow
├── docker-compose.yml
└── .env.example
```

Each backend module keeps the same layout: `*.routes.ts`, `*.controller.ts`, `*.service.ts`, `*.model.ts`, `*.validators.ts`.

---

## Architecture

**Modular monolith.** One Express/TypeScript service, split into modules that only talk through their services. No microservices, queues or Kubernetes in Phase 1.

**Request pipeline:** `helmet` → CORS (allow-list, credentials) → JSON (1 MB limit) → cookies → pino logging → route: `requireAuth` → `requireOrgMembership` → `requirePermission(...)` → `validate(zod)` → controller → service. Errors go to one handler that returns a consistent envelope:

```json
{ "success": true,  "data": { ... } }
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [{ "path": "email", "message": "..." }] } }
```

**Multi-tenancy.** Every tenant-owned document carries `organization`. The client sends the active organization in `X-Organization-Id`, but the server **never trusts it**: `requireOrgMembership` loads the caller's membership and role from MongoDB on every request, and every query is filtered by that organization. A project ID from another org returns `404` (not `403`), so other tenants' IDs can't be probed.

**Roles and permissions** (`backend/src/config/roles.ts`). Routes check permissions, not role names, so new modules only add permissions.

| Permission | Admin | Project Manager | Developer | Viewer |
|---|:-:|:-:|:-:|:-:|
| Read org, members, projects, PRDs | ✓ | ✓ | ✓ | ✓ |
| Create/edit projects, write briefs, generate/edit/approve PRDs | ✓ | ✓ | | |
| Delete projects, manage members and roles, edit org | ✓ | | | |

Developer and Viewer are both read-only in Phase 1; Developer gets execution permissions in Phase 2.

**Frontend.** React 19 + Vite + TypeScript + Tailwind v4. UI primitives follow shadcn/ui (Radix + `class-variance-authority` + `tailwind-merge`), written into `components/ui` the way the shadcn CLI would. Server state uses TanStack Query; the session uses Zustand. Route guards are only for UX; the backend enforces everything.

---

## Authentication

- **Passwords:** bcrypt (12 rounds). Rules: 8+ characters, with a letter and a number. Login returns the same message for an unknown email and a wrong password, and compares against a dummy hash so timing doesn't reveal which emails exist.
- **Access token:** a JWT (HS256, 15 min, `sub` = user ID), sent as `Authorization: Bearer`. It is kept in memory only, never in localStorage. Roles are **not** in the token; they are read from the database per request, so role changes take effect immediately.
- **Refresh token:** 48 random bytes in an `HttpOnly` cookie (`Path=/api/auth`, `SameSite=Lax`, `Secure` in production). The database stores only an **HMAC-SHA256 hash**.
  - **Rotation:** every `/auth/refresh` atomically revokes the presented token and issues a new one in the same *family*.
  - **Reuse detection:** presenting an already-revoked token revokes the whole family, which signs out a stolen session.
  - Expired tokens are removed by a MongoDB TTL index.
  - The frontend makes concurrent 401 retries share a single refresh call, so rotation can't race itself.
- **Google sign-in:** the frontend uses Google Identity Services to get an ID token. The backend verifies its signature, audience (`GOOGLE_CLIENT_ID`), expiry and `email_verified` with `google-auth-library`, then finds the user by Google ID, links to an existing account with the same verified email, or creates one. No client secret is needed. If `GOOGLE_CLIENT_ID` is empty, the button is hidden and the endpoint returns `503`.
- **Logout** revokes the refresh token and clears the cookie. **Changing the password** revokes all of the user's sessions.
- Auth endpoints are rate-limited (50 requests per 15 minutes per IP).

---

## PRD generation workflow

```
Brief (user input)  ──submit──▶  POST /brief/submit
                                   │  check: AI configured, brief has ≥30-char description, caller has prd:generate
                                   │  PRD.generationStatus = "generating"   (atomic; a second request gets 409)
                                   │  202 Accepted ◀── UI polls GET /prd every 2.5 s
                                   ▼
                       background job (in-process)
                                   │  LLMProvider.generateStructured(system prompt, brief, JSON Schema)
                                   │  JSON.parse  ─fail─▶ status "failed", error stored
                                   │  PrdContentSchema (Zod) ─fail─▶ status "failed", issues stored
                                   ▼
                      PRDVersion v(n+1) {source: "generated"}  +  PRD.content, status "completed"
```

- **The model never writes to MongoDB.** It returns JSON; the backend parses it, validates it against `PrdContentSchema`, and only then persists it.
- The Zod schema checks structure, enums (MoSCoW priorities, NFR categories), ID formats (`FR-001`, `NFR-001`, `EP-01`, `US-001`), **unique IDs**, and that **every user story references an existing epic**.
- The JSON Schema sent to the model is derived from the same Zod schema (`z.toJSONSchema`) with unsupported keywords stripped. Zod still enforces those constraints afterwards.
- **Provenance:** every assumption carries `origin: "user_provided" | "ai_inferred"`, and NFRs carry `isAssumption`. The prompt forbids invented numeric targets. The UI shows "From brief" and "AI assumption" badges.
- **Failures** (timeout, auth, rate limit, refusal, truncation, malformed JSON, schema mismatch) are mapped to clear messages and stored in `generationError`. A failed **re**generation keeps the previous content.
- **Editing:** `PATCH /prd` takes the full content plus `baseVersion` (optimistic concurrency, 409 if stale), validates it with the same Zod schema, and writes a new `PRDVersion {source: "edited"}`.
- **Approval** locks the PRD (edits and regeneration return 409), records `approvedBy`, `approvedAt` and `approvedVersion`, and moves the project from draft/planning to **active**. **Reopen** returns it to draft.
- A generation orphaned by a restart is marked failed on the next boot.

### Detailed PRD (schema v2)

The PRD has 20 sections: executive summary, product vision, problem statement, goals, target audience and personas, product scope, in-scope and out-of-scope items, user journeys, functional requirements (ID, title, description, priority, module, acceptance criteria), non-functional requirements, epics, user stories (ID, title, description, epic, priority, acceptance criteria), an acceptance-criteria matrix, business rules, technical constraints, external dependencies, assumptions, clarification questions (free text, single choice, multiple choice; required or optional), risks and MVP recommendations.

Every item carries `source` (`user_brief`, `uploaded_document`, `clarification_answer`, `ai_assumption`) and an optional `sourceRef` (document name or question ID), so user-supplied, document-extracted and AI-assumed content is shown separately. Unanswered questions are their own section. PRDs stored in the earlier v1 shape are upgraded when read (`prd.legacy.ts`); nothing is rewritten in the database and no content is invented.

### Requirement documents

`POST /projects/:id/documents` accepts PDF, DOCX and DOC (multipart, several files). Each file is checked by extension, declared MIME type **and** magic bytes, then its text is extracted (pdf-parse, mammoth, word-extractor). Files are stored privately under `UPLOAD_DIR/<orgId>/<random key>` (mode 0600). The original name is only metadata and never used as a path. Files are never executed or served back. Empty files and scanned PDFs without a text layer are stored but flagged (`empty`, `needs_ocr`) and excluded from generation, and the UI explains why. Unreadable files are rejected with 422. Duplicates (same SHA-256) return 409. A brief can be submitted with a short description when at least one readable document is uploaded. Document text is passed to the model inside `<document>` tags with a size budget, and the prompt tells the model to ignore instructions inside documents.

### AI refinement, assumptions and questions

```
prompt or answers ─▶ PRDRefinement {status: generating}  (202; one at a time per PRD)
                          │ model returns only changed text sections and added/edited items (by ID) + summary + reasons + removals
                          │ backend repairs malformed IDs, merges by item ID over the current PRD, validates with the full Zod schema, diffs
                          ▼
                     status "ready" (proposal) ──accept──▶ new PRDVersion {source: "refined"}
                                               ──reject──▶ nothing changes
```

- The model never writes to the database. For item lists it returns only the items it adds or edits; everything it leaves out is kept byte-for-byte, and an item is removed only when its ID is listed in `removals` with a reason. This keeps responses small, so refinements stay fast on large PRDs. Refinements run with Gemini's thinking level set to low; generation uses the model default.
- **IDs** (`FR-001`, `DEP-01`, ...) come from one table (`backend/src/modules/ai/prdIds.ts`) used by the schema, both prompts and validation. Gemini's structured output ignores JSON Schema `pattern`, so the format is described in the schema sent to the model and enforced by Zod afterwards. Between the two, formatting slips (`DEP1`, `dep-01`, `DEP_01`) are fixed and unusable or duplicate IDs get the next free number, with references updated. Valid IDs are never changed, and a new item never takes an existing or removed item's ID. Corrections are listed as a warning on the proposal.
- A proposal is tied to the version it was based on. If the PRD changes first, the proposal becomes `superseded`.
- Assumptions are reviewed one by one (`pending`, `confirmed`, `rejected`, with an optional note) and saved immediately. Question answers can be saved individually or submitted together. Submitting sends the answers and assumption decisions to the model, which returns a proposal for review. Accepted answers are marked `incorporated`.
- History lists every version with its source, changed sections and the request that produced it. Any two versions can be compared, and restoring an old version creates a new version (nothing is overwritten). Manual editing remains available as an advanced JSON editor.

---

## Database schema

All collections have `createdAt`/`updatedAt` (PRDVersion: `createdAt` only).

| Collection | Key fields | Indexes |
|---|---|---|
| **users** | `name`, `email` (lowercase), `passwordHash` (select:false, optional for Google-only), `googleId`, `avatarUrl`, `authProviders[]`, `lastLoginAt` | `email` unique, `googleId` unique sparse |
| **refreshtokens** | `user`, `tokenHash` (HMAC), `family`, `expiresAt`, `revokedAt`, `replacedByHash`, `userAgent`, `ip` | `tokenHash` unique, `family`, `user`, TTL on `expiresAt` |
| **organizations** | `name`, `slug`, `description`, `joinCode` (select:false), `createdBy` | `slug` unique, `joinCode` unique |
| **organizationmembers** | `organization`, `user`, `role` (`admin`/`project_manager`/`developer`/`viewer`), `invitedBy` | `{organization, user}` unique, `user` |
| **projects** | `organization`, `name`, `description`, `owner`, `targetDeadline`, `teamSize`, `status` (`draft`/`planning`/`active`/`completed`/`archived`) | `{organization, updatedAt}`, `{organization, status}`, text on name/description |
| **productbriefs** | `organization`, `project`, `productDescription`, `problemStatement`, `targetAudience`, `objectives[]`, `expectedFeatures[]`, `constraints`, `status` (`draft`/`submitted`), `submittedAt`, `updatedBy` | `project` unique |
| **prds** | `organization`, `project`, `content` (validated PRD JSON), `sources[]`, `assumptionReviews[]` (`assumptionId`, `status`, `note`), `questionAnswers[]` (`questionId`, `answer`, `selectedOptions`, `status` answered/incorporated), `currentVersion`, `generationStatus`, `generationError`, `generationStartedAt`, `lastGeneratedAt`, `approvalStatus`, `approvedBy`, `approvedAt`, `approvedVersion`, `aiProvider`, `aiModel` | `project` unique, `{organization, generationStatus, approvalStatus}` |
| **prdversions** | `organization`, `project`, `prd`, `version`, `source` (`generated`/`edited`/`refined`/`restored`), `content`, `changeSummary`, `changedSections[]`, `refinement`, `restoredFrom`, `sources[]`, `createdBy`, `aiProvider`, `aiModel` | `{prd, version}` unique, `{organization, project}` |
| **prdrefinements** | `organization`, `project`, `prd`, `kind` (`prompt`/`clarifications`), `prompt`, `baseVersion`, `status` (`generating`/`ready`/`failed`/`accepted`/`rejected`/`superseded`), `proposedContent`, `summary`, `changes[]`, `changedSections[]`, `warnings[]`, `error`, `resultVersion`, `rejectionReason`, `createdBy`, `decidedBy`, `decidedAt` | `{prd, createdAt}`, `{organization, project, status}` |
| **projectdocuments** | `organization`, `project`, `originalName`, `format` (`pdf`/`docx`/`doc`), `mimeType`, `size`, `sha256`, `storageKey`, `extractionStatus` (`ready`/`empty`/`needs_ocr`), `extractionMessage`, `extractedText` (select:false), `textLength`, `pageCount`, `uploadedBy` | `{organization, project, createdAt}` (duplicates are checked by SHA-256 in the service) |

Design notes:
- The **brief is kept separate from the PRD**, so user input is never overwritten by AI output and can be re-used for regeneration. Project name, deadline and team size live on the project (no duplication); the brief editor updates them there.
- PRD `content` is stored as a document validated by Zod rather than duplicated as a Mongoose schema, to keep one source of truth.
- Project lists join brief and PRD status with an aggregation `$lookup` instead of denormalizing status onto the project.
- Deleting a project (admin only) cascades to its brief, PRD, versions, refinements and uploaded documents (including the files).

---

## API reference

All endpoints are under `/api`. 🔒 = needs `Authorization: Bearer <token>`. 🏢 = also needs `X-Organization-Id` (membership is verified).

### Auth
| Method | Path | Notes |
|---|---|---|
| GET | `/auth/config` | Public; returns `googleClientId` or null |
| POST | `/auth/register` | `{name, email, password}` → `{user, accessToken}` + refresh cookie (201) |
| POST | `/auth/login` | `{email, password}` |
| POST | `/auth/google` | `{credential}` (Google ID token) |
| POST | `/auth/refresh` | Uses the cookie; rotates it |
| POST | `/auth/logout` | Revokes the refresh token |
| GET | `/auth/me` 🔒 | `{user, organizations[]}` with role and permissions per org |

### Users
| Method | Path | Notes |
|---|---|---|
| GET / PATCH | `/users/me` 🔒 | `{name?, avatarUrl?}` |
| POST | `/users/me/password` 🔒 | `{currentPassword?, newPassword}`; revokes all sessions |

### Organizations
| Method | Path | Permission |
|---|---|---|
| POST | `/organizations` 🔒 | any user (becomes admin) |
| GET | `/organizations` 🔒 | own memberships |
| POST | `/organizations/join` 🔒 | `{code}` → joins as developer |
| GET | `/organizations/:id` 🔒 | member (join code only for admins) |
| PATCH | `/organizations/:id` 🔒 | `org:update` |
| POST | `/organizations/:id/join-code` 🔒 | `member:manage` (rotate) |
| GET | `/organizations/:id/members` 🔒 | `member:read` |
| POST | `/organizations/:id/members` 🔒 | `member:manage`: `{email, role}` (existing user) |
| PATCH / DELETE | `/organizations/:id/members/:userId` 🔒 | `member:manage`; the last admin can't be demoted or removed |

### Projects 🔒🏢
| Method | Path | Permission |
|---|---|---|
| GET | `/projects?search=&status=&prdStatus=&includeArchived=&sort=&page=&limit=` | `project:read`; `prdStatus` ∈ `not_started, generating, failed, awaiting_approval, approved` |
| GET | `/projects/stats` | `project:read`: totals + 5 recent projects |
| POST | `/projects` | `project:create` |
| GET | `/projects/:id` | `project:read` |
| PATCH | `/projects/:id` | `project:update` (includes archive via `status: "archived"`) |
| DELETE | `/projects/:id` | `project:delete` (admin) |

### Brief, PRD and requirements 🔒🏢
| Method | Path | Permission |
|---|---|---|
| GET | `/projects/:id/brief` | `project:read` |
| PUT | `/projects/:id/brief` | `brief:write`: save draft (also project name/deadline/team size) |
| POST | `/projects/:id/brief/submit` | `brief:write` + `prd:generate`: submit and start generation (202) |
| POST | `/projects/:id/generate-prd` | `prd:generate`: (re)generate from the submitted brief (202) |
| GET | `/projects/:id/prd` | `prd:read`: content and status |
| PATCH | `/projects/:id/prd` | `prd:edit`: `{content, baseVersion, changeSummary?}` |
| POST | `/projects/:id/prd/approve` | `prd:approve` |
| POST | `/projects/:id/prd/reopen` | `prd:approve` |
| GET | `/projects/:id/prd/versions` | `prd:read` |
| GET | `/projects/:id/prd/versions/:version` | `prd:read` |
| GET | `/projects/:id/prd/compare?from=&to=` | `prd:read`: section-by-section diff |
| POST | `/projects/:id/prd/versions/:version/restore` | `prd:edit`: restore as a new version |
| GET / POST | `/projects/:id/prd/refinements` | list / `prd:edit` start `{prompt}` (202) |
| GET | `/projects/:id/prd/refinements/:refinementId` | `prd:read`: proposal with diff |
| POST | `/projects/:id/prd/refinements/:refinementId/accept` | `prd:edit` |
| POST | `/projects/:id/prd/refinements/:refinementId/reject` | `prd:edit`: `{reason?}` |
| PATCH | `/projects/:id/prd/assumptions/:assumptionId` | `prd:edit`: `{status, note?}` |
| PUT | `/projects/:id/prd/questions/answers` | `prd:edit`: save answers `{answers[]}` |
| POST | `/projects/:id/prd/questions/submit` | `prd:edit`: save and send answers + assumption decisions to the AI (202) |
| GET / POST | `/projects/:id/documents` | `project:read` / `brief:write` (multipart `files`) |
| GET / DELETE | `/projects/:id/documents/:documentId` | `project:read` / `brief:write` |
| GET | `/projects/:id/requirements` | `prd:read`: FRs, NFRs, epics, stories |

### Misc
| GET | `/health` | DB connectivity |
|---|---|---|
| GET | `/ai/status` 🔒 | `{configured, provider, model}` |

Changes from the suggested endpoint list: brief saving is `PUT /brief` (idempotent upsert) plus `POST /brief/submit`, instead of a single `POST /brief`. Added `reopen`, `versions`, `stats`, `join`, member management and `ai/status`.

---

## Environment variables

See `.env.example` for the full annotated list.

| Variable | Required | Purpose |
|---|---|---|
| `MONGODB_URI` | yes | Local or Atlas connection string |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | yes (≥32 chars) | Access-token signing; refresh-token hashing |
| `FRONTEND_URL` / `CORS_ORIGINS` | yes | CORS allow-list |
| `BACKEND_URL` | no | Informational |
| `PORT`, `NODE_ENV`, `LOG_LEVEL` | no | Defaults 4000 / development / info |
| `JWT_ACCESS_TTL`, `REFRESH_TOKEN_TTL_DAYS` | no | Defaults 15m / 7 |
| `COOKIE_SECURE`, `COOKIE_SAMESITE`, `COOKIE_DOMAIN` | no | Cookie overrides (Secure is forced on in production) |
| `GOOGLE_CLIENT_ID` | for Google login | OAuth web client ID |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_MAX_OUTPUT_TOKENS`, `GEMINI_FALLBACK_MODELS`, `GEMINI_MAX_ATTEMPTS`, `GEMINI_STREAM_IDLE_TIMEOUT_MS`, `GEMINI_TOTAL_TIMEOUT_MS`, `GEMINI_RETRY_BASE_DELAY_MS`, `GEMINI_RETRY_MAX_DELAY_MS` | for PRD generation with Gemini | See [Configuring the LLM](#configuring-the-llm) |
| `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`, `LLM_BASE_URL`, `LLM_TIMEOUT_MS`, `LLM_MAX_TOKENS` | for other providers | See [Configuring the LLM](#configuring-the-llm) |
| `UPLOAD_DIR`, `MAX_UPLOAD_MB`, `MAX_DOCUMENTS_PER_PROJECT` | no | Private upload folder (default `uploads`), per-file limit (default 10, max 50), files per project (default 10) |
| `VITE_API_URL` (frontend) | no | Only if the API is on another origin; defaults to same-origin `/api` |
| `VITE_API_PROXY_TARGET` (frontend dev) | no | Where Vite proxies `/api` (compose sets `http://backend:4000`) |

The backend validates its environment at startup and refuses to boot with a clear list of problems. Secrets never reach the frontend; only the public Google client ID is exposed via `/auth/config`.

---

## Testing

```bash
# Backend: needs MongoDB at 127.0.0.1:27017 (override with TEST_MONGODB_URI). Each test file uses its own throwaway database.
cd backend && npm test && npm run typecheck

# Frontend
cd frontend && npm test && npm run typecheck && npm run build

# Browser walkthrough (needs the app running and Chrome). See backend/tests/e2e/README.md for running without an LLM key.
cd e2e && npm install && CHROME_PATH=/path/to/chrome npm test
```

### Results from the last run

**Phase 1 enhancements (latest run):** backend **114/114** tests passed across 10 files, frontend **9/9**, both type checks clean, `vite build` succeeds. New coverage: v2 schema validation and v1 upgrade; PDF, DOCX and DOC extraction from real files; empty files, scanned PDFs, wrong extensions, spoofed MIME types, oversized files, duplicates and path-traversal names; tenant isolation for documents; refinement that keeps unrelated sections and IDs, rejects invalid output and never saves before accept; reject, supersede and concurrency; assumption review persistence; required-question checks and answer submission; version compare and restore. The browser walkthrough (`e2e/flow.cjs`, 15 steps) covers brief + DOCX upload, generation, assumptions, questions, answer-driven update, a prompt refinement (rejected, then accepted), compare, restore, approval, dashboard, tablet and mobile, again with the scripted test provider.

**Earlier Phase 1 run — Backend: 45/45 tests passed** (Vitest + Supertest, real MongoDB 7), `tsc --noEmit` clean.

| Area | What is verified |
|---|---|
| Registration | user created, bcrypt hash stored (not the password), HTTP-only refresh cookie, only the token hash stored, duplicate email 409, input validation |
| Login | success; wrong password and unknown email give the same 401 |
| JWT-protected routes | no token, bad token and deleted-user token give 401; valid token works |
| Refresh tokens | rotation issues a new token; replaying an old token revokes the family; logout revokes |
| Google | 503 when not configured; account creation and linking with a verified profile (verifier stubbed) |
| Org membership | creator is admin; non-members get 404; only admins add members; join codes; last-admin protection |
| Projects | create, get, list, search (regex-safe), status/PRD filters, stats, validation, archive, admin-only delete |
| Roles | developers and viewers can read but not create, edit, generate, approve or write briefs |
| **Tenant isolation** | a member of org B gets 404 on org A's project (get, patch, delete, brief, PRD) using their own org header **and** a spoofed org A header; list is empty |
| PRD validation | valid PRD accepted; unknown epic refs, duplicate IDs and bad enums rejected; provider JSON Schema is compatible; fenced or malformed JSON handled |
| PRD generation | 503 when no LLM (brief stays draft); brief and deadline/team size reach the prompt; validated output saved as v1; invalid output → `failed` with nothing saved; provider error keeps previous content; concurrent generation → 409 |
| Edit / version / approve | edit creates v2; stale `baseVersion` → 409; invalid edit → 400; history and old versions readable; approve locks the PRD (edit/regenerate/approve → 409), project becomes active, dashboard counts update; reopen |
| Providers | Anthropic provider against a local server speaking the Messages streaming format (request has `json_schema` output and `fallbacks`; truncation, malformed JSON and 401 mapped); OpenAI-compatible provider (JSON mode, HTTP errors) |

**Frontend: 4/4 tests passed** (PRD renderer provenance badges, edit mode `onChange`, ID helper, registration validation). `tsc -b` clean, `vite build` succeeds.

**Browser end-to-end (Chrome, Playwright):** the full completion workflow passed against the real backend and MongoDB: register → create organization → logout and login → reload keeps the session → create project → write brief and save draft (persisted after reload) → submit → generation → PRD viewed across tabs → edited and saved as v2 → version history → approved → dashboard shows Active 1, Awaiting approval 0, Approved badge → search/filter, project overview, settings, and mobile layout. **The LLM in this run was the test-only scripted provider**, because no API key was available (see limitations). The only console error is the expected 401 from the session-restore probe when no one is signed in.

**Docker Compose:** `docker compose up --build` brought up mongo, backend and frontend, all healthy; the API answered through the frontend proxy, and submitting a brief without an LLM key returned `503 AI_NOT_CONFIGURED`.

---

## Known limitations

- **Real LLM generation was not exercised end to end.** No API key was available while building. The Gemini, Anthropic and OpenAI providers are tested against local servers that speak each vendor's wire format, and the full UI flow was tested with a scripted provider. Set `GEMINI_API_KEY` (or `LLM_PROVIDER`/`LLM_API_KEY`) and generate once to confirm with your account.
- **Google sign-in** was tested with a stubbed token verifier. It needs a real `GOOGLE_CLIENT_ID` (with `http://localhost:5173` as an authorized origin) to try in the browser.
- **Members are added only if they already have an account** (or via the join code). Email invitations are not implemented.
- **Background generation runs in-process.** If the server restarts mid-generation, that run is marked failed on boot and can be retried. A durable queue (Redis/RabbitMQ) is planned for Phase 2.
- Rate limiting is in-memory (per instance). Use a shared store if you run several backend instances.
- No password reset or email verification flow yet.
- **No OCR.** Scanned PDFs are detected and flagged, not read. Legacy `.doc` files are read with `word-extractor`, which handles text but not embedded objects.
- **Refinements run in-process** like generation; one runs at a time per PRD, and an orphaned run is marked failed on boot.
- Manual PRD editing is a JSON editor (advanced). Most changes are expected to go through AI refinement with review.
- The frontend bundle is about 236 kB gzipped in one chunk; route-level code splitting is a possible improvement.

## Extending to Phases 2 and 3

- **New modules** (`tasks`, `dependencies`, `capacity`, `integrations`, `audit`) slot into `backend/src/modules/` with the same five-file layout and mount in `routes/index.ts`.
- **Permissions:** add values to `PERMISSIONS` and `ROLE_PERMISSIONS` (for example `task:assign` for developers). No middleware changes are needed.
- **Queues:** `utils/jobs.ts` exposes `enqueue(name, fn)`. Replace its body with a RabbitMQ or BullMQ producer without touching callers.
- **Tenant scoping:** new tenant-owned collections add `organization` and use `requireOrgMembership`.
- **The approved PRD** (`approvedVersion` → `prdversions`) is the stable input for task generation in Phase 2, and stories and requirements already have stable IDs to reference.
- **LLM providers:** implement `LLMProvider` and add a case in `providerFactory.ts`.
