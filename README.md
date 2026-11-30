# Calitra — lab equipment booking

Calitra (https://calitra.app) replaces labs' paper sign-up sheets with a bilingual (English / 日本語)
web app. Each lab is a separate tenant; Komaba Lab is one of them (and the local demo data). Members see live
availability, book a slot in a few taps (including from a QR code on the instrument), and manage their
bookings. Admins manage equipment, QR labels, and users.

Built from the PRD (*Lab Equipment Booking App (MVP)*, Nov 29 2026) and the Claude Design project *Lab Booking*.

## Stack

| Layer | Choice |
| --- | --- |
| App + API | Next.js 16 (App Router, TypeScript), route handlers under `src/app/api` |
| Database + auth | Supabase: Postgres 17 with an exclusion constraint against double bookings, row-level security, magic-link email sign-in |
| i18n | next-intl without locale routing. Language is a per-user setting; messages in `messages/{en,ja}/*.json` |
| Styling | The design's *Broadsheet* system (`src/app/globals.css`), Tailwind v4 utilities, Source Serif 4 + Noto Serif JP |
| Calendar | Custom CSS-grid day and week views (matches the design; FullCalendar not needed) |
| QR | `qrcode` (PNG and SVG, server-side) |
| Tests | Vitest (unit + database), Playwright (end-to-end) |

## Run it locally

Prerequisites: Node 24 (`nvm use`), Docker Desktop running, Supabase CLI.

```bash
npm install
supabase start                # Postgres, Auth, Storage, and a mail catcher in Docker
cp .env.example .env.local    # then paste the URL and keys printed by `supabase start`
npm run db:reset              # apply migrations + seed the demo lab
npm run dev                   # http://localhost:3000
```

`.env.local` needs `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`
and (for the seed script and tests) `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres`.
Add `GOOGLE_TRANSLATE_API_KEY` for automatic translation (see below); everything works without it, untranslated.

### Signing in locally

Sign-in is by magic link; there is no self-signup. Locally, emails land in Mailpit at http://127.0.0.1:54324.
Or skip email entirely:

```bash
npm run login-link -- m.suzuki@mse.hokuto-u.ac.jp        # prints a one-time sign-in URL
```

Seeded accounts (all `@mse.hokuto-u.ac.jp`): admins `y.yamamoto`, `t.hayashi`; members `m.suzuki`
(Japanese UI), `e.carter` (English UI), `k.sato`, `w.zhang`, `s.takahashi`, `p.nair`; `d.ito` is deactivated.
The seed places bookings relative to *today in Tokyo*, so re-run `npm run db:reset` for a fresh demo.

## Tests

```bash
npm test             # i18n key check + unit tests + database integration tests
npm run test:e2e     # Playwright: QR → book (both languages, phone + desktop), real magic-link email via
                     # Mailpit, API 403s, concurrent booking, axe accessibility on every screen
npm run typecheck
npm run i18n:backfill  # sync sign-in email language; translate missing languages (needs the Google key)
```

- `scripts/check-i18n.mjs` fails if a key or ICU placeholder is missing in either language (I18N-1).
- `tests/db/` signs in as real seeded users, so RLS is exercised. It proves that two simultaneous requests for
  one slot produce exactly one booking (NFR-7), and covers the rules: length, step alignment, past start,
  maintenance, inactive equipment, and advance window. It also covers editing a started booking, member vs
  admin permissions, and last-admin protection.

## Labs, onboarding and operators

- **Landing page**: signed-out visitors to `/` see the marketing page; signed-in users get their lab's dashboard.
  It's written once in `landing/template.html`, with the text in `landing/en.json` and `landing/ja.json`.
  `npm run landing` (also run before every build) writes `public/landing/<lang>.html`; assets are in `public/assets/`.
  The language is the visitor's own choice (`/?lang=ja`, remembered in the `lang` cookie the sign-in pages also use),
  then their device language, then their location (Japan → Japanese), else English.
- **Waitlist** ("Keep me posted" on the landing page) posts to Formspree (`formspree.io/f/xzdkrekv`), with the
  visitor's email, optional feature choice and page language.
- **Self-serve sign-up** (`/signup`): lab name, time zone, language, and the founder's name and email. Creates
  the lab and makes the founder its first admin, then emails a sign-in link straight into adding equipment.
- **Operator console** (`/operator`): Calitra staff see every lab (members, instruments, admins, source) and
  can create a lab for someone or disable one (its members are locked out; nothing is deleted). Operators are
  the sign-in emails in `CALITRA_OPERATORS`; everyone else gets a 404.
- Everyone signs in at the same address; their email decides which lab they see (one email, one lab). Row-level
  security keeps labs' data apart.

## How it works

- **One language per person**: everyone sees only their own language (profile setting), everywhere. The only
  deliberate exceptions are the language switcher (each option named in its own language) and the printed QR
  label (a shared sticker). `tests/e2e/one-language.spec.ts` fails if any page shows Japanese to an English user.
- **Type once, translated once**: equipment text (name, description, usage notes, area, location, maintenance
  note), user names and booking notes are typed in the writer's own language. On save the server translates
  into every other language once with Google Cloud Translation and stores a per-language map
  (`{"en": …, "ja": …}`), plus which language is the original (`translation_meta`). Nothing is translated
  when a page is viewed. Rules (`src/lib/i18n-fields.ts`): the original author's edit re-translates every
  language; anyone else's edit corrects only their own language. If translation fails, the original is saved
  and readers fall back to it; `npm run i18n:backfill` fills gaps later.
- **Text reaches the browser in one language only**: pages and API responses send rows already resolved to
  the viewer's language (`src/lib/views.ts`, data loaders in `src/lib/data.ts`).
- **Adding a language** later: add it to `src/i18n/locales.ts`, add `messages/<code>/` (the i18n check enforces
  key parity), insert it into `public.locales`, add a branch to the sign-in email template, then run
  `npm run i18n:backfill` to translate existing content.
- **Double-booking prevention** is in the database: `EXCLUDE USING gist (equipment_id WITH =, time_range WITH &&)
  WHERE status = 'confirmed'` on half-open `[start, end)` ranges. A violation becomes `BOOKING_CONFLICT`.
- **Booking rules** (min/max length, slot-step alignment, not in the past, not under maintenance, not inactive,
  advance window, started bookings may only be ended early) live in the `bookings_validate` trigger. The client
  mirrors them in `src/lib/availability.ts` for instant inline messages. The database stays the source of truth.
- **Authorization**: admin endpoints check the role and return 403 (`src/lib/api.ts`). RLS repeats every rule
  underneath, and a trigger stops members changing their own role and stops the last admin being demoted.
- **Errors** are returned as codes (`{ "code": "BOOKING_TOO_LONG" }`) and translated on the client (I18N-12).
- **Time zones**: everything is stored in UTC and shown in the lab's zone (`labs.timezone`, Asia/Tokyo). All
  date math goes through `src/lib/time.ts`, because servers run in UTC.
- **QR codes** encode `/q/<qr_token>`, a random token, so a label keeps working when the instrument is renamed.
  Signed-out scans go to sign-in and come back to the same page.
- **Magic links** use `token_hash` + `verifyOtp` (`/auth/confirm`) rather than PKCE, so a link still works when
  a phone's mail app opens it in a different browser from the one that requested it.
- Deactivating a user bans their auth identity and hides all data from them. Their past bookings stay visible to others.

## Deploying (calitra.app)

The Vercel project `calitra` deploys this repo; calitra.app points at it. Production needs a Supabase project, an
email sender, and a few environment variables.

1. **Supabase project** (Dashboard → New project): name `calitra`, region **Northeast Asia (Tokyo)**, choose a
   strong database password. Then, from this folder:
   ```bash
   supabase link --project-ref <ref>      # asks for the database password
   supabase db push                       # applies supabase/migrations
   ```
2. **Supabase Auth settings** (Dashboard → Authentication):
   - *Sign In / Providers → Email*: enabled. *Allow new users to sign up*: **off** (labs are created by `/signup`
     and admins on the server; nobody can create an account directly).
   - *URL Configuration*: Site URL `https://calitra.app`; Redirect URLs `https://calitra.app/**` and
     `https://*-anshul-maliks-projects.vercel.app/**` (previews).
   - *Emails → Magic Link*: subject
     `{{ if eq .Data.lang "en" }}Sign in to Calitra{{ else }}Calitraへのログイン{{ end }}` and body: the contents of
     `supabase/templates/magic_link.html`.
   - *Emails → SMTP Settings*: custom SMTP from Resend: host `smtp.resend.com`, port `465`, user `resend`, password
     = a Resend API key, sender `no-reply@calitra.app`, name `Calitra`. (Supabase's built-in sender only reaches
     team members and is rate-limited.)
   - *Rate Limits*: raise "emails per hour" to suit (Resend's free tier allows 100/day, 3,000/month).
3. **Resend** (Vercel Marketplace or resend.com): add the domain `calitra.app` and create the DNS records it
   shows (SPF/DKIM) in Vercel → Domains → calitra.app → DNS. Wait for "Verified".
4. **Vercel environment variables** (Production and Preview):
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (Supabase → Project
   Settings → API Keys), `APP_URL=https://calitra.app` (QR codes and email links), `GOOGLE_TRANSLATE_API_KEY`,
   `CALITRA_OPERATORS=<your email>`.
5. **First lab**: open https://calitra.app/signup (or `/operator` as an operator) and create the lab. Its admin
   gets the sign-in email; the QR stickers printed from the app point at `https://calitra.app/q/…`.
6. **Check**: sign in by email on a phone, scan a printed sticker, book a slot. Then run
   `npm run i18n:backfill` locally against production only if content was saved while translation was down
   (point `.env.local` at production temporarily; the script never deletes anything).

The demo seed (`npm run db:seed`) is for local development; it refuses to run against a remote database.

Microsoft (Entra ID) sign-in can be added later as a Supabase OAuth provider. `users.id` is the auth user id,
and accounts are matched by email, so existing records won't need rework.

## Where this differs from the design, and why

- **Text is typed once and machine-translated, and each person sees only their language** (product owner's
  call), instead of the PRD's separate EN/JA fields. Every language is still stored, so I18N-6's fallback applies.
- **No reminders and no "Add to calendar"**: notifications and calendar sync are out of MVP scope, so that copy was removed.
- **No "position" column for users**: NFR-4 limits personal data to name, email and furigana. Names are typed
  once and the other script is generated (e.g. 鈴木 美咲 → Misaki Suzuki), correctable by hand; furigana stays
  an optional field for Japanese sorting (I18N-11).
- **"Bookable up to N days ahead"** is kept as an optional per-instrument column (blank means no limit), because
  the design shows it. Fairness rules beyond that are Phase 3.
- **Darker accent for contrast (NFR-3)**: the design's cyan `#0088b0` is ~3.5:1 on the paper ground, below
  WCAG AA's 4.5:1 for text. Buttons, links and selected states use the ramp's 700 step (`#006786`); axe-core
  checks every screen in both languages (`tests/e2e/a11y.spec.ts`).
- **The slot that is running now can be booked**: at 10:40 on a 15-minute grid, "Book now" offers 10:30–11:00
  rather than making you wait until 10:45. Anything earlier counts as in the past.
