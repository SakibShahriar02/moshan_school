import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useSchoolName } from '../lib/useSchoolName'
import { Card, CardHeader, Btn, BtnGhost, Select, Input, Empty, Loading } from '../components/ui'
import { exportTabulation, exportMeritList, exportStudentDB, exportSubjectMarks, readXlsxFile, parseStudentRows, parseWideMarksRows, parseRollRows, type ImportError, type TabulationRow, type MarksSubjectConfig } from '../lib/excel'
import { insertRow, updateRow, fetchTable } from '../lib/api'
import { restrictionsBySubject, subjectAppliesToSection } from '../lib/subjectSections'
import { loadTabulationRows } from '../lib/tabulation'

export default function ExcelPage() {
  const schoolName = useSchoolName()
  const [exams, setExams] = useState<{ id: string; name: string; academic_year_id?: string }[]>([])
  const [classes, setClasses] = useState<{ id: string; name: string; level: number }[]>([])
  const [years, setYears] = useState<{ id: string; name: string; is_current?: boolean }[]>([])
  const [sections, setSections] = useState<{ id: string; class_id: string; name: string }[]>([])
  const [examId, setExamId] = useState('')
  const [classId, setClassId] = useState('')
  const [importYearId, setImportYearId] = useState('')
  const [importClassId, setImportClassId] = useState('')
  const [importSectionId, setImportSectionId] = useState('')
  const [importExamId, setImportExamId] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<Record<string, unknown>[]>([])
  const [importErrors, setImportErrors] = useState<ImportError[]>([])
  const [importKind, setImportKind] = useState<'students' | 'marks' | 'rolls'>('students')

  useEffect(() => {
    supabase.from('exams').select('id,name,academic_year_id').then(({ data }) => setExams((data ?? []) as never))
    supabase.from('classes').select('id,name,level').order('level').then(({ data }) => setClasses((data ?? []) as never))
    supabase.from('sections').select('id,class_id,name').then(({ data }) => setSections((data ?? []) as never))
    supabase.from('academic_years').select('id,name,is_current').then(({ data }) => {
      const y = (data ?? []) as { id: string; name: string; is_current?: boolean }[]
      setYears(y)
      if (y.length) setImportYearId((y.find((v) => v.is_current) ?? y[0]).id)
    })
  }, [])

  async function loadTabulation(): Promise<TabulationRow[]> {
    // Subject-wise marks joined from result_subjects (shared with the
    // Tabulation page, so every export shows the same sheet).
    return loadTabulationRows(examId, classId)
  }

  async function runExport(kind: string) {
    setBusy(true); setError(null); setMessage(null)
    try {
      const examName = exams.find((x) => x.id === examId)?.name ?? ''
      const className = classes.find((c) => c.id === classId)?.name ?? ''
      if (kind === 'students') {
        // Paged (an unpaged select silently stops at 1000 students) and
        // joined with the current year's enrolment, so the database
        // export actually says which class/section/roll each student is in.
        type StudentRow = { id: string; student_code: string; full_name: string; gender: string | null; guardian_name: string | null; guardian_phone: string | null }
        const students: StudentRow[] = []
        for (let from = 0; ; from += 1000) {
          const { data, error: err } = await supabase.from('students').select('id,student_code,full_name,gender,guardian_name,guardian_phone').order('student_code').range(from, from + 999)
          if (err) throw err
          students.push(...((data ?? []) as StudentRow[]))
          if (!data || data.length < 1000) break
        }
        const currentYear = years.find((y) => y.is_current)
        const enrolByStudent = new Map<string, { class: string; section: string; group: string; roll: number }>()
        if (currentYear) {
          type EnrRow = { student_id: string; roll_number: number; classes: { name: string }; sections: { name: string }; groups: { name: string } }
          for (let from = 0; ; from += 1000) {
            const { data, error: err } = await supabase.from('enrollments').select('student_id,roll_number,classes(name),sections(name),groups(name)').eq('academic_year_id', currentYear.id).order('student_id').range(from, from + 999)
            if (err) throw err
            ;((data ?? []) as unknown as EnrRow[]).forEach((e) => enrolByStudent.set(e.student_id, { class: e.classes.name, section: e.sections.name, group: e.groups.name, roll: e.roll_number }))
            if (!data || data.length < 1000) break
          }
        }
        await exportStudentDB(students.map((s) => {
          const enr = enrolByStudent.get(s.id)
          return { student_code: s.student_code, full_name: s.full_name, gender: s.gender ?? '', class: enr?.class ?? '', section: enr?.section ?? '', group: enr?.group ?? '', roll: enr?.roll ?? '', guardian_name: s.guardian_name ?? '', guardian_phone: s.guardian_phone ?? '' }
        }), 'student-database.xlsx')
      } else {
        if (!examId || !classId) { setError('Select exam and class for result exports.'); setBusy(false); return }
        const rows = await loadTabulation()
        const meta = `${examName} — ${className}`
        if (kind === 'tabulation') await exportTabulation(rows, schoolName, meta, 'tabulation.xlsx')
        if (kind === 'merit') await exportMeritList(rows, schoolName, meta, 'merit-list.xlsx')
        if (kind === 'passed') await exportTabulation(rows.filter((r) => r.status === 'Pass'), schoolName, `${meta} — Passed`, 'passed-students.xlsx')
        if (kind === 'failed') await exportTabulation(rows.filter((r) => r.status === 'Fail'), schoolName, `${meta} — Failed`, 'failed-students.xlsx')
        if (kind === 'full') await exportTabulation(rows, schoolName, `${meta} — Full Results`, 'full-class-results.xlsx')
      }
      setMessage('Export downloaded.')
    } catch (err) { setError(err instanceof Error ? err.message : 'Export failed') }
    finally { setBusy(false) }
  }

  async function onFile(file: File) {
    setError(null); setMessage(null)
    try {
      const data = await readXlsxFile(file)
      setPreview(data.slice(0, 10))
      if (importKind === 'students') {
        const { valid, errors } = parseStudentRows(data)
        // Pre-check against students already in the database: one
        // pre-existing code must surface here as a preview error, not
        // abort the commit half-way (after earlier rows already saved).
        if (valid.length) {
          const existing = new Set<string>()
          for (let from = 0; ; from += 1000) {
            const { data: exData, error: exErr } = await supabase.from('students').select('student_code').order('student_code').range(from, from + 999)
            if (exErr) throw exErr
            ;((exData ?? []) as { student_code: string }[]).forEach((s) => existing.add(s.student_code.toUpperCase()))
            if (!exData || exData.length < 1000) break
          }
          valid.forEach((v) => {
            if (existing.has(v.student_code)) errors.push({ row: 0, field: 'student_code', message: `"${v.student_code}" already exists in the student database — remove it from the file (use Update rolls to change rolls)` })
          })
        }
        setImportErrors(errors)
        setMessage(`${valid.length} valid student row(s), ${errors.length} error(s). Review below, then Commit.`)
        ;(window as unknown as { __pendingStudents?: unknown }).__pendingStudents = valid
      } else if (importKind === 'rolls') {
        if (!importYearId || !importClassId || !importSectionId) {
          setImportErrors([{ row: 0, field: 'selection', message: 'Choose academic year, class and section above, then upload the file again.' }])
          ;(window as unknown as { __pendingRolls?: unknown }).__pendingRolls = []
          return
        }
        const { valid, errors } = parseRollRows(data)
        const className = classes.find((c) => c.id === importClassId)?.name ?? ''
        const sectionName = sections.find((s) => s.id === importSectionId)?.name ?? ''
        const yearName = years.find((y) => y.id === importYearId)?.name ?? ''
        const { data: scopeData, error: scopeErr } = await supabase.from('enrollments')
          .select('id,roll_number,students!inner(student_code,full_name)')
          .eq('academic_year_id', importYearId).eq('class_id', importClassId).eq('section_id', importSectionId)
        if (scopeErr) throw scopeErr
        const scope = (scopeData ?? []) as unknown as { id: string; roll_number: number; students: { student_code: string; full_name: string } }[]
        const byCode = new Map(scope.map((e) => [e.students.student_code.toUpperCase(), e]))
        const holderByRoll = new Map(scope.map((e) => [e.roll_number, e.students.student_code.toUpperCase()]))
        const fileCodes = new Set(valid.map((v) => v.student_code))
        const updates: { enrolmentId: string; student_code: string; roll: number }[] = []
        for (const v of valid) {
          const enr = byCode.get(v.student_code)
          if (!enr) { errors.push({ row: v.row, field: 'student_code', message: `"${v.student_code}" is not enrolled in ${className} Section ${sectionName} for ${yearName}` }); continue }
          const holder = holderByRoll.get(v.roll)
          if (holder && holder !== v.student_code && !fileCodes.has(holder)) {
            const holderName = byCode.get(holder)?.students.full_name ?? holder
            errors.push({ row: v.row, field: 'roll', message: `Roll ${v.roll} is currently held by ${holderName} (${holder}), who is not in this file` })
            continue
          }
          updates.push({ enrolmentId: enr.id, student_code: v.student_code, roll: v.roll })
        }
        setImportErrors(errors)
        setMessage(`${updates.length} roll update(s) ready for ${className} Section ${sectionName} (${yearName}), ${errors.length} error(s). Review below, then Commit.`)
        ;(window as unknown as { __pendingRolls?: unknown }).__pendingRolls = updates
      } else {
        // Marks import: one wide file for a chosen exam, class and section.
        // Columns are student_code plus <SUBJECTCODE>_<component> per subject
        // (e.g. BAN1_cq, BAN1_mcq). Values are validated against the exam's
        // real configured maxima from Exam Subjects.
        if (!importExamId || !importClassId || !importSectionId) {
          setImportErrors([{ row: 0, field: 'selection', message: 'Choose exam, class and section above, then upload the file again.' }])
          ;(window as unknown as { __pendingMarks?: unknown }).__pendingMarks = []
          return
        }
        const exam = exams.find((x) => x.id === importExamId)
        const cls = classes.find((c) => c.id === importClassId)
        const className = cls?.name ?? ''
        const sectionName = sections.find((s) => s.id === importSectionId)?.name ?? ''
        const { data: esData, error: esErr } = await supabase.from('exam_subjects')
          .select('id,subject_id,components,subjects(code,name,class_level)').eq('exam_id', importExamId)
        if (esErr) throw esErr
        type EsRow = { id: string; subject_id: string; components: Record<string, number>; subjects: { code: string; name: string; class_level?: number } }
        const esRows = (esData ?? []) as unknown as EsRow[]
        // Class band: subjects are stored at the starting level of their band
        // (6 for Classes 6–8, 9 for 9–10); a class uses the greatest level
        // at or below its own — the same rule Marks Entry uses.
        const level = cls?.level ?? 0
        const bands = [...new Set(esRows.map((x) => x.subjects.class_level ?? 0))].filter((l) => l > 0 && l <= level)
        const band = bands.length ? Math.max(...bands) : 0
        // Section-scoped subjects (0020): only subjects that belong to
        // the chosen section are imported for it. If this read fails,
        // stop: an empty restriction map means "every subject applies
        // to every section", which would silently accept the other
        // section's subject (Home Economics for Section A) as approved.
        const { data: ssRows, error: ssErr } = await supabase.from('subject_sections').select('subject_id,section_id')
        if (ssErr) throw new Error(`Could not read subject sections, so section-scoped subjects cannot be checked: ${ssErr.message}`)
        const restrictions = restrictionsBySubject(ssRows ?? [])
        const configs: MarksSubjectConfig[] = esRows
          .filter((x) => (x.subjects.class_level ?? 0) === band && x.subjects.code && subjectAppliesToSection(restrictions, x.subject_id, importSectionId))
          .map((x) => ({ code: x.subjects.code, name: x.subjects.name, examSubjectId: x.id, components: x.components }))
          .sort((a, b) => a.name.localeCompare(b.name))
        if (!configs.length) {
          setImportErrors([{ row: 0, field: 'selection', message: `No subjects are configured for ${exam?.name ?? 'this exam'} and ${className}. Add them on the Exam Subjects page first.` }])
          ;(window as unknown as { __pendingMarks?: unknown }).__pendingMarks = []
          return
        }
        const { valid, errors } = parseWideMarksRows(data, configs)
        const { data: scopeData, error: scopeErr } = await supabase.from('enrollments')
          .select('id,roll_number,students!inner(student_code,full_name)')
          .eq('academic_year_id', exam?.academic_year_id ?? '').eq('class_id', importClassId).eq('section_id', importSectionId)
        if (scopeErr) throw scopeErr
        const scope = (scopeData ?? []) as unknown as { id: string; roll_number: number; students: { student_code: string; full_name: string } }[]
        const byCode = new Map(scope.map((e) => [e.students.student_code.toUpperCase(), e]))
        const payload: { enrollment_id: string; exam_subject_id: string; cq: number | null; mcq: number | null; practical: number | null; written: number | null; is_absent: boolean; status: string }[] = []
        let studentsReady = 0
        let blankCells = 0
        for (const v of valid) {
          const enr = byCode.get(v.student_code)
          if (!enr) { errors.push({ row: v.row, field: 'student_code', message: `"${v.student_code}" is not enrolled in ${className} Section ${sectionName} for this exam's year` }); continue }
          studentsReady++
          blankCells += v.blankSubjects.length
          v.cells.forEach((c) => payload.push({
            enrollment_id: enr.id, exam_subject_id: c.examSubjectId,
            cq: c.cq, mcq: c.mcq, practical: c.practical, written: c.written,
            is_absent: c.is_absent, status: 'approved',
          }))
        }
        setImportErrors(errors)
        setMessage(`${payload.length} mark(s) ready for ${studentsReady} student(s) in ${className} Section ${sectionName} (${exam?.name ?? ''}), ${errors.length} error(s). Committing replaces any existing marks for these students and subjects, saved as approved — the same as Submit on Marks Entry.${blankCells ? ` ${blankCells} subject cell(s) are blank and will stay missing; publishing needs every subject filled or marked AB.` : ''} Review below, then Commit.`)
        ;(window as unknown as { __pendingMarks?: unknown }).__pendingMarks = payload
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not read file') }
  }

  async function commitImport() {
    const pending = (window as unknown as { __pendingStudents?: { student_code: string; name: string; gender?: string; class_name: string; section: string; group: string; roll: number }[] }).__pendingStudents
    if (!pending?.length) { setError('Nothing valid to commit.'); return }
    setBusy(true)
    try {
      // Resolve class / section / group names from the file to real rows, so the
      // import can enrol each student as well as create their record.
      const [secs, grps] = await Promise.all([
        fetchTable<{ id: string; class_id: string; name: string }>('sections'),
        fetchTable<{ id: string; name: string }>('groups'),
      ])
      const findClass = (name: string) => {
        const n = (name ?? '').trim()
        return classes.find((c) => c.name.toLowerCase() === n.toLowerCase())
          ?? classes.find((c) => c.name.toLowerCase() === `class ${n}`.toLowerCase())
          ?? classes.find((c) => String(c.level) === n)
      }
      let enrolled = 0
      const issues: string[] = []
      for (const s of pending) {
        let created: { id: string }
        try {
          created = await insertRow('students', { student_code: s.student_code, full_name: s.name, gender: s.gender ?? null, date_of_birth: (s as { date_of_birth?: string }).date_of_birth ?? null }) as { id: string }
        } catch {
          // One bad row must not abort the rest of the file.
          issues.push(`${s.student_code}: could not be added — the code may already exist; skipped`)
          continue
        }
        if (!importYearId) continue
        const cls = findClass(s.class_name)
        if (!cls) { issues.push(`${s.student_code}: class "${s.class_name}" not found — student added, not enrolled`); continue }
        const sec = secs.find((x) => x.class_id === cls.id && x.name.toUpperCase() === s.section.toUpperCase())
        if (!sec) { issues.push(`${s.student_code}: section "${s.section}" not found for ${cls.name} — student added, not enrolled`); continue }
        const grp = grps.find((x) => x.name.toLowerCase() === (s.group || 'General').toLowerCase())
        if (!grp) { issues.push(`${s.student_code}: group "${s.group}" not found — student added, not enrolled`); continue }
        try {
          await insertRow('enrollments', { student_id: created.id, academic_year_id: importYearId, class_id: cls.id, section_id: sec.id, group_id: grp.id, roll_number: s.roll })
          enrolled++
        } catch { issues.push(`${s.student_code}: enrolment failed — roll ${s.roll} may already be taken in ${cls.name} ${sec.name}`) }
      }
      const yearName = years.find((y) => y.id === importYearId)?.name ?? ''
      setMessage(`Committed ${pending.length} student(s)${importYearId ? `, ${enrolled} enrolled for ${yearName}` : ' (no academic year chosen, so none enrolled)'}.${issues.length ? ` Issues: ${issues.slice(0, 5).join('; ')}${issues.length > 5 ? ` (+${issues.length - 5} more)` : ''}` : ''}`)
      setPreview([]); setImportErrors([])
      ;(window as unknown as { __pendingStudents?: unknown }).__pendingStudents = []
    } catch (err) { setError(err instanceof Error ? err.message : 'Commit failed — a student code may already exist.') }
    finally { setBusy(false) }
  }

  async function commitRolls() {
    const pending = (window as unknown as { __pendingRolls?: { enrolmentId: string; student_code: string; roll: number }[] }).__pendingRolls
    if (!pending?.length) { setError('Nothing valid to commit.'); return }
    setBusy(true); setError(null)
    try {
      // Two phases so swapping rolls between students cannot clash with the
      // unique (year, class, section, roll) rule: first move everyone to a
      // temporary roll, then set the final rolls.
      for (let i = 0; i < pending.length; i++) await updateRow('enrollments', pending[i].enrolmentId, { roll_number: 100000 + i })
      for (const p of pending) await updateRow('enrollments', p.enrolmentId, { roll_number: p.roll })
      const className = classes.find((c) => c.id === importClassId)?.name ?? ''
      const sectionName = sections.find((s) => s.id === importSectionId)?.name ?? ''
      setMessage(`Updated ${pending.length} roll(s) in ${className} Section ${sectionName}.`)
      setPreview([]); setImportErrors([])
      ;(window as unknown as { __pendingRolls?: unknown }).__pendingRolls = []
    } catch {
      setError('Roll update stopped part-way — some rolls may show temporary numbers (100000 and above). Upload the same file again and commit to finish.')
    } finally { setBusy(false) }
  }

  async function commitMarks() {
    const pending = (window as unknown as { __pendingMarks?: { enrollment_id: string; exam_subject_id: string; cq: number | null; mcq: number | null; practical: number | null; written: number | null; is_absent: boolean; status: string }[] }).__pendingMarks
    if (!pending?.length) { setError('Nothing valid to commit.'); return }
    setBusy(true); setError(null)
    try {
      // Upsert in chunks, the same write Marks Entry's Submit performs
      // (status 'approved'). Re-uploading the same file safely re-applies.
      for (let i = 0; i < pending.length; i += 500) {
        const { error: upErr } = await supabase.from('marks').upsert(pending.slice(i, i + 500), { onConflict: 'enrollment_id,exam_subject_id' })
        if (upErr) throw upErr
      }
      const examName = exams.find((x) => x.id === importExamId)?.name ?? ''
      const className = classes.find((c) => c.id === importClassId)?.name ?? ''
      const sectionName = sections.find((s) => s.id === importSectionId)?.name ?? ''
      setMessage(`Imported ${pending.length} mark(s) for ${className} Section ${sectionName} (${examName}), saved as approved. Check them on Marks Entry, then publish from Result Processing when every student is complete.`)
      setPreview([]); setImportErrors([])
      ;(window as unknown as { __pendingMarks?: unknown }).__pendingMarks = []
    } catch (err) {
      const msg = err instanceof Error ? err.message : (err as { message?: string } | null)?.message
      setError(`Marks import stopped part-way${msg ? `: ${msg}` : ''}. Marks already saved stay saved — upload the same file again and commit to finish the rest.`)
    } finally { setBusy(false) }
  }

  function resetImport() {
    setPreview([]); setImportErrors([]); setMessage(null); setError(null)
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">Excel Import &amp; Export</h1>
      <Card>
        <CardHeader title="Exports" sub="Real downloadable XLSX files (ExcelJS) with school name, exam details, marks, grades, totals, GPA, merit position and pass/fail." />
        <div className="flex flex-wrap gap-3 p-5">
          <Select value={examId} onChange={(e) => setExamId(e.target.value)}><option value="">Exam…</option>{exams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
          <Select value={classId} onChange={(e) => setClassId(e.target.value)}><option value="">Class…</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        </div>
        <div className="flex flex-wrap gap-2 px-5 pb-5">
          {[
            ['tabulation', 'Class-wise Tabulation'], ['merit', 'Merit List'], ['passed', 'Passed Students'],
            ['failed', 'Failed Students'], ['full', 'Full Class Results'], ['students', 'Student Database'],
          ].map(([k, label]) => <BtnGhost key={k} disabled={busy} onClick={() => runExport(k)}>{label}</BtnGhost>)}
        </div>
        <p className="px-5 pb-4 text-xs text-gray-500">Result exports cover the selected exam and class (both sections, with a Section column). Subject-wise marks are in the tabulation sheet; individual marksheets are the report cards on the Report Card page.</p>
        {message && <p className="px-5 pb-4 text-sm text-emerald-700">{message}</p>}
        {error && <p className="px-5 pb-4 text-sm text-red-600">{error}</p>}
      </Card>
      <Card>
        <CardHeader title="Import" sub="Upload an XLSX file. Rows are previewed and validated — with duplicate detection and error reporting — before anything is committed. Student imports also enrol each student (class, section, group, roll from the file) into the academic year chosen here. Choose Update rolls to change existing students' rolls from a file for a chosen year, class and section." />
        <div className="flex flex-wrap gap-3 p-5">
          <Select value={importKind} onChange={(e) => { setImportKind(e.target.value as 'students' | 'marks' | 'rolls'); resetImport() }}>
            <option value="students">Student records</option><option value="marks">Marks</option><option value="rolls">Update rolls</option>
          </Select>
          {importKind === 'students' && (
            <Select value={importYearId} onChange={(e) => setImportYearId(e.target.value)}>
              <option value="">Academic year (for enrolment)…</option>
              {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
            </Select>)}
          {importKind === 'rolls' && (<>
            <Select value={importYearId} onChange={(e) => { setImportYearId(e.target.value); resetImport() }}>
              <option value="">Academic year…</option>
              {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
            </Select>
            <Select value={importClassId} onChange={(e) => { setImportClassId(e.target.value); setImportSectionId(''); resetImport() }}>
              <option value="">Class…</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <Select value={importSectionId} onChange={(e) => { setImportSectionId(e.target.value); resetImport() }}>
              <option value="">Section…</option>
              {sections.filter((s) => !importClassId || s.class_id === importClassId).map((s) => <option key={s.id} value={s.id}>Section {s.name}</option>)}
            </Select>
          </>)}
          {importKind === 'marks' && (<>
            <Select value={importExamId} onChange={(e) => { setImportExamId(e.target.value); resetImport() }}>
              <option value="">Exam…</option>
              {exams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </Select>
            <Select value={importClassId} onChange={(e) => { setImportClassId(e.target.value); setImportSectionId(''); resetImport() }}>
              <option value="">Class…</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <Select value={importSectionId} onChange={(e) => { setImportSectionId(e.target.value); resetImport() }}>
              <option value="">Section…</option>
              {sections.filter((s) => !importClassId || s.class_id === importClassId).map((s) => <option key={s.id} value={s.id}>Section {s.name}</option>)}
            </Select>
          </>)}
          <Input type="file" accept=".xlsx,.xls" className="w-72" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f) }} />
          <Btn disabled={busy || !preview.length || importErrors.length > 0} onClick={importKind === 'rolls' ? commitRolls : importKind === 'marks' ? commitMarks : commitImport}>Commit Valid Rows</Btn>
        </div>
        {importErrors.length > 0 && (
          <div className="px-5 pb-4"><p className="text-sm font-medium text-red-700 mb-2">Validation errors ({importErrors.length}) — fix the file and re-upload:</p>
            <ul className="text-sm text-red-600 list-disc pl-5 max-h-40 overflow-y-auto">{importErrors.slice(0, 50).map((e, i) => <li key={i}>Row {e.row} · {e.field}: {e.message}</li>)}</ul></div>)}
        {preview.length > 0 && (
          <div className="overflow-x-auto px-5 pb-5"><p className="text-sm font-medium mb-2">Preview (first 10 rows):</p>
            <table className="w-full text-xs"><thead><tr className="bg-gray-50 text-left">{Object.keys(preview[0]).map((k) => <th key={k} className="px-2 py-2">{k}</th>)}</tr></thead>
            <tbody>{preview.map((r, i) => <tr key={i} className="border-t">{Object.values(r).map((v, j) => <td key={j} className="px-2 py-1">{String(v ?? '')}</td>)}</tr>)}</tbody></table></div>)}
        {preview.length === 0 && <div className="px-5 pb-5"><Empty text="No file loaded yet. Student template columns: student_code, name, class_name, section, group, roll. Marks template columns: student_code plus one column per subject component named like BAN1_cq, BAN1_mcq, ICT8_practical — write AB in a subject's cell to mark that subject absent; blank subjects stay missing; rows with a blank student_code are ignored. Roll-update template columns: student_code, roll — rows with a blank student_code are ignored." /></div>}
      </Card>
    </div>
  )
}
