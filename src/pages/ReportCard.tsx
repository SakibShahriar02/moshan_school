import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useSchoolName } from '../lib/useSchoolName'
import { Card, CardHeader, Btn, Select, Empty } from '../components/ui'
import BengaliReportCard, { type BengaliSubjectRow, type BengaliSettings } from '../components/BengaliReportCard'

export default function ReportCard() {
  const schoolName = useSchoolName()
  const [exams, setExams] = useState<{ id: string; name: string; academic_year_id: string }[]>([])
  const [years, setYears] = useState<{ id: string; name: string }[]>([])
  const [results, setResults] = useState<{ id: string; enrollment_id: string; total_marks: number; gpa: number; grade: string; passed: boolean; merit_position: number | null; enrollments: { roll_number: number; students: { full_name: string; student_code: string }; classes: { name: string }; sections: { name: string }; groups: { name: string } } }[]>([])
  const [examId, setExamId] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [format, setFormat] = useState<'english' | 'bengali'>('bengali')
  const [subjects, setSubjects] = useState<{ subject_id: string; obtained: number | null; grade: string | null; point: number | null; subjects: { name: string; name_bn?: string | null; combined_code?: string | null; combined_name?: string | null; combined_name_bn?: string | null } }[]>([])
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

  useEffect(() => {
    supabase.from('exams').select('id,name,academic_year_id').then(({ data }) => setExams((data ?? []) as never))
    supabase.from('academic_years').select('id,name').then(({ data }) => setYears((data ?? []) as never))
    supabase.from('school_settings').select('school_name_bn,address,phone,eiin,established_year').limit(1).single().then(({ data }) => { if (data) setSettings(data as BengaliSettings) })
  }, [])
  useEffect(() => {
    if (!examId) return
    supabase.from('results')
      .select('id,enrollment_id,total_marks,gpa,grade,passed,merit_position,enrollments(roll_number,students(full_name,student_code),classes(name),sections(name),groups(name))')
      .eq('exam_id', examId)
      .then(({ data }) => setResults((data ?? []) as never))
    const yearId = exams.find((x) => x.id === examId)?.academic_year_id
    if (yearId) {
      supabase.from('grading_scales').select('grade,min_percent,max_percent,point').eq('academic_year_id', yearId).order('min_percent', { ascending: false })
        .then(({ data }) => setGradingScale((data ?? []) as never))
    }
  }, [examId, exams])
  useEffect(() => {
    if (!selected) return
    supabase.from('result_subjects').select('subject_id,obtained,grade,point,subjects(name,name_bn,combined_code,combined_name,combined_name_bn)').eq('result_id', selected)
      .then(({ data }) => setSubjects((data ?? []) as never))
  }, [selected])

  // Component marks (CQ/MCQ/practical/written) for the report cards —
  // the Bengali card and the English card both show paper rows now.
  useEffect(() => {
    if (!selected || !examId) return
    const chosenResult = results.find((r) => r.id === selected)
    if (!chosenResult) return
    ;(async () => {
      const { data: examSubjects } = await supabase.from('exam_subjects').select('id,subject_id,components,subjects(id,name,name_bn,code,combined_code)').eq('exam_id', examId)
      const byId: Record<string, string> = {}
      const ids: string[] = []
      ;(examSubjects ?? []).forEach((es: { id: string; subject_id: string }) => { byId[es.id] = es.subject_id; ids.push(es.id) })
      setExamPapers(((examSubjects ?? []) as unknown as { subjects?: { id: string; name: string; name_bn?: string | null; code: string; combined_code?: string | null } }[]).map((es) => es.subjects).filter((s): s is { id: string; name: string; name_bn?: string | null; code: string; combined_code?: string | null } => !!s))
      setShowMcq((examSubjects ?? []).some((es: { components?: Record<string, number> }) => (es.components?.mcq ?? 0) > 0))
      setShowPractical((examSubjects ?? []).some((es: { components?: Record<string, number> }) => (es.components?.practical ?? 0) > 0))
      if (!ids.length) { setMarksBySubject({}); return }
      const { data: marks } = await supabase.from('marks').select('exam_subject_id,cq,mcq,practical,written')
        .eq('enrollment_id', chosenResult.enrollment_id).in('exam_subject_id', ids)
      const map: Record<string, { cq: number | null; mcq: number | null; practical: number | null; written: number | null }> = {}
      ;(marks ?? []).forEach((m: { exam_subject_id: string; cq: number | null; mcq: number | null; practical: number | null; written: number | null }) => {
        const sid = byId[m.exam_subject_id]
        if (sid) map[sid] = { cq: m.cq, mcq: m.mcq, practical: m.practical, written: m.written }
      })
      setMarksBySubject(map)
    })()
  }, [selected, examId, format, results])

  const chosen = results.find((r) => r.id === selected)
  const exam = exams.find((x) => x.id === examId)
  const examName = exam?.name ?? ''
  const examYear = years.find((y) => y.id === exam?.academic_year_id)?.name

  const bengaliRows: BengaliSubjectRow[] = subjects.map((s) => {
    const groupCode = s.subjects.combined_code
    if (groupCode) {
      // Combined subject: one row per paper, each with its own component
      // marks; the total/grade/point belong to the whole group.
      const papers = examPapers
        .filter((p) => p.combined_code === groupCode)
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((p) => {
          const m = marksBySubject[p.id]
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
    const m = marksBySubject[s.subject_id]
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

  // English card rows: same paper-wise + combined structure as the Bengali
  // card (one row per paper, combined total/grade/point spanning the group).
  const englishFlat: { key: string; name: string; written: number | null; mcq: number | null; practical: number | null; total: number | null; grade: string | null; point: number | null; span: number; showTotal: boolean }[] = []
  bengaliRows.forEach((s) => {
    if (s.papers && s.papers.length) {
      s.papers.forEach((p, j) => englishFlat.push({ key: p.subject_id, name: p.name, written: p.written, mcq: p.mcq, practical: p.practical, total: s.total, grade: s.grade, point: s.point, span: s.papers!.length, showTotal: j === 0 }))
    } else {
      englishFlat.push({ key: s.subject_id, name: s.name, written: s.written, mcq: s.mcq, practical: s.practical, total: s.total, grade: s.grade, point: s.point, span: 1, showTotal: true })
    }
  })

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700 no-print">Individual Report Cards</h1>
      <Card className="no-print">
        <CardHeader title="Select Student" sub="A4-printable report card with school header, subject marks, GPA, merit position and signature areas." />
        <div className="flex flex-wrap gap-3 p-5">
          <Select value={examId} onChange={(e) => { setExamId(e.target.value); setSelected(null) }}><option value="">Exam…</option>{exams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
          <Select value={selected ?? ''} onChange={(e) => setSelected(e.target.value || null)}><option value="">Student…</option>{results.map((r) => <option key={r.id} value={r.id}>{r.enrollments.students.full_name} — Roll {r.enrollments.roll_number}</option>)}</Select>
          <Select value={format} onChange={(e) => setFormat(e.target.value as 'english' | 'bengali')}>
            <option value="bengali">বাংলা (official sheet)</option>
            <option value="english">English (transcript)</option>
          </Select>
          {chosen && <Btn onClick={() => window.print()}>Print / Save as PDF</Btn>}
        </div>
      </Card>
      {!chosen ? <Card><Empty text="Select an exam and a student to preview the report card." /></Card> : format === 'bengali' ? (
        <BengaliReportCard
          student={{ full_name: chosen.enrollments.students.full_name, student_code: chosen.enrollments.students.student_code, className: chosen.enrollments.classes.name, sectionName: chosen.enrollments.sections.name, roll: chosen.enrollments.roll_number }}
          examName={examName}
          examYear={examYear}
          subjects={bengaliRows}
          totalMarks={chosen.total_marks}
          gpa={chosen.gpa}
          grade={chosen.grade}
          meritPosition={chosen.merit_position}
          gradingScale={gradingScale}
          settings={settings}
          showMcq={showMcq}
          showPractical={showPractical}
        />
      ) : (
        <div className="print-area mx-auto max-w-[210mm] bg-white shadow rounded-lg p-8 text-gray-800">
          <div className="text-center border-b-2 border-navy-700 pb-4">
            <h1 className="text-[22px] font-bold text-navy-700">{schoolName}</h1>
            {settings.school_name_bn && <p className="text-sm text-gray-500">{settings.school_name_bn}</p>}
            <p className="mt-1 text-sm font-semibold">Academic Transcript — {examName}</p>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
            <p><strong>Name:</strong> {chosen.enrollments.students.full_name}</p>
            <p><strong>Student ID:</strong> {chosen.enrollments.students.student_code}</p>
            <p><strong>Class:</strong> {chosen.enrollments.classes.name} — Section {chosen.enrollments.sections.name}</p>
            <p><strong>Group:</strong> {chosen.enrollments.groups.name}</p>
            <p><strong>Roll:</strong> {chosen.enrollments.roll_number}</p>
            <p><strong>Result:</strong> {chosen.passed ? 'Pass' : 'Fail'}</p>
          </div>
          <table className="mt-6 w-full border-collapse text-sm leading-[1.2]">
            <thead><tr className="bg-gray-50 text-left">
              <th className="border border-gray-800 border-b-2 px-3 py-2 whitespace-nowrap">Subject</th>
              <th className="border border-gray-800 border-b-2 px-3 py-2 whitespace-nowrap text-center">Written</th>
              {showMcq && <th className="border border-gray-800 border-b-2 px-3 py-2 whitespace-nowrap text-center">MCQ</th>}
              {showPractical && <th className="border border-gray-800 border-b-2 px-3 py-2 whitespace-nowrap text-center">Practical</th>}
              <th className="border border-gray-800 border-b-2 px-3 py-2 whitespace-nowrap text-center">Total</th>
              <th className="border border-gray-800 border-b-2 px-3 py-2 whitespace-nowrap text-center">Grade</th>
              <th className="border border-gray-800 border-b-2 px-3 py-2 whitespace-nowrap text-center">Point</th>
            </tr></thead>
            <tbody>{englishFlat.length ? englishFlat.map((s) => (
              <tr key={s.key}>
                <td className="border border-gray-800 px-3 py-2">{s.name}</td>
                <td className="border border-gray-800 px-3 py-2 text-center">{s.written !== null ? s.written : ''}</td>
                {showMcq && <td className="border border-gray-800 px-3 py-2 text-center">{s.mcq !== null ? s.mcq : ''}</td>}
                {showPractical && <td className="border border-gray-800 px-3 py-2 text-center">{s.practical !== null ? s.practical : ''}</td>}
                {s.showTotal && (
                  <>
                    <td className="border border-gray-800 px-3 py-2 text-center font-medium" rowSpan={s.span}>{s.total ?? '—'}</td>
                    <td className="border border-gray-800 px-3 py-2 text-center" rowSpan={s.span}>{s.grade ?? '—'}</td>
                    <td className="border border-gray-800 px-3 py-2 text-center" rowSpan={s.span}>{s.point !== null ? s.point : '—'}</td>
                  </>
                )}
              </tr>
            )) : <tr><td colSpan={5 + (showMcq ? 1 : 0) + (showPractical ? 1 : 0)} className="py-4 text-center text-gray-500">Subject-wise marks are recorded in result_subjects when results are published.</td></tr>}</tbody>
          </table>
          <div className="mt-6 grid grid-cols-3 gap-4 text-center text-sm">
            <div className="rounded bg-gray-50 p-3"><p className="text-sm text-gray-500">Total Marks</p><p className="text-lg font-bold">{chosen.total_marks}</p></div>
            <div className="rounded bg-gray-50 p-3"><p className="text-sm text-gray-500">GPA</p><p className="text-lg font-bold">{chosen.gpa.toFixed(2)} ({chosen.grade})</p></div>
            <div className="rounded bg-gray-50 p-3"><p className="text-sm text-gray-500">Merit Position</p><p className="text-lg font-bold">{chosen.merit_position ?? '—'}</p></div>
          </div>
          <div className="mt-16 flex flex-row items-center justify-between gap-4 text-sm">
            <div className="text-center"><p className="border-t border-gray-400 pt-1 px-6">Class Teacher</p></div>
            <div className="text-center"><p className="border-t border-gray-400 pt-1 px-6">Head Teacher</p></div>
            <div className="text-center"><p className="border-t border-gray-400 pt-1 px-6">Guardian</p></div>
          </div>
        </div>)}
    </div>
  )
}
