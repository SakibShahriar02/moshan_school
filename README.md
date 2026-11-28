# Mosan High School Result Management System

Production-ready React + TypeScript + Tailwind CSS + Supabase result management
system for Mosan High School (Classes 6–10, ~150–200 students, scalable).

- Navy sidebar (`#0f2a44`), white / light-gray content, emerald accents
- Supabase Auth + Row Level Security, three roles: `admin`, `teacher`, `head_teacher`
- Excel-style marks entry, server-side GPA / merit calculation, result approval
  workflow (Draft → Submitted → Approved → Published → Locked)
- ExcelJS import / export, Recharts dashboard, A4-printable report cards
- No dummy buttons, no hardcoded dashboard statistics, no localStorage database

## Live Supabase project

The Supabase project is already created and reachable (Auth health endpoint
returns 200, GoTrue v2.199.0). The REST root returns 401 for the publishable
key — that is expected and is **not** a failure.

Paste these values into your local `.env` (never commit `.env`).
The URL is your project URL; the publishable key is copied from
Supabase Dashboard → Settings → API — it is not printed in this README,
so this project can be shared safely:

```env
VITE_SUPABASE_URL=https://nunhpjqouvvkmteqpvgh.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your-publishable-key
```

The app also accepts `VITE_SUPABASE_ANON_KEY` (preferred when both are set).
**Never** put the `service_role` key in frontend code or in `.env`.

> Tables do **not** exist in this project yet — the migrations have not been
> run. Follow the setup steps below before first use.

## 1. Run the database migration

1. Open the Supabase Dashboard for the project above → **SQL Editor** → **New query**.
2. Paste the entire contents of `supabase/migrations/0001_init.sql` and click **Run**.
   This creates all tables (profiles, user_roles, students, academic_years,
   classes, sections, groups, enrollments, subjects, subject_assignments,
   student_subjects, teacher_assignments, exams, exam_subjects, marks,
   grading_scales, results, result_subjects, audit_logs, school_settings),
   UUID primary keys, foreign keys, unique constraints, indexes, RLS policies,
   the mark-maxima trigger, the published-result lock trigger, and the
   `SECURITY DEFINER` function `calculate_and_publish_results(exam_id)`.
3. Do **not** attempt to run migrations via the API with the publishable key —
   it cannot do that. Use the SQL Editor (or the Supabase CLI with a
   database password / access token).

## 2. Seed demonstration data (optional)

In the SQL Editor, run `supabase/seed.sql`. It creates academic year 2026,
Classes 6–10 / Section A, the four groups, the grading scale, the three exams,
and 12 **clearly labelled demo students** (`Demo Student 01` … `Demo Student 12`).

- Demo data is for testing only. Import real students via the Excel import
  page before real use.
- The Classes 9–10 Science subject list in the seed is an **illustrative
  sample, not a verified curriculum** — the administrator must verify or
  replace it before publishing real results.

## 3. Create the first admin user (no public registration)

Public sign-up is disabled in the app. Create users in the Dashboard:

1. **Authentication → Users → Add user** — enter the admin's email and a
   temporary password (the user signs in with these).
2. Copy the new user's UUID, then run this SQL in the SQL Editor
   (replace the UUID / name / email):

```sql
insert into profiles (id, full_name, email)
values ('<USER_UUID>', 'Admin Name', 'admin@mosanhigh.edu');

insert into user_roles (user_id, role)
values ('<USER_UUID>', 'admin');
```

3. Repeat for teachers (`role = 'teacher'`) and the head teacher
   (`role = 'head_teacher'`), then assign teachers to classes/subjects on
   the **Teachers** page. Teachers only see their assigned classes/subjects
   (enforced by RLS policies on `marks` and read policies elsewhere).

## 4. Run the app

```bash
npm install
cp .env.example .env   # then paste the live values from above
npm run dev            # http://localhost:5173
npm run build          # production build
npm test               # vitest unit tests (GPA, ranking, validation)
```

## 5. Deploy

Vercel or Netlify: import the repo, set the same two environment variables
(`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`) in the hosting
dashboard, and deploy. No server is needed — the frontend talks to Supabase
directly under RLS.

## Before publishing real results

The administrator must verify:

1. The subject list for every class/group (Subjects page) — especially
   Classes 9–10, whose seed list is illustrative only.
2. The grading policy (Settings page / `grading_scales`): Bangladesh scale
   80+ A+ 5.00, 70–79 A 4.00, 60–69 A- 3.50, 50–59 B 3.00, 40–49 C 2.00,
   33–39 D 1.00, below 33 F 0.00.
3. Exam component maxima (CQ / MCQ / Practical / Written) in `exam_subjects`
   — marks above a maximum are rejected by the frontend **and** by the
   database trigger.
4. That every required mark is entered: publishing is blocked server-side
   if any required subject mark is missing.

## How results are calculated

- Subject grade from percentage; required-subject fail ⇒ GPA 0 and Fail.
- Optional (4th) subject bonus = `max(GP − 2, 0)`; GPA capped at 5.00.
  An optional-subject failure alone does **not** fail the student.
- Merit rank: passing students only, within the exam, by total marks;
  ties share a rank (1, 1, 3 …).
- Calculation happens server-side in `calculate_and_publish_results()`
  (called from Results → “Calculate & Publish”). The frontend GPA code in
  `src/lib/gpa.ts` mirrors it for preview only.
- Published results cannot be edited without an authorized unlock; unlocks
  and publishes are written to `audit_logs`.

## Marks entry

Filters: academic year, exam, class, section, subject. Students load in
roll order. Features: keyboard navigation (arrows / Enter), bulk paste from
Excel, CQ / MCQ / Practical / Written components, AB (absent) marking,
draft save, bulk save, submit for approval, real-time max validation,
pending-marks indicators. Missing ≠ absent ≠ zero.

## Excel

- Exports (ExcelJS, real `.xlsx`): class-wise tabulation, group-wise
  tabulation, subject-wise marks, student database, merit list, passed,
  failed, individual marksheets, full school results.
- Import (students / marks): preview, validation, duplicate detection and
  error reporting before committing. Student template columns:
  `student_code, name, class_name, section, group, roll`.
  Marks template columns: `student_code, cq, mcq, practical, written, absent (AB)`.

## Testing checklist

- [ ] Auth: admin / teacher / head_teacher sign in; a teacher cannot open
      another teacher's class/subject data (RLS).
- [ ] GPA: boundary cases in `src/lib/gpa.test.ts` (`npm test`) — A+ at 80,
      D at 33, fail ⇒ GPA 0, optional bonus capped at 5, tie ranks.
- [ ] Marks: entering a value above the component maximum is rejected;
      missing vs absent vs zero are distinguished.
- [ ] Import: duplicate student codes and out-of-range marks are reported
      before commit.
- [ ] Export: tabulation / merit list XLSX files open with correct totals,
      GPA, merit and pass/fail.
- [ ] Locking: a published result cannot be edited until unlocked, and the
      unlock appears in Audit Logs.
- [ ] Dashboard numbers change when real data is added (nothing hardcoded).

## Security notes

- Only the anon / publishable key ships in the frontend; RLS enforces every
  read/write. The `service_role` key must never appear in this repo.
- All student data is protected by RLS; there is no public registration.
- Marks are validated on the frontend and again by a database trigger.

## Deploy from GitHub (GitHub Pages)

1. Push this code to the `main` branch of `SakibShahriar02/moshan_school`.
2. In the repo go to **Settings → Secrets and variables → Actions** and add two secrets:
   - `VITE_SUPABASE_URL` = `https://nunhpjqouvvkmteqpvgh.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = your Supabase publishable (anon) key — never the secret/service-role key.
3. The included workflow (`.github/workflows/deploy.yml`) builds the app and publishes `dist/` to the `gh-pages` branch on every push to `main`.
4. In **Settings → Pages**, set the source to the `gh-pages` branch. The live site is then https://sakibshahriar02.github.io/moshan_school/
