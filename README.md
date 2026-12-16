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
- **Privacy**: optional shared family password (`APP_PASSWORD`) protects every page, API route and server action.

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

## Deploying

The app needs a Postgres database and somewhere to keep uploaded photos.

- **Database**: any Postgres works. On Supabase, use the connection string from Project settings > Database (the pooler URL for serverless hosts) as `DATABASE_URL`, then run `npm run db:migrate` once from your machine. The `pg_trgm` extension is created by the migrations.
- **Photos**: stored on disk in `UPLOAD_DIR` (see `src/server/storage.ts`). That suits a host with a persistent disk or volume (a VPS, Railway, Fly.io, Render with a disk). Serverless hosts such as Vercel have no lasting disk, so moving storage to Supabase Storage or S3 is the next step before deploying there.
- **Password**: set `APP_PASSWORD` and a long random `SESSION_SECRET` before the app is reachable from the internet.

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
