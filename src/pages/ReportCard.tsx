import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useSchoolName } from '../lib/useSchoolName'
import { Card, CardHeader, Btn, BtnGhost, Select, Empty } from '../components/ui'
import BengaliReportCard, { type BengaliSubjectRow, type BengaliSettings } from '../components/BengaliReportCard'
import SearchableSelect from '../components/SearchableSelect'
import { classOptions, filterResults, sectionOptions, studentOptions } from '../lib/reportCardFilters'
import { cardPdfFileName, cardZipFileName, elementToPdfBytes } from '../lib/cardPdf'
import { createZipBlob, type ZipFile } from '../lib/zip'

export default function ReportCard() {
  const schoolName = useSchoolName()
  const [exams, setExams] = useState<{ id: string; name: string; academic_year_id: string }[]>([])
  const [years, setYears] = useState<{ id: string; name: string }[]>([])
  const [results, setResults] = useState<{ id: string; enrollment_id: string; total_marks: number; gpa: number; grade: string; passed: boolean; merit_position: number | null; status: string; enrollments: { roll_number: number; students: { full_name: string; student_code: string }; classes: { name: string }; sections: { name: string }; groups: { name: string } } }[]>([])
  const [cardLoading, setCardLoading] = useState(false)
  const [cardError, setCardError] = useState<string | null>(null)
  const [bulkError, setBulkError] = useState<string | null>(null)
  const [examId, setExamId] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [format, setFormat] = useState<'english' | 'bengali'>('bengali')
  const [subjects, setSubjects] = useState<{ subject_id: string; obtained: number | null; grade: string | null; point: number | null; subjects: { name: string; name_bn?: string | null; code?: string | null; combined_code?: string | null; combined_name?: string | null; combined_name_bn?: string | null } }[]>([])
  const [marksBySubject, setMarksBySubject] = useState<Record<string, { cq: number | null; mcq: number | null; practical: number | null; written: number | null }>>({})
  // Papers of the chosen exam (for expanding a combined subject into its
  // paper rows on the Bengali card).
  const [examPapers, setExamPapers] = useState<{ id: string; name: string; name_bn?: string | null; code: string; combined_code?: string | null }[]>([])
  // Bengali card columns: নৈর্ব্যক্তিক / ব্যবহারিক only show when at least one
  // subject in this exam actually uses that component (maximum above 0).
  const [showMcq, setShowMcq] = useState(true)
  const [showPractical, setShowPractical] = useState(true)
  const [gradingScale, setGradingScale] = useState<{ grade: string; min_percent: number; max_percent: number; point: number }[]>([])
  const [settings, setSettings] = useState<BengaliSettings>({})
  // Print-all mode: every published card for the exam (or one class-section),
  // stacked one card per A4 page, so a whole class prints in one job instead
  // of selecting and printing each student separately.
  const [className, setClassName] = useState('')
  const [sectionName, setSectionName] = useState('')
  const [bulk, setBulk] = useState<{ resultId: string; rows: BengaliSubjectRow[] }[] | null>(null)
  const [bulkLoading, setBulkLoading] = useState(false)
  const [examSubjectIds, setExamSubjectIds] = useState<{ id: string; subject_id: string }[]>([])
  const [pdfProgress, setPdfProgress] = useState<{ done: number; total: number } | null>(null)
  const [pdfError, setPdfError] = useState<string | null>(null)
  const bulkRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    supabase.from('exams').select('id,name,academic_year_id').then(({ data }) => setExams((data ?? []) as never))
    supabase.from('academic_years').select('id,name').then(({ data }) => setYears((data ?? []) as never))
    supabase.from('school_settings').select('school_name_bn,address,phone,eiin,established_year').limit(1).single().then(({ data }) => { if (data) setSettings(data as BengaliSettings) })
  }, [])
  useEffect(() => {
    if (!examId) return
    // Only published/locked results may print. An unlocked result is
    // mid-correction: its stored total/GPA/merit are pre-correction
    // values, so its card must not be selectable or printable until it
    // is re-published. Paged so a whole-school exam cannot silently
    // truncate at 1000 rows.
    ;(async () => {
      const all: unknown[] = []
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('results')
          .select('id,enrollment_id,total_marks,gpa,grade,passed,merit_position,status,enrollments(roll_number,students(full_name,student_code),classes(name),sections(name),groups(name))')
          .eq('exam_id', examId).in('status', ['published', 'locked'])
          .order('id').range(from, from + 999)
        if (error) { setCardError(`Could not load published results: ${error.message}`); return }
        all.push(...(data ?? []))
        if (!data || data.length < 1000) break
      }
      setResults(all as never)
    })()
    // Exam papers + which component columns this exam uses — needed by both
    // the single card and print-all, so load them with the exam itself.
    supabase.from('exam_subjects').select('id,subject_id,components,subjects(id,name,name_bn,code,combined_code)').eq('exam_id', examId)
      .then(({ data }) => {
        setExamSubjectIds(((data ?? []) as { id: string; subject_id: string }[]).map((es) => ({ id: es.id, subject_id: es.subject_id })))
        setExamPapers(((data ?? []) as unknown as { subjects?: { id: string; name: string; name_bn?: string | null; code: string; combined_code?: string | null } }[]).map((es) => es.subjects).filter((s): s is { id: string; name: string; name_bn?: string | null; code: string; combined_code?: string | null } => !!s))
        setShowMcq((data ?? []).some((es: { components?: Record<string, number> }) => (es.components?.mcq ?? 0) > 0))
        setShowPractical((data ?? []).some((es: { components?: Record<string, number> }) => (es.components?.practical ?? 0) > 0))
      })
    const yearId = exams.find((x) => x.id === examId)?.academic_year_id
    if (yearId) {
      supabase.from('grading_scales').select('grade,min_percent,max_percent,point').eq('academic_year_id', yearId).order('min_percent', { ascending: false })
        .then(({ data }) => setGradingScale((data ?? []) as never))
    }
  }, [examId, exams])
  // Subject rows + component marks for the selected card, loaded
  // together. The previous student's rows are cleared the moment the
  // selection changes and Print stays disabled until both fetches for
  // THIS selection resolve, so a card can never print one student's
  // header over another's subjects. A cleanup flag drops stale
  // responses when switching quickly, and fetch errors are shown
  // instead of silently leaving old rows on screen.
  useEffect(() => {
    if (!selected) { setSubjects([]); setMarksBySubject({}); setCardLoading(false); return }
    const chosenResult = results.find((r) => r.id === selected)
    if (!chosenResult || !examSubjectIds.length) return
    let cancelled = false
    setSubjects([]); setMarksBySubject({}); setCardError(null); setCardLoading(true)
    ;(async () => {
      const byId: Record<string, string> = {}
      const ids: string[] = []
      examSubjectIds.forEach((es) => { byId[es.id] = es.subject_id; ids.push(es.id) })
      const [subjRes, marksRes] = await Promise.all([
        supabase.from('result_subjects').select('subject_id,obtained,grade,point,subjects(name,name_bn,code,combined_code,combined_name,combined_name_bn)').eq('result_id', selected),
        supabase.from('marks').select('exam_subject_id,cq,mcq,practical,written')
          .eq('enrollment_id', chosenResult.enrollment_id).in('exam_subject_id', ids),
      ])
      if (cancelled) return
      if (subjRes.error || marksRes.error) {
        setCardError(`Could not load this card's marks: ${(subjRes.error ?? marksRes.error)!.message}. Do not print — reload and try again.`)
        setCardLoading(false)
        return
      }
      setSubjects((subjRes.data ?? []) as never)
      const map: Record<string, { cq: number | null; mcq: number | null; practical: number | null; written: number | null }> = {}
      ;(marksRes.data ?? []).forEach((m: { exam_subject_id: string; cq: number | null; mcq: number | null; practical: number | null; written: number | null }) => {
        const sid = byId[m.exam_subject_id]
        if (sid) map[sid] = { cq: m.cq, mcq: m.mcq, practical: m.practical, written: m.written }
      })
      setMarksBySubject(map)
      setCardLoading(false)
    })()
    return () => { cancelled = true }
  }, [selected, results, examSubjectIds])

  const chosen = results.find((r) => r.id === selected)
  const exam = exams.find((x) => x.id === examId)
  const examName = exam?.name ?? ''
  const examYear = years.find((y) => y.id === exam?.academic_year_id)?.name

  type SubjectRow = typeof subjects[number]
  type MarksMap = typeof marksBySubject
  const buildRows = (subjectList: SubjectRow[], marksMap: MarksMap): BengaliSubjectRow[] => [...subjectList].sort((a, b) => (a.subjects.code ?? '').localeCompare(b.subjects.code ?? '')).map((s) => {
    const groupCode = s.subjects.combined_code
    if (groupCode) {
      // Combined subject: one row per paper, each with its own component
      // marks; the total/grade/point belong to the whole group.
      const papers = examPapers
        .filter((p) => p.combined_code === groupCode)
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((p) => {
          const m = marksMap[p.id]
          const written = m ? (m.cq ?? 0) + (m.written ?? 0) : null
          return {
            subject_id: p.id,
            name: p.name,
            name_bn: p.name_bn,
            written: m ? (written === 0 && m.cq === null && m.written === null ? null : written) : null,
            mcq: m ? m.mcq : null,
            practical: m ? m.practical : null,
          }
        })
      return {
        subject_id: s.subject_id,
        name: s.subjects.combined_name ?? s.subjects.name,
        name_bn: s.subjects.combined_name_bn ?? s.subjects.name_bn,
        written: null, mcq: null, practical: null,
        total: s.obtained,
        grade: s.grade,
        point: s.point,
        papers: papers.length ? papers : undefined,
      }
    }
    const m = marksMap[s.subject_id]
    const written = m ? (m.cq ?? 0) + (m.written ?? 0) : null
    return {
      subject_id: s.subject_id,
      name: s.subjects.name,
      name_bn: s.subjects.name_bn,
      written: m ? (written === 0 && m.cq === null && m.written === null ? null : written) : null,
      mcq: m ? m.mcq : null,
      practical: m ? m.practical : null,
      total: s.obtained,
      grade: s.grade,
      point: s.point,
    }
  })

  const bengaliRows = buildRows(subjects, marksBySubject)

  // English card rows: same paper-wise + combined structure as the Bengali
  // card (one row per paper, combined total/grade/point spanning the group).
  const flatten = (rows: BengaliSubjectRow[]) => {
  const englishFlat: { key: string; name: string; written: number | null; mcq: number | null; practical: number | null; total: number | null; grade: string | null; point: number | null; span: number; showTotal: boolean }[] = []
  rows.forEach((s) => {
    if (s.papers && s.papers.length) {
      s.papers.forEach((p, j) => englishFlat.push({ key: p.subject_id, name: p.name, written: p.written, mcq: p.mcq, practical: p.practical, total: s.total, grade: s.grade, point: s.point, span: s.papers!.length, showTotal: j === 0 }))
    } else {
      englishFlat.push({ key: s.subject_id, name: s.name, written: s.written, mcq: s.mcq, practical: s.practical, total: s.total, grade: s.grade, point: s.point, span: 1, showTotal: true })
    }
  })
  return englishFlat
  }

  const logo = `${import.meta.env.BASE_URL}images/school-logo.png`
  // Same font as the Bengali card, so both cards look identical.
  const cardFont = { fontFamily: "'Nirmala UI', 'Noto Sans Bengali', 'Bangla MN', 'Hind Siliguri', sans-serif" }
  const gradeCell = 'border border-gray-800 px-2 py-[3px] text-center'

  // ---- Filters + print all ----------------------------------------------
  // Class and Section are separate filters (section-wise narrowing),
  // each option showing its published count. The student dropdown is
  // searchable (name / ID / roll) and grouped by class-section.
  const classes = classOptions(results)
  const sections = sectionOptions(results, className)
  const visibleResults = filterResults(results, className, sectionName)
  const options = studentOptions(visibleResults)
  const selectedIndex = visibleResults.findIndex((r) => r.id === selected)
  const stepStudent = (dir: 1 | -1) => {
    const next = visibleResults[selectedIndex + dir]
    if (next) { setSelected(next.id); setBulk(null) }
  }
  const applyFilter = (cls: string, sec: string) => {
    setClassName(cls); setSectionName(sec); setBulk(null)
    // A selected student outside the new filter must not stay selected.
    if (selected && !filterResults(results, cls, sec).some((r) => r.id === selected)) setSelected(null)
  }

  const loadAllCards = async () => {
    if (!visibleResults.length || !examSubjectIds.length) return []
    setBulkLoading(true); setBulkError(null)
    try {
      const resultIds = visibleResults.map((r) => r.id)
      const enrollmentIds = visibleResults.map((r) => r.enrollment_id)
      // Page through both tables: a full school is ~200 students x 8-10
      // subjects, past Supabase's 1000-row default cap, and a silently
      // truncated fetch would print blank subject rows on later cards.
      // Each page query is ordered (range paging without an order can
      // repeat or skip rows), and a failed page aborts the load with a
      // visible error instead of printing incomplete cards.
      const pageAll = async <T,>(make: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> => {
        const out: T[] = []
        for (let from = 0; ; from += 1000) {
          const { data, error } = await make(from, from + 999)
          if (error) throw new Error(error.message)
          out.push(...(data ?? []))
          if (!data || data.length < 1000) return out
        }
      }
      const [allSubjects, allMarks] = await Promise.all([
        pageAll((from, to) => supabase.from('result_subjects').select('result_id,subject_id,obtained,grade,point,subjects(name,name_bn,code,combined_code,combined_name,combined_name_bn)').in('result_id', resultIds).order('result_id').order('subject_id').range(from, to) as never),
        pageAll((from, to) => supabase.from('marks').select('enrollment_id,exam_subject_id,cq,mcq,practical,written').in('enrollment_id', enrollmentIds).in('exam_subject_id', examSubjectIds.map((es) => es.id)).order('enrollment_id').order('exam_subject_id').range(from, to) as never),
      ])
      const subjectIdOf: Record<string, string> = {}
      examSubjectIds.forEach((es) => { subjectIdOf[es.id] = es.subject_id })
      // Print-all order: by section, then merit position (1st first);
      // students without a merit rank last, roll breaks ties.
      const ordered = [...visibleResults].sort((a, b) => {
        const sa = a.enrollments.sections?.name ?? ''
        const sb = b.enrollments.sections?.name ?? ''
        if (sa !== sb) return sa.localeCompare(sb)
        const ma = a.merit_position ?? Number.MAX_SAFE_INTEGER
        const mb = b.merit_position ?? Number.MAX_SAFE_INTEGER
        if (ma !== mb) return ma - mb
        return (a.enrollments.roll_number ?? 0) - (b.enrollments.roll_number ?? 0)
      })
      setBulk(ordered.map((r) => {
        const marksMap: MarksMap = {}
        ;(allMarks as { enrollment_id: string; exam_subject_id: string; cq: number | null; mcq: number | null; practical: number | null; written: number | null }[])
          .filter((m) => m.enrollment_id === r.enrollment_id)
          .forEach((m) => { const sid = subjectIdOf[m.exam_subject_id]; if (sid) marksMap[sid] = { cq: m.cq, mcq: m.mcq, practical: m.practical, written: m.written } })
        const own = (allSubjects as unknown as (SubjectRow & { result_id: string })[]).filter((x) => x.result_id === r.id)
        return { resultId: r.id, rows: buildRows(own, marksMap) }
      }))
      setSelected(null)
      return ordered
    } catch (err) {
      setBulkError(`Could not load all cards: ${err instanceof Error ? err.message : 'unknown error'}. No cards were loaded — try again.`)
      return []
    } finally {
      setBulkLoading(false)
    }
  }


  // Download every card in the current class/section filter as its own
  // PDF inside one zip, named by student, exam and year. Cards render
  // through the same bulk view Print all uses, so the PDFs match the
  // printed cards exactly.
  const downloadZip = async () => {
    if (!visibleResults.length || pdfProgress) return
    setPdfError(null)
    try {
      // The bulk view renders in print order (section → merit position),
      // so each captured card's filename must come from that same order,
      // resolved by result id. visibleResults is roll-ordered; pairing
      // the two lists by index would name every PDF after a different
      // student than the card inside it.
      const ordered = bulk
        ? bulk.map((b) => results.find((r) => r.id === b.resultId)).filter((r): r is typeof results[number] => !!r)
        : await loadAllCards()
      if (!ordered.length) throw new Error('Cards could not be loaded — try again in a moment.')
      // Wait for the bulk cards to paint and fonts to settle before capture.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      await document.fonts?.ready
      const els = bulkRef.current?.querySelectorAll<HTMLElement>('.print-area')
      if (!els || els.length !== ordered.length) throw new Error('Cards are still loading — try again in a moment.')
      const files: ZipFile[] = []
      const failed: string[] = []
      setPdfProgress({ done: 0, total: els.length })
      for (let i = 0; i < els.length; i++) {
        const r = ordered[i]
        try {
          const bytes = await elementToPdfBytes(els[i])
          files.push({ name: cardPdfFileName({ studentName: r.enrollments.students.full_name, roll: r.enrollments.roll_number, sectionName: r.enrollments.sections.name, examName, examYear, meritPosition: r.merit_position }), data: bytes })
        } catch {
          failed.push(r.enrollments.students.full_name)
        }
        setPdfProgress({ done: i + 1, total: els.length })
      }
      if (!files.length) throw new Error('No PDFs could be generated.')
      const blob = createZipBlob(files)
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = cardZipFileName(examName, examYear, className, sectionName)
      a.click()
      URL.revokeObjectURL(a.href)
      if (failed.length) setPdfError(`ZIP downloaded with ${files.length} PDFs; ${failed.length} failed (${failed.join(', ')}) — print those from their cards.`)
    } catch (err) {
      setPdfError(`Could not build the ZIP: ${err instanceof Error ? err.message : 'unknown error'}.`)
    } finally {
      setPdfProgress(null)
    }
  }

  const englishCard = (r: typeof results[number], rows: BengaliSubjectRow[]) => {
    const englishFlat = flatten(rows)
    return (
<div className="print-area mx-auto max-w-[210mm] bg-white text-black shadow rounded-lg px-8 py-4 print:px-6 print:py-2" style={cardFont}>
  {/* Header: logo + school name — same layout as the Bengali card. */}
  <div className="flex items-start gap-4">
    <img src={logo} alt="School logo" className="h-14 w-14 shrink-0 object-contain" />
    <div className="min-w-0 flex-1 text-center">
      <h1 className="text-[22px] font-bold text-navy-700">{schoolName}</h1>
      {settings.school_name_bn && <p className="mt-1 text-sm text-gray-500">{settings.school_name_bn}</p>}
      <p className="mt-1 text-base">{settings.address || 'Mirpur, Kushtia.'}</p>
    </div>
    <div className="w-14" />
  </div>

  {/* Established / mobile / EIIN + grading scale — same as the Bengali card. */}
  <div className="mt-2 flex flex-wrap items-start justify-between gap-4 text-sm">
    <div className="pt-1">
      <p>Established: {settings.established_year || '1972'}</p>
      <p>Mobile: {settings.phone || ''}</p>
    </div>
    <p className="pt-1 text-base">EIIN: {settings.eiin || ''}</p>
    <table className="border-collapse text-[13px] leading-[1.2]">
      <thead>
        <tr><th className={gradeCell}>Grade</th><th className={gradeCell}>Range</th><th className={gradeCell}>Point</th></tr>
      </thead>
      <tbody>
        {gradingScale.length ? gradingScale.map((g) => (
          <tr key={g.grade}>
            <td className={gradeCell}>{g.grade}</td>
            <td className={gradeCell}>{g.min_percent}-{g.max_percent}</td>
            <td className={gradeCell}>{g.point}</td>
          </tr>
        )) : (
          <>
            <tr><td className={gradeCell}>A+</td><td className={gradeCell}>80-100</td><td className={gradeCell}>5</td></tr>
            <tr><td className={gradeCell}>A</td><td className={gradeCell}>70-79</td><td className={gradeCell}>4</td></tr>
            <tr><td className={gradeCell}>A-</td><td className={gradeCell}>60-69</td><td className={gradeCell}>3.5</td></tr>
            <tr><td className={gradeCell}>B</td><td className={gradeCell}>50-59</td><td className={gradeCell}>3</td></tr>
            <tr><td className={gradeCell}>C</td><td className={gradeCell}>40-49</td><td className={gradeCell}>2</td></tr>
            <tr><td className={gradeCell}>D</td><td className={gradeCell}>33-39</td><td className={gradeCell}>1</td></tr>
            <tr><td className={gradeCell}>F</td><td className={gradeCell}>0-32</td><td className={gradeCell}>0</td></tr>
          </>
        )}
      </tbody>
    </table>
  </div>

  {/* Exam title */}
  <h2 className="mt-2 text-center text-lg font-bold">Academic Transcript — {examName}{examYear ? ` ${examYear}` : ''}</h2>

  {/* Student line */}
  <div className="mt-2 flex flex-wrap justify-between gap-2 text-sm font-medium">
    <span>Student: {r.enrollments.students.full_name}</span>
    <span>Class: {r.enrollments.classes.name}</span>
    <span>Section: {r.enrollments.sections.name}</span>
    <span>Roll: {String(r.enrollments.roll_number).padStart(2, '0')}</span>
  </div>

  {/* Marks table */}
  <div className="overflow-x-auto print:overflow-visible">
  <table className="mt-2 w-full table-fixed border-collapse text-sm leading-[1.2]">
    <colgroup>
      <col style={{ width: '8%' }} />
      <col style={{ width: '21%' }} />
      <col style={{ width: '9%' }} />
      {showMcq && <col style={{ width: '12.5%' }} />}
      {showPractical && <col style={{ width: '12.5%' }} />}
      <col style={{ width: '8%' }} />
      <col style={{ width: '8%' }} />
      <col style={{ width: '9%' }} />
      <col style={{ width: '12%' }} />
    </colgroup>
    <thead><tr>
      <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-left">No.</th>
      <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-left">Subject</th>
      <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-center">Written</th>
      {showMcq && <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-center">MCQ</th>}
      {showPractical && <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-center">Practical</th>}
      <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-center">Total</th>
      <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-center">Grade</th>
      <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-center">Point</th>
      <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-center">GPA</th>
    </tr></thead>
    <tbody>{englishFlat.length ? englishFlat.map((s, i) => (
      <tr key={s.key}>
        <td className="border border-gray-800 px-2 py-[3px]">{i + 1}</td>
        <td className="border border-gray-800 px-2 py-[3px]">{s.name}</td>
        <td className="border border-gray-800 px-2 py-[3px] text-center">{s.written !== null ? s.written : ''}</td>
        {showMcq && <td className="border border-gray-800 px-2 py-[3px] text-center">{s.mcq !== null ? s.mcq : ''}</td>}
        {showPractical && <td className="border border-gray-800 px-2 py-[3px] text-center">{s.practical !== null ? s.practical : ''}</td>}
        {s.showTotal && (
          <>
            <td className="border border-gray-800 px-2 py-[3px] text-center font-medium" rowSpan={s.span}>{s.total ?? '—'}</td>
            <td className="border border-gray-800 px-2 py-[3px] text-center" rowSpan={s.span}>{s.grade ?? '—'}</td>
            <td className="border border-gray-800 px-2 py-[3px] text-center" rowSpan={s.span}>{s.point !== null ? s.point : '—'}</td>
          </>
        )}
        {i === 0 && (
          <td className="border border-gray-800 px-2 py-[3px] text-center align-middle text-base font-bold" rowSpan={englishFlat.length}>
            {r.gpa.toFixed(2)}
          </td>
        )}
      </tr>
    )) : <tr><td colSpan={7 + (showMcq ? 1 : 0) + (showPractical ? 1 : 0)} className="py-4 text-center text-gray-500">Subject-wise marks are recorded in result_subjects when results are published.</td></tr>}
    <tr className="font-bold">
      <td className="border border-gray-800 px-2 py-[3px] text-right" colSpan={3 + (showMcq ? 1 : 0) + (showPractical ? 1 : 0)}>Total</td>
      <td className="border border-gray-800 px-2 py-[3px] text-center">{r.total_marks}</td>
      <td className="border border-gray-800 px-2 py-[3px]" />
      <td className="border border-gray-800 px-2 py-[3px]" />
      <td className="border border-gray-800 px-2 py-[3px]" />
    </tr>
    </tbody>
  </table>
  </div>

  {/* Totals + merit + publish date */}
  <div className="mt-3 flex justify-between text-sm">
    <span>Total Marks: {r.total_marks}</span>
    <span>Merit Position: {r.merit_position ?? '—'}</span>
  </div>
  <p className="mt-10 text-sm">Date of Publication:</p>

  {/* Signatures */}
  <div className="mt-14 flex justify-between gap-4 text-sm">
    <div className="text-center">
      <p className="border-t border-black px-8 pt-1">Class Teacher</p>
    </div>
    <div className="text-center">
      <p className="border-t border-black px-8 pt-1">Head Teacher</p>
    </div>
  </div>
  {/* Hidden for now (user, 2026-12-21): <p className="mt-2 text-center text-sm text-gray-500">Grade: {r.grade} · Student ID: {r.enrollments.students.student_code}</p> */}
</div>
    )
  }

  const bengaliCard = (r: typeof results[number], rows: BengaliSubjectRow[]) => (
    <BengaliReportCard
      student={{ full_name: r.enrollments.students.full_name, student_code: r.enrollments.students.student_code, className: r.enrollments.classes.name, sectionName: r.enrollments.sections.name, roll: r.enrollments.roll_number }}
      examName={examName}
      examYear={examYear}
      subjects={rows}
      totalMarks={r.total_marks}
      gpa={r.gpa}
      grade={r.grade}
      meritPosition={r.merit_position}
      gradingScale={gradingScale}
      settings={settings}
      showMcq={showMcq}
      showPractical={showPractical}
    />
  )


  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700 no-print">Individual Report Cards</h1>
      <Card className="no-print">
        <CardHeader title="Select Student" sub="A4-printable report card with school header, subject marks, GPA, merit position and signature areas." />
        <div className="flex flex-wrap items-start gap-3 p-5">
          <Select value={examId} onChange={(e) => { setExamId(e.target.value); setSelected(null); setBulk(null); setClassName(''); setSectionName('') }}><option value="">Exam…</option>{exams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
          {results.length > 0 && (
            <Select value={className} onChange={(e) => applyFilter(e.target.value, '')} aria-label="Class">
              <option value="">All classes ({results.length})</option>
              {classes.map((c) => <option key={c.name} value={c.name}>{c.name} ({c.count})</option>)}
            </Select>
          )}
          {sections.length > 1 && (
            <Select value={sectionName} onChange={(e) => applyFilter(className, e.target.value)} aria-label="Section">
              <option value="">All sections</option>
              {sections.map((s) => <option key={s.name} value={s.name}>Section {s.name} ({s.count})</option>)}
            </Select>
          )}
          <div className="min-w-72 flex-1 sm:max-w-sm">
            <SearchableSelect
              value={selected}
              onChange={(v) => { setSelected(v); setBulk(null) }}
              options={options}
              placeholder={examId ? 'Search student by name, ID or roll…' : 'Select an exam first'}
              disabled={!examId || visibleResults.length === 0}
            />
          </div>
          {chosen && !bulk && (
            <span className="inline-flex items-center gap-2">
              <BtnGhost onClick={() => stepStudent(-1)} disabled={selectedIndex <= 0}>← Prev</BtnGhost>
              <span className="text-sm text-gray-500">{selectedIndex + 1} of {visibleResults.length}</span>
              <BtnGhost onClick={() => stepStudent(1)} disabled={selectedIndex < 0 || selectedIndex >= visibleResults.length - 1}>Next →</BtnGhost>
            </span>
          )}
          <Select value={format} onChange={(e) => setFormat(e.target.value as 'english' | 'bengali')}>
            <option value="bengali">বাংলা (official sheet)</option>
            <option value="english">English (transcript)</option>
          </Select>
          {chosen && !bulk && <Btn onClick={() => window.print()} disabled={cardLoading || !!cardError}>{cardLoading ? 'Loading card…' : 'Print / Save as PDF'}</Btn>}
          {examId && visibleResults.length > 1 && !bulk && (
            <Btn onClick={loadAllCards} disabled={bulkLoading}>{bulkLoading ? 'Loading cards…' : `Load all ${visibleResults.length} cards`}</Btn>
          )}
          {bulk && <Btn onClick={() => window.print()}>Print all {bulk.length} cards</Btn>}
          {examId && visibleResults.length > 0 && (
            <Btn onClick={downloadZip} disabled={bulkLoading || !!pdfProgress}>{pdfProgress ? `Making PDFs… ${pdfProgress.done}/${pdfProgress.total}` : `Download ${visibleResults.length} PDFs (ZIP)`}</Btn>
          )}
          {bulk && <Btn onClick={() => setBulk(null)}>Back to single card</Btn>}
        </div>
        {examId && results.length > 0 && (
          <p className="px-5 pb-4 text-sm text-gray-500">
            {visibleResults.length} published {visibleResults.length === 1 ? 'result' : 'results'}
            {className ? ` · ${className}` : ' · all classes'}
            {sectionName ? ` · Section ${sectionName}` : ''}
            {' '}— type in the student box to search by name, student ID or roll.
          </p>
        )}
        {cardError && <p className="px-5 pb-4 text-sm text-red-600">{cardError}</p>}
        {bulkError && <p className="px-5 pb-4 text-sm text-red-600">{bulkError}</p>}
        {pdfError && <p className="px-5 pb-4 text-sm text-red-600">{pdfError}</p>}
        {pdfProgress && <p className="px-5 pb-4 text-sm text-gray-500">Generating one PDF per student — keep this tab open until the ZIP downloads.</p>}
        {examId && results.length === 0 && <p className="px-5 pb-4 text-sm text-gray-500">No published results for this exam yet. Cards appear here after publishing; a result unlocked for correction disappears until it is re-published.</p>}
      </Card>
      {bulk ? (
        <div ref={bulkRef} className="space-y-8 print:space-y-0">
          {bulk.map((b, i) => { const r = results.find((x) => x.id === b.resultId); if (!r) return null; return (
            <div key={b.resultId} style={i < bulk.length - 1 ? { breakAfter: 'page', pageBreakAfter: 'always' } : undefined}>
              {format === 'bengali' ? bengaliCard(r, b.rows) : englishCard(r, b.rows)}
            </div>) })}
        </div>
      ) : !chosen ? <Card><Empty text="Select an exam and a student to preview the report card, or load all cards to print a whole class at once." /></Card> : cardLoading ? <Card><Empty text="Loading this student's card…" /></Card> : cardError ? <Card><Empty text="This card could not be loaded. Reload the page and select the student again — do not print until the marks show." /></Card> : format === 'bengali' ? bengaliCard(chosen, bengaliRows) : englishCard(chosen, bengaliRows)}
    </div>
  )
}
