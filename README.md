# Heritage

A web app where families build private trees: people, relationships, an interactive tree, photos, search, and GEDCOM import/export.

Built with Next.js 16 (App Router, TypeScript), PostgreSQL with Drizzle ORM, and Tailwind CSS 4.

## What it does

- **People**: names (including birth surname and nickname), sex, birth and death dates, picked from a calendar (decade, year, month, day; stop at any step) or typed, also roughly ("abt 1890", "bet 1850 and 1855"), and places, notes, living/deceased.
- **Relationships**: parents, partners, children and siblings, using a GEDCOM-style family (union) model, so remarriages, single parents and adopted/step children fit. Link someone new or someone already in the tree; unlink from a profile.
- **Tree view**: everyone, ancestors, descendants and hourglass views, 1 to 10 generations. The camera (`src/lib/camera.ts`) follows the finger, keeps momentum and springs back at the edges; pinch, ctrl+scroll, the buttons or the keyboard zoom, and double-click refocuses. Zoomed out, names grow, then shorten, then leave only faces. Selecting someone lights up the people they come from and those who come from them. Big trees only draw what is near the screen.
- **Move through time**: drag along the years, or press play, and people appear as they are born. Missing birth years are estimated from close relatives (`src/lib/lifetimes.ts`), only for this picture and never stored. Profiles have the same idea for one life: slide across it to see how old everyone was.
- **Look**: light and dark follow the device. People without a photo show their initials on a tint chosen from their surname (`src/lib/tint.ts`), so nothing is stored. Movement stops for visitors who ask their device for reduced motion.
- **Background**: each person picks a pattern and a colour, in Settings or on the tree; it is saved on their account (`users.look`) and changes nothing for relatives. Colours are mixed in even steps of lightness (`src/lib/look.ts`), so words stay readable on any hue. The pattern (`src/lib/patterns.ts`, `backdrop.ts`) drifts more slowly than the people and grows with the years, and a soft light trails the pointer. Soft light behind every signed-in page is `src/components/Ambient.tsx`, CSS only. Both stand still for visitors who ask for reduced motion.
- **How are we related?**: pick two people and a light travels the line between them, with the relationship in words ("first cousin once removed").
- **Search** (⌘K, Ctrl+K or `/`): finds people by name or by what they are to you ("grandmother"). On the tree it flies to them; elsewhere it opens their profile.
- **Profiles and photos**: an "About" text saying who they are, written on the profile (by the person, or by relatives under the usual approval rules), life events, family links, photo and PDF upload with thumbnails, profile photo.
- **Search**: fuzzy name search (handles misspellings) using Postgres trigrams.
- **GEDCOM**: import 5.5.1 / 7.0 files with a preview, warnings and duplicate matching; export the whole tree as GEDCOM 5.5.1; full JSON backup.
- **Families**: anyone can sign up. After signing up, people see existing families with their surname (only the family name, place of origin and heads, never the tree) and ask to join one, optionally naming their branch; the family's heads (and that branch's head and second) approve. Or they start a new, separate family and become its owner. Each family's tree, photos and exports are visible only to its members. A person can belong to several families and switch between them.
- **Accounts and roles**: each member has a role in each family: owner (manages access), editor or viewer. Owners invite people with one-time links, change or remove access, and make password reset links by hand for members who can’t reset by email (only for members of no other family). Every page, data route and server action checks membership and scopes data to the family.
- **You on the tree**: each account can be linked to its person ("This is me"), or add themselves.
- **Family heads**: a branch is an ancestor with their partners and descendants. Each branch has a head and an optional second (chosen by the head) who approve edits to anyone in it; heads of a bigger branch can also approve inside the smaller branches within it. Edits by others wait in the head's inbox. Owners, branch leaders, and people editing their own profile edit directly; people in no branch are edited directly as before. Adding photos applies directly; deleting one needs approval.
- **Succession**: if the head and second can't be reached, the one other eligible member can put themselves forward, or with several, anyone can call a vote (3 days, or until everyone has voted). Someone who puts themselves forward also needs the rest of the branch: everyone linked in it is asked to approve, a majority decides, and if nobody answers in 3 days it stands. The result goes to the current head and second, who can accept or reject it; after 3 days without an answer it takes effect, and they then have 2 more days to revoke it and take back control. Deadlines are checked whenever someone uses the app, and once a day by `/api/daily`.
- **Message board** (`/board`): each family has its own. Anyone in the family, viewers included, can post, reply and leave a heart. Each post is for the whole family, one branch (those linked to someone in it, and its leaders) or the family heads only, and replies stay with the same people. Members can write to branches they're in; a branch's leaders also to the branches inside it. Owners don't see a branch's posts unless they're in it. Heads can pin, delete and mark announcements in what they can see. Anyone can report a message: the owners can then read that conversation until they keep or delete the message. The rules are in `src/server/board.ts`. Notices go only to the group, never include the text, and there is at most one unread per conversation. The page checks for new messages when you return to it and once a minute. The JSON backup includes the messages the person downloading it can see.
- **Inbox and email**: notifications for approvals, decisions and changes of head, in the app and by email. Everyday emails are bundled (at most one an hour) and can be turned off; changes of head are always emailed at once, with reminders before each deadline.
- **Email accounts**: new accounts confirm their address before they can search for, join or start a family; people reset their own password by email. Without email settings all of this is skipped and the site works as before.
- **Deleting an account**: from Settings, with the password. Branches they head pass to the second; a family with no other member is deleted with its photos; the only owner of a shared family must name another first.
- **Privacy**: a privacy policy (`/privacy`), terms (`/terms`) and a removal page (`/removal`) that works without an account. The requester confirms their email; the request then goes to one account (`SITE_ADMIN_EMAIL`, or the longest-standing owner of the first family), who sees possible matches at `/requests`, asks the family or removes the person, and replies. The operator's name, country and contact address go in `src/lib/legal.ts`; until they are set, the pages say they are drafts. When the app starts storing something new, update `/privacy` too.
- **Spam protection**: limits on sign-ins, sign-ups, password resets, emails and join requests, plus a hidden field that catches automated sign-ups.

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

Open http://localhost:3000. Create an account, start a family, then add people or import a GEDCOM file.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run db:migrate` | Apply database migrations |
| `npm run db:generate` | Create a migration after changing `src/db/schema.ts` |
| `npm test` | Unit tests. Set `TEST_DATABASE_URL` to an empty, migrated database to also run the email, deadline and account deletion tests |
| `npm run lint` / `npm run typecheck` | Lint and type checks |

## Deploying (Vercel + Supabase)

1. **Supabase**: create a project at supabase.com. From **Connect** (top of the dashboard), copy the **Transaction pooler** connection string and put your database password in it. Copy the **Project URL** (`https://<project-ref>.supabase.co`, also shown in **Connect**) and, from **Project settings > API Keys**, the **secret key** (`sb_secret_…`; a legacy service_role key also works).
2. **Vercel**: import this GitHub repo at vercel.com/new (framework: Next.js, settings left as they are) and add these environment variables before the first deploy:

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | the Transaction pooler connection string |
   | `SUPABASE_URL` | the Project URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | the secret key, `sb_secret_…` (keep it private) |
   | `SESSION_SECRET` | required: any long random string (changing it signs everyone out). Production deployments stop without it |
   | `SMTP_USER`, `SMTP_PASSWORD` | the account that sends email. For Gmail: the address, and an [app password](https://support.google.com/accounts/answer/185833) (needs 2-Step Verification) |
   | `SITE_ADMIN_EMAIL` | optional: the account that handles requests from the removal page; it must have confirmed that address |
   | `CRON_SECRET` | any long random string; lets Vercel start the daily run (reminders, unsent emails) |
   | `SMTP_HOST`, `SMTP_PORT`, `EMAIL_FROM` | only for a provider other than Gmail, e.g. `smtp.resend.com`, `465`, `Heritage <hello@your-domain>` |
   | `APP_URL` | only if the site’s address isn’t the one Vercel gives it; used for links in emails |

3. Deploy. The build runs the database migrations first (`npm run build` = migrate + `next build`), and the private photo bucket is created on the first upload.

Notes:
- Preview deployments don’t run migrations, in case they share the live database. If yours have their own, set `MIGRATE_PREVIEWS=1` for the Preview environment.
- Vercel limits each request to 4.5 MB. Photos are shrunk in the browser before upload and GEDCOM files are gzipped, so normal use stays well under it; PDFs larger than about 4 MB are refused.
- Supabase connections use TLS without verifying Supabase's own CA. Set `DATABASE_SSL=verify` to require verification.
- Any other host works too: without the Supabase variables, photos go to `UPLOAD_DIR` on disk.

## Project layout

```
src/
  app/            routes: (app)/tree, people, photos, import, settings; login; media and export handlers
  app/actions/    server actions (people, photos, GEDCOM, sign-in)
  components/     UI, including tree/TreeCanvas.tsx (camera, controls), TreeWorld.tsx (people and lines), TimeBar.tsx; Spotlight.tsx (search)
  db/             Drizzle schema and client
  lib/            pure logic: dates.ts, gedcom.ts, tree-layout.ts, camera.ts, lifetimes.ts, kinship.ts, find.ts, tint.ts, session.ts
  server/         server-only data access, relationship linking, storage, export
drizzle/          SQL migrations
tests/            Vitest unit tests
```

## Roadmap

Next phases from the blueprint: stories and photo tagging; a per-person timeline; sources and citations; a printable chart.
