# Ohio Pride PAC — Project Memory

## Source of truth (read this first)

The **live website files live in a Git repo**, not in this Drive folder.

- **Repo:** https://github.com/zachJCG/OhioPride (public)
- **Default branch:** `main`
- **Clone command:** `git clone --depth 1 https://github.com/zachJCG/OhioPride.git /tmp/OhioPride`

**Always clone the repo first** when the user asks for code changes. Don't try to read site source from Drive — Drive copies (under `Other/OhioPride/` here and `Joseph Carter Group/Internal/OhioPride`) are stale snapshots and frequently lock with `Resource deadlock avoided` from File Stream. Drive is fine for finished docs (PDFs, decks, branded letters); anything that ships to ohiopride.org belongs in the Git repo.

### Standard workflow for site code changes

1. `git clone --depth 1 https://github.com/zachJCG/OhioPride.git /tmp/OhioPride` in the bash sandbox
2. Read whatever files you need from `/tmp/OhioPride/`
3. Build a self-contained patch bundle in `outputs/ohiopride-pr-bundle/`
4. Zip it and return a `computer://` link with a `CHANGES.md`
5. User unpacks it inside their Git checkout and lets Claude Code wire the PR

**If a Drive read fails with `Resource deadlock avoided`, do NOT retry.** Pivot immediately to `git clone` from the repo URL above. The deadlock isn't fixable from inside the session.

## Repo layout (as of 2026-08-06, after the admin overhaul)

**The site is a Next.js app.** Next serves the remaining static pages
untouched and pages move to the App Router one at a time. Things to know
before editing:

- **Two root layouts via route groups.** `app/(site)/` carries the public
  site's layout/components/credits; `app/(admin)/` is the admin console with
  its own chrome (no marketing header/footer). Never add a top-level
  `app/layout.js` back — it would collapse the split.
- **Every remaining static page lives under `public/`.** URLs are unchanged:
  `public/about.html` answers on `/about`. Clean URLs, redirects, and headers
  are generated in `next.config.mjs` by walking `public/`.
- **A ported page beats the static one automatically.** The generated rewrites
  are `afterFiles`, so the moment an `app/.../page.js` exists it wins. That is
  the migration mechanism; see `docs/nextjs-migration.md`.

Top-level pages (under `public/`):
- `index.html`, `about.html`, `board.html`, `connect.html`, `contact.html`, `donate.html`, `donate/founding-member.html`, `founding-members.html`, `issues.html`, `methodology.html`, `privacy.html`, `scorecard.html`, `terms.html` (launch-day was removed 2026-08; `/launch-day` and `/rsvp` redirect to `/`)
- `issues/<bill_id>.html` — one detail page per bill (hb262, sb113, hjr4, etc.)

Ported public pages (under `app/(site)/`): `/credits`, `/endorsements`,
`/endorsements/[slug]`, `/endorsement/screening/thank-you`. Add a page's clean
URL to `PORTED` in `next.config.mjs` when you delete its static file.

### Admin console (2026-08 overhaul)

- **The whole admin is on the App Router** under `app/(admin)/admin/`. The
  legacy static console is gone: `public/admin/` now holds only the PWA
  manifest, and `admin-shell.js` / `admin-auth.js` (with their hardcoded anon
  keys) were deleted with it.
- **Navigation** is a hamburger-driven left drawer everywhere: it slides over a
  scrim on phones and collapses to an icon rail on desktop. There is no bottom
  tab bar. Nav lives in `app/(admin)/nav.config.js`.
- **People modules share one person record.** Contacts is the spine; Members
  (founding_members), Prospects (pac_prospects), Volunteers, Networking and
  event RSVPs all carry `contact_id` and link through the generic
  `link_or_create_contact` trigger. `person_modules` answers which modules a
  person appears in. Users is the one administrative exception.
- **Events** are rows, not code: `events.slug` is the form-name its public page
  posts, and `/api/form-submit` accepts any form-name matching a slug and
  records an RSVP. Adding a Pride Hour needs no deploy.
- **Elections** was deleted rather than ported: its tables were never applied to
  production, so the page could only error. It comes back when the migration
  is applied.
- **Supabase connection values** for the browser, the middleware, and every
  caller-JWT server function come from `lib/supabase-public.mjs` (env with a
  public-literal fallback). Do not reintroduce a hard dependency on
  `NEXT_PUBLIC_SUPABASE_*` or `SUPABASE_ANON_KEY`: both were unset in
  production and took the admin down on 2026-08-06.
- **GRANTs are a separate layer from RLS.** `contacts_directory` is
  security_invoker, so a missing `GRANT SELECT ... TO authenticated` on a
  joined table (that was `donors`) breaks the whole module before any policy
  runs.
- **Sessions are cookies** (`@supabase/ssr` format). Root `middleware.js`
  gates `/admin/*` server-side; the static pages share the same session via a
  format-compatible cookie storage adapter inlined in `admin-shell.js` and
  `admin-auth.js`. New env: `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- **Contacts is the one people module** (`/admin/contacts`, reads
  `public.contacts_directory`): donors, founding members, volunteers, network,
  newsletter, review queue, duplicate merge, ActBlue CSV import
  (`/api/admin-contacts-import`). `/admin/donors` and
  `/admin/fundraising/donors` redirect into it.
- **Endorsement applications belong to an election cycle** (2026-09-09).
  `public.election_cycles` holds one row per election with an enforced
  application window; `cycle_is_open()` is the ONLY definition of open and
  every surface reads it through `public_election_cycles.is_open` or
  `admin_election_cycles`. Never recompute the rule in JavaScript. The anon
  INSERT policy on `endorsement_applications` was rewritten (not supplemented,
  since permissive policies are OR'd) to require a published, open cycle, so a
  closed cycle cannot accept a submission. anon has INSERT but **no SELECT** on
  that table, so the form must keep posting with `return=minimal`: adding
  `.select()` fails with `42501 permission denied` before RLS is consulted.
  Cycles are seeded by migration and edited at
  `/admin/endorsements/cycles`. Full notes: `docs/README-WORK-ORDER.md`.
- **Endorsements** are status-based (submitted/under_review/endorsed/
  declined/withdrawn — there are no stage/decision columns live). Votes
  upsert `endorsement_reviews` on (application_id, reviewer_email); packet
  PDFs come from `/api/endorsement-pdf` (@react-pdf/renderer). The process is
  **apply → Screening Committee review → Board vote → notify, with no
  candidate interview**; that wording lives in `ENDORSEMENT_PROCESS`
  (`lib/endorsements.mjs`), the `.apply-steps` list on the application form,
  and `endorsement_path_meta.process_note`. `endorsed_at` is a real column
  stamped by a trigger — never publish `updated_at` as the endorsement date.
  Anon has **no SELECT** on `endorsement_applications`; the only public
  surface is the `public_endorsements` view. Since 2026-09-07 the race line
  (office · district · county · year), the election-cycle split (**Next
  cycle** tab; "current" is computed from the date, never stored), and days
  in stage (`status_changed_at`, never `updated_at`) all come from
  `lib/endorsement-race.mjs`. The form records who filled it in
  (`submitted_by_kind` candidate / campaign_staff / pac_staff plus name,
  role, email) and takes an optional photo into the private
  `endorsement-photos` bucket (`photo_path`); the public site still uses the
  curated photo in `lib/endorsement-content.mjs`. Full notes:
  `docs/endorsements-admin-setup.md`.
- **Removed modules (2026-08-06, DB + code):** c4 companies, launch day,
  admin email/news, call time. Their tables live in the locked `archive`
  schema; `admin_emails` is retired — access truth is `admin_users` +
  `admin_user_roles` + `role_permissions` only. Fundraising events
  (`/admin/events`) and elections are hidden until their migrations are
  applied (tables do not exist in production).
- The 2026-08-06 applied-DB reference and advisor status live in `docs/db/`.
  After the launch-day removal deploys, run
  `docs/db/post-code-merge/drop_launch_signups.sql`.

### Bill tracker "Last Updated" is generated (2026-11-13)

Never type the date into `LAST_UPDATED`. After editing `public/js/bill-data.js`
or any `/issues` page, run `npm run bills:stamp`
(`lib/bill-stamp.mjs`; in `lib/` because `.vercelignore` drops `scripts/`): it runs `seo:build`, fingerprints `BILLS`
plus every `/issues` page (SEO blocks excluded), and when that fingerprint
changed it stamps the current Eastern time (EST/EDT) into `LAST_UPDATED` and
prefills the card in `public/issues.html` and `public/issues/archive.html`.
`npm run check:bills` (in `npm test`) fails on a missed stamp. `prebuild`
runs it with `--deploy` on Vercel, stamping with the HEAD commit time, so a
forgotten stamp still ships a correct date and never fails the build.

JS (in `js/`):
- `bill-data.js` — static `BILLS` array (TO BE REPLACED by Supabase fetch)
- `scorecard-data.js` — static `HOUSE_MEMBERS` / `SENATE_MEMBERS` / `LEGISLATOR_SPONSORSHIPS` (TO BE REPLACED)
- `voting-records.js` — static roll calls + exception map (TO BE REPLACED)
- `news-statements.js` — static news items
- `bill-pipeline.js` — pipeline component
- `bill-detail.js` — bill detail page logic
- `enhancements.js`, `main.js`, `site-template.js`, `ohiopride-data.js`

CSS: `css/style.css`, `css/site-template.css`

### Brand kit (2026-10-23)

`/brand` (`public/brand.html`) is the public brand kit: every logo file in
SVG, PDF, PNG, WebP and JPG, colors, type, voice, social post specs, and
`/assets/logo/manifest.json`, a machine-readable index of every asset with
URL, size, background and intended use. Fetch the manifest first when you
need a logo file. **Derived formats are generated, not hand-made**:
`npm run brand:build` (`scripts/build-brand-assets.mjs`) rebuilds them from
the square wordmark SVGs and the banner SVG (PDFs via headless Chromium, so
outputs are committed; the build is deterministic). Edit sources, run the
build, commit everything. Notes in `docs/brand-system.md`.

### Drag Out The Vote Ohio (2026-10-02)

Two static GOTV pages, `/vote` (voter resource) and `/dragoutthevote`
(performer guide), under `public/vote/` and `public/dragoutthevote/`.
`/vote` uses the full site chrome (shared header and footer, subpage hero,
`public/vote/vote-page.css`); only the guide keeps the campaign look in
`vote.css`.
**Every date, hour, link and line of weekly copy lives in
`public/vote/config.js`**; `npm run vote:build` writes it into both pages and
`npm run check:vote` (also in `npm test`) fails when they drift. Never type a
date into those HTML files. Copy rules enforced by `tests/vote-pages.test.mjs`:
"absentee ballot" only, no em or en dashes, no candidate names, no "Paid for
by". The ten graphics under `public/dragoutthevote/assets/` are placeholders
design swaps in place. Full notes: `docs/drag-out-the-vote/README-WORK-ORDER.md`.

### Submission notifications (2026-08-20)

**Every public form emails staff on submit**, through `lib/notify.mjs`
(Resend) — contact, connect, event RSVPs, newsletter, volunteer, internship,
Pride road tour, endorsements, and the "Not sure yet" prospective-candidate
form on `/endorsement/screening` (`form-name=candidate-interest` through
`/api/form-submit`, stored in `form_submissions`; it is not an endorsement
application). Recipients default to `zach@ohiopride.org`
(contact also keeps `info@ohiopride.org`) and are overridable per kind by env.

Two things to keep straight:

- **Staff alerts are Resend; the submitter's confirmation is still MailerLite.**
  MailerLite has no transactional send, which is why the two channels differ.
- **Endorsements have no server hop of their own.** `/endorsement/screening`
  inserts into `endorsement_applications` from the browser with the anon key,
  so the page pings `/api/endorsement-notify` with just the candidate's email
  and that endpoint re-reads the row under the service role. Never build the
  email from the request body. An optional Supabase database webhook (gated on
  `SUBMISSION_WEBHOOK_SECRET`) is the backstop for a tab that closes early.

Notifications are best-effort by design: `notifySubmission()` never throws and
never fails a submission that already reached the database. Full notes:
`docs/submission-notifications.md`.

### Motion and accessibility pass (2026-11-21)

- **Nothing loops on its own.** The Progress Pride banner, the stripe, the
  hero divider and progress fills sweep once on load; the nav Donate ring and
  the pride CTA (`.btn-pride-shimmer`, now a navy pill with a rainbow ring,
  because white on the old rainbow fill fell to ~1.1:1) sweep only while
  hovered or focused; the board name strip moves with the scroll. WCAG 2.2.2:
  do not add an animation that runs more than 5 seconds by itself.
- **Page transitions** are CSS-only cross-document view transitions in
  `public/css/style.css`, off under reduced motion.
- **Scroll-driven effects need `overflow: clip`, not `hidden`,** on every
  clipping ancestor: a hidden box is a scroll container and freezes a
  `view()` timeline (the board hero and name strip carry both, hidden first
  as the fallback).
- **Reveal** (`main.js`, `enhancements.js`) hides only what starts below the
  fold, never with reduced motion, and print shows everything.
- **Every static page has `<main id="main">`** for the injected skip link;
  links inside running text are underlined (`style.css`). Small text on navy
  stays at or above 4.5:1 (`--text-dim` and `--end-text-dim` are #8aa6c1).

### SEO is generated, not hand written (2026-08-16)

**`lib/seo.mjs` is the one place page metadata lives.** One entry per URL —
title, description, social card, sitemap priority — read by four consumers:

- `scripts/build-seo.mjs` writes the `<!-- seo:start -->` … `<!-- seo:end -->`
  block into every `public/**/*.html`. Run `npm run seo:build`. Editing that
  block by hand is pointless; the next run overwrites it.
- `app/sitemap.js` and `app/robots.js` serve `/sitemap.xml` and `/robots.txt`.
  The old `public/sitemap.xml` and `public/robots.txt` are **deleted** — do not
  bring them back, they would shadow the routes and drift again.
- `scripts/check-seo.mjs` (`npm run check:seo`) fails when any of it drifts,
  including when a new page under `public/` has no registry entry.

Bill pages are **derived from `public/js/bill-data.js`**, not listed by hand, so
a bill's title, description and JSON-LD follow its status automatically. The
generator also prefills the bill hero (`billTitle`, `statusBadge`, sponsors,
outbound links) that `js/bill-detail.js` used to write only at runtime.

Adding a page: create it, add an entry to `PAGES` (or `noindex: true` for
internal pages), run `npm run seo:build`, commit both. Full notes: `docs/seo.md`.

API functions. The implementations live in `lib/functions/*.mjs` and are
exported as App Router route handlers by one-line wrappers in
`app/api/<name>/route.js`. They are plain web handlers,
`(Request) => Response`, so the wrapper just re-exports them as GET and POST.
There is deliberately no root `api/` directory: under a framework preset the
framework owns `/api/*`, and keeping both invites a routing conflict.
Endpoints (`/api/<name>`):
- `actblue-sync.mjs` — hourly cron + admin "Sync now"; pulls ActBlue's CSV API
  (`paid`, `refunded`, `cancelled_recurring`) with `ACTBLUE_CLIENT_UUID` /
  `ACTBLUE_CLIENT_SECRET` and reconciles through `lib/actblue.mjs` (one founding
  row per person, every payment in `donors` keyed on the lineitem, contacts
  enriched fill-never-overwrite, refunds and cancellations stamped). Logs to
  `actblue_sync_runs`. Protect with `CRON_SECRET`. Full notes: `docs/actblue-sync.md`
- `board-members.mjs` — feeds `/board`
- `founding-member-tiers.mjs` — feeds tier cards on `/founding-members` and `/donate/founding-member`
- `founding-members-progress.mjs` — 1,969 progress bar
- `public-members.mjs` — public donor roster, grouped by tier
- `site-leadership.mjs` — footer disclaimer block
- `submission-created.js` — legacy form handler
- `endorsement-notify.mjs` — staff email for a new endorsement application (the
  screening form inserts from the browser, so this is its only server hop)
- `admin-contacts-import.mjs` — ActBlue CSV reconciliation for /admin/contacts (contribution files use the same `lib/actblue.mjs` reconciliation as the cron)
- `admin-user-manage.mjs` — invite / set_password / update_email / send_password_reset
- `admin-dashboard.mjs` — aggregated stats for /admin/dashboard
- `app/api/endorsement-pdf/route.js` — candidate packet PDF (implementation lives in the route; it needs JSX)

Supabase migrations (`supabase/migrations/`, all dated 2026-04-22 onward):
- `20260422015834_initial_schema.sql` — `board_members`, `founding_members` (+ `display_name`, `is_public`, `is_vetted`, `actblue_contribution_id`), `founding_member_tier()` fn, `founding_members_public` view, `founding_members_progress()` rpc
- `20260422020014_configuration_tables.sql` — `founding_member_tiers`, `sponsorship_tiers`, `site_leadership`
- `20260422060000_founding_members_recurrence.sql` — adds `recurrence` to `founding_members`, replaces `founding_member_tier()` to take recurrence
- `20260424000000_scorecard.sql` — `bills`, `roll_calls`, `legislator_vote_exceptions`. NO `legislators` table yet.
- `20260424100000_scorecard_grading.sql` — grading helpers
- `20260424110000_news_statements.sql` — news_statements

## What is and isn't already in Supabase

| Surface              | In DB?  | Page reads from DB?         |
|----------------------|---------|------------------------------|
| Board members        | Yes     | Yes (`board-members.mjs`)    |
| Founding member tiers| Yes     | Yes (`founding-member-tiers.mjs`) |
| Public donor roster  | Yes (view) | Yes (`public-members.mjs`)|
| Progress bar         | Yes (rpc) | Yes (`founding-members-progress.mjs`) |
| Site leadership      | Yes     | Yes (`site-leadership.mjs`)  |
| Bills catalog        | Yes     | **No** — pages still use `js/bill-data.js` |
| Roll calls           | Yes     | **No** — pages still use `js/voting-records.js` |
| Legislators          | **No**  | Static `js/scorecard-data.js` |
| Sponsorships         | **No**  | Static `LEGISLATOR_SPONSORSHIPS` map |

This is the gap closed by Round 3 (PR bundle 20260427-issues-scorecard-supabase).

## Founding member donor reference (for tracker)

Public donor display order is set explicitly via `display_order` column on `founding_members`. Order is **not** by donation date or amount.

| order | name              | amount  | zip   | county      |
|-------|-------------------|---------|-------|-------------|
| 1     | Zachary V Smith   | $25.00  | 45202 | Hamilton    |
| 2     | Jesse Shepherd    | $25.00  | 45248 | Hamilton    |
| 3     | Nicole Green      | $19.69  | 45420 | Montgomery  |
| 4     | Matthew Joseph    | $100.00 | 45420 | Montgomery  |

`county` is **derived, not free-text**: the `fill_oh_county()` trigger on
`founding_members` and `donors` looks the city up in `public.oh_city_county`
(118 cities) and falls back to the ZIP in `public.zip_lookup` (45 ZIPs), taking
only values that exist in `public.ohio_counties`. **`public.ohio_zip_county`
(the 1,359-ZIP HUD crosswalk) is NOT applied in production** — its migration
`20260427000000_ohio_zip_county.sql` sits unapplied, so `county_for_zip()`
answers null for most Ohio ZIPs. Applying it is the fix if county coverage
matters; until then a member outside those 118 cities and 45 ZIPs gets a null
county and the sync leaves it null rather than guessing.

## Standing platform decisions

- **DB:** Supabase (Postgres). RLS enabled by default; public read where pages need it.
- **Hosting:** Vercel. Functions in `api/*.mjs` (Node ESM, web handler signature); config in `vercel.json` (cleanUrls, redirects, headers, hourly `actblue-sync` cron).
- **Donations:** ActBlue. Donor sync runs via `/api/actblue-sync` (Vercel cron, hourly) into `founding_members`, `donors` and `contacts` through the CSV API; credentials live only in Vercel env (`ACTBLUE_CLIENT_UUID`, `ACTBLUE_CLIENT_SECRET`, `CRON_SECRET`). Never commit them.
- **Frontend:** Next.js (App Router, JavaScript, no TypeScript) wrapping the existing plain HTML + vanilla JS pages, which are served from `public/` until each one is ported. Pages fetch from the `/api/*` route handlers, which proxy to Supabase using the service-role key (kept server-side). Run it with `npm run dev`; `npm run build` must pass before a PR lands.

### ActBlue sync (2026-09-08)

- **The sync is real now.** Before 2026-09-08 it called a non-existent
  endpoint with unset credentials and had never ingested anything.
  `lib/actblue.mjs` owns the CSV API client, row mapping and reconciliation;
  the cron handler and the admin CSV import both call it.
- **Founding members are people, not payments.** Recurrence Number 1 of a
  founding refcode makes the row; installments and repeat gifts go to
  `donors`. Admin-curated columns (`display_name`, `is_public`, `is_vetted`,
  `notes`, `elected_office`, `jurisdiction`, `public_quote`,
  `founding_number`) are never written by the sync after insert.
- **Refunded seats do not count.** `refunded_at` is set by the sync;
  `founding_members_progress()`, `founding_members_public` and
  `contacts_directory` exclude refunded rows. Rows are never deleted.
- **`founding_member_tiers.actblue_url` exists live** as of 2026-09-08; the
  tiers endpoint had been 500ing without it.
- New founding members are private until vetted unless
  `ACTBLUE_SYNC_AUTO_PUBLISH=true`, and the sync sets `display_name` to
  "First L." on insert. Since 2026-12-03 `display_name` can never be blank (a
  trigger fills it from `founding_member_public_name(full_name)`, the SQL twin
  of `lib/public-name.mjs`), and `founding_members_public` never falls back to
  `full_name`, so vetting a row cannot publish a legal name or email.
- **`/api/actblue-sync` refuses unauthenticated calls.** Without `CRON_SECRET`
  the hourly cron cannot authenticate and only a signed-in admin with
  `donors:write` can sync. A contribution-level CSV import needs
  `donors:write` too, because it creates members and gifts.

## Things to never do

- Don't pull live ActBlue donor PII into the repo or a shared doc.
- Don't commit ActBlue credentials or `CRON_SECRET`; they live only in Vercel env.
- Don't read/write site code from Drive — always treat the Git repo as source of truth.
- Don't put county into `founding_members` as free text. It's derived from ZIP via the trigger in migration `20260427000001_founding_members_county_from_zip.sql`.
- Don't ship Donor zips/addresses on the public roster — only first name, last initial, city, county.

## Useful queries

```sql
-- Donor roster, in display order, with derived county
SELECT display_order, first_name, last_initial, usps_city, county_name, amount
FROM   public.founding_members
ORDER  BY display_order;

-- ZIP -> primary county
SELECT public.county_for_zip('45420');  -- null today: zip_lookup holds 45 ZIPs and 45420 is not one

-- Legislator scorecard
SELECT * FROM public.legislator_scorecard ORDER BY chamber, district;
```
