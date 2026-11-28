import SimpleCrud from './SimpleCrud'
export default function Exams() {
  return <SimpleCrud title="Examination Management" sub="Three examinations per academic year: First Term, Midterm, Annual Examination. Configure components per subject in Marks Entry / exam_subjects." table="exams" orderBy="name" fields={[
    { key: 'name', label: 'Exam name', type: 'select', options: ['First Term', 'Midterm', 'Annual Examination', 'Pre-selection Examination'] },
    { key: 'status', label: 'Status', type: 'select', options: ['draft', 'active', 'completed'] },
  ]} />
}
