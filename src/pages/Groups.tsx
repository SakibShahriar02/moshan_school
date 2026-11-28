import SimpleCrud from './SimpleCrud'
export default function Groups() {
  return <SimpleCrud title="Groups" sub="General for Classes 6–8; Science, Humanities and Business Studies for Classes 9–10." table="groups" orderBy="name" fields={[{ key: 'name', label: 'Group name', type: 'select', options: ['General', 'Science', 'Humanities', 'Business Studies'] }]} />
}
