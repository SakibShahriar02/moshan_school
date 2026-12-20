import { supabase } from './supabase'
import { createZipBlob, type ZipFile } from './zip'

import m0001 from '../backup/migrations/0001_init.sql?raw'
import m0002 from '../backup/migrations/0002_fix_rls_recursion.sql?raw'
import m0003 from '../backup/migrations/0003_bengali_report_card.sql?raw'
import m0004 from '../backup/migrations/0004_mark_approval.sql?raw'
import m0005 from '../backup/migrations/0005_fix_publish_function.sql?raw'
import m0006 from '../backup/migrations/0006_publish_class_subjects_only.sql?raw'
import m0007 from '../backup/migrations/0007_publish_writes_result_subjects.sql?raw'
import m0008 from '../backup/migrations/0008_public_read_school_settings.sql?raw'
import m0009 from '../backup/migrations/0009_auto_approve_on_submit.sql?raw'
import m0009b from '../backup/migrations/0009b_class8_subjects.sql?raw'
import m0010 from '../backup/migrations/0010_reset_academic_data.sql?raw'
import m0011 from '../backup/migrations/0011_subject_groups.sql?raw'
import m0012 from '../backup/migrations/0012_group_aware_publish.sql?raw'
import m0013 from '../backup/migrations/0013_preselection_exam.sql?raw'
import m0014 from '../backup/migrations/0014_component_pass_marks.sql?raw'
import m0015 from '../backup/migrations/0015_component_wise_publish.sql?raw'
import m0016 from '../backup/migrations/0016_total_pass_marks.sql?raw'
import m0017 from '../backup/migrations/0017_total_pass_is_sum.sql?raw'
import m0018 from '../backup/migrations/0018_combined_pass_mark.sql?raw'
import m0019 from '../backup/migrations/0019_optional_component_pass.sql?raw'
import m0020 from '../backup/migrations/0020_subject_sections.sql?raw'
import m0021 from '../backup/migrations/0021_agriculture_subject.sql?raw'
import m0023 from '../backup/migrations/0023_merit_for_failed.sql?raw'
import m0024 from '../backup/migrations/0024_section_wise_merit.sql?raw'

const MIGRATIONS: { name: string; sql: string }[] = [
  { name: '0001_init.sql', sql: m0001 },
  { name: '0002_fix_rls_recursion.sql', sql: m0002 },
  { name: '0003_bengali_report_card.sql', sql: m0003 },
  { name: '0004_mark_approval.sql', sql: m0004 },
  { name: '0005_fix_publish_function.sql', sql: m0005 },
  { name: '0006_publish_class_subjects_only.sql', sql: m0006 },
  { name: '0007_publish_writes_result_subjects.sql', sql: m0007 },
  { name: '0008_public_read_school_settings.sql', sql: m0008 },
  { name: '0009_auto_approve_on_submit.sql', sql: m0009 },
  { name: '0009b_class8_subjects.sql', sql: m0009b },
  { name: '0010_reset_academic_data.sql', sql: m0010 },
  { name: '0011_subject_groups.sql', sql: m0011 },
  { name: '0012_group_aware_publish.sql', sql: m0012 },
  { name: '0013_preselection_exam.sql', sql: m0013 },
  { name: '0014_component_pass_marks.sql', sql: m0014 },
  { name: '0015_component_wise_publish.sql', sql: m0015 },
  { name: '0016_total_pass_marks.sql', sql: m0016 },
  { name: '0017_total_pass_is_sum.sql', sql: m0017 },
  { name: '0018_combined_pass_mark.sql', sql: m0018 },
  { name: '0019_optional_component_pass.sql', sql: m0019 },
  { name: '0020_subject_sections.sql', sql: m0020 },
  { name: '0021_agriculture_subject.sql', sql: m0021 },
  { name: '0023_merit_for_failed.sql', sql: m0023 },
  { name: '0024_section_wise_merit.sql', sql: m0024 },
]

/** Tables in foreign-key-safe restore order (parents before children).
 *  orderBy defaults to ['id']; subject_sections has a composite
 *  primary key and no id column, so it orders by its key columns. */
export const TABLES: { name: string; exclude?: string[]; orderBy?: string[] }[] = [
  { name: 'academic_years' },
  { name: 'classes' },
  { name: 'sections' },
  { name: 'groups' },
  { name: 'subjects' },
  { name: 'subject_sections', orderBy: ['subject_id', 'section_id'] },
  { name: 'exams' },
  { name: 'exam_subjects' },
  { name: 'students' },
  { name: 'enrollments' },
  { name: 'student_subjects' },
  { name: 'subject_assignments' },
  { name: 'profiles' },
  { name: 'user_roles' },
  { name: 'teacher_assignments' },
  { name: 'grading_scales' },
  { name: 'school_settings' },
  { name: 'marks', exclude: ['total'] }, // total is a generated column
  { name: 'results' },
  { name: 'result_subjects' },
  { name: 'audit_logs' },
]

type Row = Record<string, unknown>

async function fetchAll(table: string, orderBy: string[] = ['id']): Promise<Row[]> {
  const rows: Row[] = []
  const pageSize = 1000
  for (let from = 0; ; from += pageSize) {
    let query = supabase.from(table).select('*')
    for (const col of orderBy) query = query.order(col)
    const { data, error } = await query.range(from, from + pageSize - 1)
    if (error) throw new Error(`Could not read ${table}: ${error.message}`)
    rows.push(...((data ?? []) as Row[]))
    if (!data || data.length < pageSize) break
  }
  return rows
}

export function sqlValue(v: unknown): string {
  if (v === null || v === undefined) return 'NULL'
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL'
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (typeof v === 'object') return `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`
  return `'${String(v).replace(/'/g, "''")}'`
}

export function rowsToInsertSql(table: string, rows: Row[], exclude: string[] = []): string {
  if (!rows.length) return `-- ${table}: no rows\n`
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((c) => !exclude.includes(c))
  const lines: string[] = [`-- ${table}: ${rows.length} row(s)`]
  const batch = 200
  for (let i = 0; i < rows.length; i += batch) {
    const values = rows.slice(i, i + batch).map((r) => `(${cols.map((c) => sqlValue(r[c])).join(', ')})`)
    lines.push(`insert into ${table} (${cols.join(', ')}) values\n${values.join(',\n')}\non conflict do nothing;`)
  }
  return lines.join('\n') + '\n'
}

const RESTORE_README = `MOSAN HIGH SCHOOL RESULT MANAGEMENT SYSTEM — BACKUP
====================================================

WHAT IS INSIDE
- data/<table>.json     Every row of every database table, exactly as saved.
- restore-data.sql      The same data as INSERT statements, in an order
                        that respects foreign keys. Rows that already exist
                        are skipped (ON CONFLICT DO NOTHING).
- schema/migrations/    The SQL files that build the database structure
                        (tables, security rules, publish function).
- manifest.json         When the backup was made and how many rows each
                        table held.
- This README.

KEEP THIS FILE PRIVATE. It contains student names, guardian phone numbers
and teacher emails. Never upload it to GitHub or share it publicly.

WHAT IS NOT INSIDE
- Sign-in passwords. A browser backup cannot read password hashes. The
  accounts themselves (emails, names, roles) ARE in data/profiles.json and
  data/user_roles.json, so they can be recreated (see Path B step 3).
- The website code. The code lives in the GitHub repository; download it
  any time from the repository page (Code -> Download ZIP), or use the
  "Download source code" button in Settings. The schema folder above
  mirrors the repository's supabase/migrations.

RESTORE PATH A — SAME SUPABASE PROJECT (data recovery)
Use when the project still exists but data was lost or damaged.
1. Supabase Dashboard -> SQL Editor.
2. Run restore-data.sql (whole file). Existing rows are skipped, missing
   rows are inserted back.
3. For a clean replace instead of a merge, first clear the data tables
   (this deletes current data — only do it when you are sure):
     truncate result_subjects, results, marks, teacher_assignments,
       student_subjects, subject_assignments, subject_sections,
       enrollments, exam_subjects,
       exams, students, subjects, sections, classes, groups,
       academic_years, grading_scales, school_settings, audit_logs
       restart identity cascade;
   Then run restore-data.sql. (profiles and user_roles are left alone so
   sign-ins keep working.)

RESTORE PATH B — NEW SUPABASE PROJECT (full rebuild)
1. Create a new Supabase project.
2. SQL Editor: run the schema migrations in filename order, EXCEPT skip
   these four:
     0009b_class8_subjects.sql, 0010_reset_academic_data.sql,
     0013_preselection_exam.sql
       (they seed sample data that this backup already contains)
     0021_agriculture_subject.sql
       (it looks up the live Class 8 sections, Home Economics and its
       exam, which do not exist yet on a fresh project — it stops with
       "Class 8 Section A not found". The Agriculture subject, its exam
       row and both section scopes arrive with restore-data.sql in
       step 3. Verified on a local rebuild, 2026-12-20.)
3. Run restore-data.sql.
3b. Optional confirmation: run 0021_agriculture_subject.sql now. After
   the restore it succeeds and changes nothing (every row it would add
   already exists); its Part 3 output should show AGR8 -> A and
   HEC -> B for Class 8.
4. Recreate sign-in accounts: Authentication -> Add user for the admin
   and each teacher (emails are in data/profiles.json), with new
   passwords. New accounts get new internal IDs. If an ID differs from
   data/profiles.json, point the restored rows at the new ID, e.g.:
     update profiles set id = '<new-id>' where email = '<email>';
     update user_roles set user_id = '<new-id>' where user_id = '<old-id>';
     update teacher_assignments set teacher_id = '<new-id>' where teacher_id = '<old-id>';
     update marks set entered_by = '<new-id>' where entered_by = '<old-id>';
     update audit_logs set user_id = '<new-id>' where user_id = '<old-id>';
   (Skip this when an ID already matches.)
5. Redeploy the two Edge Functions (create-teacher, manage-teacher) from
   the repository's supabase/functions folder.
6. Authentication settings: public sign-up OFF, Confirm email ON.
7. Update the GitHub repository secrets SUPABASE_URL and the publishable
   key to the new project's values, then redeploy the site (any push, or
   Actions -> re-run the deploy workflow).

NOTE
For a full-fidelity backup that also carries password hashes, use the
pg_dump scripts (mosan-backup.bat / .sh) — they connect directly to the
database. This Settings backup is the convenient one-click copy of the
data and schema.
`

export interface BackupResult {
  blob: Blob
  filename: string
  counts: Record<string, number>
  totalRows: number
}

export async function buildBackup(onProgress: (msg: string) => void): Promise<BackupResult> {
  const encoder = new TextEncoder()
  const files: ZipFile[] = []
  const counts: Record<string, number> = {}
  const sqlParts: string[] = [
    '-- Mosan High School Result Management System — data restore',
    `-- Generated ${new Date().toISOString()} from Settings -> Backup.`,
    '-- Run in the Supabase SQL Editor. Existing rows are skipped.',
    '-- See README-restore.txt inside the backup zip for full instructions.',
    '',
  ]

  for (const t of TABLES) {
    onProgress(`Reading ${t.name}…`)
    const rows = await fetchAll(t.name, t.orderBy)
    counts[t.name] = rows.length
    files.push({ name: `data/${t.name}.json`, data: encoder.encode(JSON.stringify(rows, null, 1)) })
    sqlParts.push(rowsToInsertSql(t.name, rows, t.exclude ?? []))
  }

  onProgress('Packing files…')
  const now = new Date()
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`
  const totalRows = Object.values(counts).reduce((a, b) => a + b, 0)
  files.push({ name: 'restore-data.sql', data: encoder.encode(sqlParts.join('\n')) })
  files.push({
    name: 'manifest.json',
    data: encoder.encode(JSON.stringify({ app: 'Mosan High School Result Management System', created_at: now.toISOString(), tables: counts, total_rows: totalRows }, null, 1)),
  })
  MIGRATIONS.forEach((m) => files.push({ name: `schema/migrations/${m.name}`, data: encoder.encode(m.sql) }))
  files.push({ name: 'README-restore.txt', data: encoder.encode(RESTORE_README) })

  return { blob: createZipBlob(files, now), filename: `mosan-backup-${stamp}.zip`, counts, totalRows }
}
