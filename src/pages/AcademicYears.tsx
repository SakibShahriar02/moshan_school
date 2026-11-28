import SimpleCrud from './SimpleCrud'
export default function AcademicYears() {
  return <SimpleCrud title="Academic Years" sub="One row per academic year. Mark the current year in School Settings." table="academic_years" orderBy="name" fields={[{ key: 'name', label: 'Year (e.g. 2026)' }]} />
}
