import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Card, CardHeader, Btn, Select, Empty } from '../components/ui'

export default function ReportCard() {
  const [exams, setExams] = useState<{ id: string; name: string }[]>([])
  const [results, setResults] = useState<{ id: string; total_marks: number; gpa: number; grade: string; passed: boolean; merit_position: number | null; enrollments: { roll_number: number; students: { full_name: string; student_code: string }; classes: { name: string }; sections: { name: string }; groups: { name: string } } }[]>([])
  const [examId, setExamId] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [subjects, setSubjects] = useState<{ subject_id: string; obtained: number | null; grade: string | null; subjects: { name: string } }[]>([])

  useEffect(() => {
    supabase.from('exams').select('id,name').then(({ data }) => setExams((data ?? []) as never))
  }, [])
  useEffect(() => {
    if (!examId) return
    supabase.from('results')
      .select('id,total_marks,gpa,grade,passed,merit_position,enrollments(roll_number,students(full_name,student_code),classes(name),sections(name),groups(name))')
      .eq('exam_id', examId)
      .then(({ data }) => setResults((data ?? []) as never))
  }, [examId])
  useEffect(() => {
    if (!selected) return
    supabase.from('result_subjects').select('subject_id,obtained,grade,subjects(name)').eq('result_id', selected)
      .then(({ data }) => setSubjects((data ?? []) as never))
  }, [selected])

  const chosen = results.find((r) => r.id === selected)
  const examName = exams.find((x) => x.id === examId)?.name ?? ''

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700 no-print">Individual Report Cards</h1>
      <Card className="no-print">
        <CardHeader title="Select Student" sub="A4-printable report card with school header, subject marks, GPA, merit position and signature areas." />
        <div className="flex flex-wrap gap-3 p-5">
          <Select value={examId} onChange={(e) => { setExamId(e.target.value); setSelected(null) }}><option value="">Exam…</option>{exams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
          <Select value={selected ?? ''} onChange={(e) => setSelected(e.target.value || null)}><option value="">Student…</option>{results.map((r) => <option key={r.id} value={r.id}>{r.enrollments.students.full_name} — Roll {r.enrollments.roll_number}</option>)}</Select>
          {chosen && <Btn onClick={() => window.print()}>Print / Save as PDF</Btn>}
        </div>
      </Card>
      {!chosen ? <Card><Empty text="Select an exam and a student to preview the report card." /></Card> : (
        <div className="print-area mx-auto max-w-[210mm] bg-white shadow rounded-lg p-8 text-gray-800">
          <div className="text-center border-b-2 border-navy-700 pb-4">
            <h1 className="text-2xl font-bold text-navy-700">Mosan High School</h1>
            <p className="text-sm text-gray-500">মোসান উচ্চ বিদ্যালয়</p>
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
          <table className="mt-6 w-full text-sm">
            <thead><tr className="border-b bg-gray-50 text-left"><th className="py-2 px-3">Subject</th><th className="py-2 px-3">Marks</th><th className="py-2 px-3">Grade</th></tr></thead>
            <tbody>{subjects.length ? subjects.map((s) => (
              <tr key={s.subject_id} className="border-b"><td className="py-2 px-3">{s.subjects.name}</td><td className="py-2 px-3">{s.obtained ?? '—'}</td><td className="py-2 px-3">{s.grade ?? '—'}</td></tr>
            )) : <tr><td colSpan={3} className="py-4 text-center text-gray-500">Subject-wise marks are recorded in result_subjects when results are published.</td></tr>}</tbody>
          </table>
          <div className="mt-6 grid grid-cols-3 gap-4 text-center text-sm">
            <div className="rounded bg-gray-50 p-3"><p className="text-gray-500">Total Marks</p><p className="text-xl font-bold">{chosen.total_marks}</p></div>
            <div className="rounded bg-gray-50 p-3"><p className="text-gray-500">GPA</p><p className="text-xl font-bold">{chosen.gpa.toFixed(2)} ({chosen.grade})</p></div>
            <div className="rounded bg-gray-50 p-3"><p className="text-gray-500">Merit Position</p><p className="text-xl font-bold">{chosen.merit_position ?? '—'}</p></div>
          </div>
          <div className="mt-16 flex justify-between text-sm">
            <div className="text-center"><p className="border-t border-gray-400 pt-1 px-6">Class Teacher</p></div>
            <div className="text-center"><p className="border-t border-gray-400 pt-1 px-6">Head Teacher</p></div>
            <div className="text-center"><p className="border-t border-gray-400 pt-1 px-6">Guardian</p></div>
          </div>
        </div>)}
    </div>
  )
}
