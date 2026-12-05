import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import SimpleCrud from './SimpleCrud'

export default function Exams() {
  const [years, setYears] = useState<{ id: string; name: string; is_current?: boolean }[]>([])
  useEffect(() => {
    ;(async () => {
      const { data } = await supabase.from('academic_years').select('id,name,is_current').order('name')
      setYears((data ?? []) as never)
    })()
  }, [])
  // The form never sent academic_year_id, but the database requires it —
  // that is why adding an exam always failed. Default to the current year.
  const currentYearId = years.find((y) => y.is_current)?.id ?? years[0]?.id
  return <SimpleCrud title="Examination Management" sub="Three examinations per academic year: First Term, Midterm, Annual Examination. Configure components per subject in Marks Entry / exam_subjects." table="exams" orderBy="name" fields={[
    { key: 'academic_year_id', label: 'Academic year', type: 'select', options: years.map((y) => ({ value: y.id, label: y.name })), default: currentYearId, required: true },
    { key: 'name', label: 'Exam name', type: 'select', options: ['First Term', 'Midterm', 'Annual Examination', 'Pre-selection Examination'] },
    { key: 'status', label: 'Status', type: 'select', options: ['draft', 'active', 'completed'] },
  ]} />
}
