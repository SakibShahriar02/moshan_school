import SimpleCrud from './SimpleCrud'
export default function Subjects() {
  return (
    <div>
      <SimpleCrud title="Subject Management" sub="Verify subject lists with the school before publishing real results. ICT is 50 marks; all other subjects are 100 marks unless set otherwise. The Bengali name prints on the Bengali report card." table="subjects" orderBy="code" fields={[
        { key: 'name', label: 'Subject name', required: true },
        { key: 'name_bn', label: 'Name in Bengali (e.g. বাংলা)' },
        { key: 'code', label: 'Code (e.g. BAN)', required: true },
        { key: 'full_marks', label: 'Full marks', type: 'number', default: 100 },
        { key: 'class_level', label: 'Class level (6–10, blank = all)', type: 'number' },
        { key: 'combined_code', label: 'Combined group code (e.g. BAN — blank = stands alone)' },
        { key: 'combined_name', label: 'Combined subject name (e.g. Bangla)' },
        { key: 'combined_name_bn', label: 'Combined name in Bengali (e.g. বাংলা)' },
      ]} />
      <p className="mt-4 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">Administrator check required: verify the subject list and grading policy before publishing real results. The Classes 9–10 Science list in the seed data is an illustrative sample, not a verified curriculum.</p>
    </div>
  )
}
