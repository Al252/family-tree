# Family Tree

A private web app for one family's tree: people, relationships, an interactive tree, photos, search, and GEDCOM import/export.

Built with Next.js 16 (App Router, TypeScript), PostgreSQL with Drizzle ORM, and Tailwind CSS 4.

## What works today (MVP)

- **People**: names (including birth surname and nickname), sex, fuzzy birth and death dates ("abt 1890", "bet 1850 and 1855") and places, notes, living/deceased.
- **Relationships**: parents, partners, children and siblings, using a GEDCOM-style family (union) model, so remarriages, single parents and adopted/step children fit. Link someone new or someone already in the tree; unlink from a profile.
- **Tree view**: ancestors, descendants and hourglass views, 1 to 10 generations, pan with drag or arrow keys, zoom with pinch, ctrl+scroll or the buttons, double-click to refocus. Works on phones, with a bottom sheet for the selected person.
- **Profiles and photos**: life events, family links, photo and PDF upload with thumbnails, profile photo.
- **Search**: fuzzy name search (handles misspellings) using Postgres trigrams.
- **GEDCOM**: import 5.5.1 / 7.0 files with a preview, warnings and duplicate matching; export the whole tree as GEDCOM 5.5.1; full JSON backup.
- **Accounts**: everyone signs in with their own email and password. The first person to sign up becomes the owner. Owners invite family members with one-time links (as owner, editor or viewer), change or remove access, and make password reset links (there is no email service, so links are shared by hand). Viewers can browse and export but not change anything. Every page, data route and server action checks the account.
- **You on the tree**: each account can be linked to its person ("This is me"), or add themselves.
- **Family heads**: a branch is an ancestor with their partners and descendants. Each branch has a head and an optional second (chosen by the head) who approve edits to anyone in it; heads of a bigger branch can also approve inside the smaller branches within it. Edits by others wait in the head's inbox. Owners, branch leaders, and people editing their own profile edit directly; people in no branch are edited directly as before. Adding photos applies directly; deleting one needs approval.
- **Succession**: if the head and second can't be reached, the one other eligible member can put themselves forward, or with several, anyone can call a vote (7 days, or until everyone has voted). The result goes to the current head and second, who can accept or reject it; after 7 days without an answer it takes effect, and they then have 3 more days to revoke it and take back control. Deadlines are checked whenever someone uses the app.
- **Inbox**: in-app notifications for approvals, decisions and changes of head (there is no email).

## Run it locally

You need Node.js 22+ and PostgreSQL 14+ (or Docker).

```bash
# 1. Start Postgres (skip if you already have one)
docker run -d --name family-tree-db -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:16

# 2. Configure
cp .env.example .env.local
# edit DATABASE_URL if needed, e.g. postgres://postgres:postgres@localhost:5432/postgres

# 3. Install, create tables, run
npm install
npm run db:migrate
npm run dev
```

Open http://localhost:3000. Start with yourself, or go to **Import / export** and load `samples/sample-family.ged` to see a small example family.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run db:migrate` | Apply database migrations |
| `npm run db:generate` | Create a migration after changing `src/db/schema.ts` |
| `npm test` | Unit tests (dates, GEDCOM round-trip, tree layout) |
| `npm run lint` / `npm run typecheck` | Lint and type checks |

## Deploying (Vercel + Supabase)

1. **Supabase**: create a project at supabase.com. From **Connect** (top of the dashboard), copy the **Transaction pooler** connection string and put your database password in it. Copy the **Project URL** (`https://<project-ref>.supabase.co`, also shown in **Connect**) and, from **Project settings > API Keys**, the **secret key** (`sb_secret_…`; a legacy service_role key also works).
2. **Vercel**: import this GitHub repo at vercel.com/new (framework: Next.js, settings left as they are) and add these environment variables before the first deploy:

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | the Transaction pooler connection string |
   | `SUPABASE_URL` | the Project URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | the secret key, `sb_secret_…` (keep it private) |
   | `APP_PASSWORD` | optional family password: needed to set up the first (owner) account, and while set, anyone who knows it can create an editor account. Remove it once everyone has joined to allow invite links only |
   | `SESSION_SECRET` | any long random string (changing it signs everyone out) |

3. Deploy. The build runs the database migrations first (`npm run build` = migrate + `next build`), and the private photo bucket is created on the first upload.

Notes:
- Vercel limits each request to 4.5 MB. Photos are shrunk in the browser before upload and GEDCOM files are gzipped, so normal use stays well under it; PDFs larger than about 4 MB are refused.
- Supabase connections use TLS without verifying Supabase's own CA. Set `DATABASE_SSL=verify` to require verification.
- Any other host works too: without the Supabase variables, photos go to `UPLOAD_DIR` on disk.

## Project layout

```
src/
  app/            routes: (app)/tree, people, photos, import, settings; login; media and export handlers
  app/actions/    server actions (people, photos, GEDCOM, sign-in)
  components/     UI, including tree/TreeCanvas.tsx (pan/zoom canvas and person panel)
  db/             Drizzle schema and client
  lib/            pure logic: dates.ts, gedcom.ts, tree-layout.ts, session.ts
  server/         server-only data access, relationship linking, storage, export
drizzle/          SQL migrations
tests/            Vitest unit tests
```

## Roadmap

Next phases from the blueprint: invites with roles (owner, editor, viewer) and hiding living people from non-members; stories and photo tagging; a per-person timeline; the "How are we related?" finder; sources and citations; a printable chart.
