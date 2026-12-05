import { toBn, toBnNum, bnClassName, bnSection, bnExamName } from '../lib/bn'

export interface BengaliSubjectRow {
  subject_id: string
  name: string
  name_bn?: string | null
  /** রচনা (written + CQ) */
  written: number | null
  /** নৈর্ব্যক্তিক (MCQ) */
  mcq: number | null
  /** ব্যবহারিক (practical) */
  practical: number | null
  total: number | null
  grade: string | null
  point: number | null
  /** Papers of a combined subject (e.g. Bangla 1st/2nd). When present, the
      total/grade/point belong to the whole group and span the paper rows,
      exactly like the school's own sheet. */
  papers?: { subject_id: string; name: string; name_bn?: string | null; written: number | null; mcq: number | null; practical: number | null }[]
}

export interface BengaliSettings {
  school_name_bn?: string | null
  address?: string | null
  phone?: string | null
  eiin?: string | null
  established_year?: string | null
}

/**
 * Bengali A4 report card matching the school's own result sheet
 * (Moshan_Result_Sheet.docx): logo + Bengali header, EIIN / established /
 * mobile, grading scale table, exam title, student line, CQ/MCQ/practical
 * marks table, totals, merit position, publish date and two signatures.
 * All numbers render in Bengali digits.
 */
export default function BengaliReportCard({ student, examName, examYear, subjects, totalMarks, gpa, grade, meritPosition, gradingScale, settings, showMcq = true, showPractical = true }: {
  student: { full_name: string; student_code: string; className: string; sectionName: string; roll: number }
  examName: string
  examYear?: string
  subjects: BengaliSubjectRow[]
  totalMarks: number
  gpa: number
  grade: string
  meritPosition: number | null
  gradingScale: { grade: string; min_percent: number; max_percent: number; point: number }[]
  settings: BengaliSettings
  /** Hide the নৈর্ব্যক্তিক column when no subject in this exam uses MCQ. */
  showMcq?: boolean
  /** Hide the ব্যবহারিক column when no subject in this exam uses practical. */
  showPractical?: boolean
}) {
  const logo = `${import.meta.env.BASE_URL}images/school-logo.png`
  // Use the system's own Bengali font first (Nirmala UI on Windows, Noto
  // Sans Bengali on Android/ChromeOS, Bangla MN on Mac) — the font the card
  // shows the moment it loads. It renders identically on screen and in
  // print, with no webfont swap. Hind Siliguri (Google Fonts) stays as a
  // fallback for systems with no Bengali system font.
  const bnFont = { fontFamily: "'Nirmala UI', 'Noto Sans Bengali', 'Bangla MN', 'Hind Siliguri', sans-serif" }
  const cell = 'border border-gray-800 px-2 py-0.5 text-center'
  // Flatten grouped subjects into paper rows (the serial counts each paper,
  // like the sheet), keeping the combined total/grade/point on the first
  // paper row with a rowspan over the group's papers.
  const flatRows: { key: string; name: string; nameBn?: string | null; written: number | null; mcq: number | null; practical: number | null; total: number | null; grade: string | null; point: number | null; totalSpan: number; showTotal: boolean }[] = []
  subjects.forEach((s) => {
    if (s.papers && s.papers.length) {
      s.papers.forEach((p, j) => flatRows.push({ key: p.subject_id, name: p.name, nameBn: p.name_bn, written: p.written, mcq: p.mcq, practical: p.practical, total: s.total, grade: s.grade, point: s.point, totalSpan: s.papers!.length, showTotal: j === 0 }))
    } else {
      flatRows.push({ key: s.subject_id, name: s.name, nameBn: s.name_bn, written: s.written, mcq: s.mcq, practical: s.practical, total: s.total, grade: s.grade, point: s.point, totalSpan: 1, showTotal: true })
    }
  })
  return (
    <div className="print-area mx-auto max-w-[210mm] bg-white text-black shadow rounded-lg px-5 py-6 sm:px-10 sm:py-6" style={bnFont}>
      {/* Header: logo + school name — shrinks on phones, full size from sm up
          (print is A4-wide, so the sm: sizes apply there too). */}
      <div className="flex items-start gap-3 sm:gap-4">
        <img src={logo} alt="School logo" className="h-14 w-14 shrink-0 object-contain sm:h-16 sm:w-16" />
        <div className="min-w-0 flex-1 text-center">
          <h1 className="text-2xl font-bold sm:text-3xl">{settings.school_name_bn || 'মশান মাধ্যমিক বিদ্যালয়'}</h1>
          <p className="mt-1 text-base sm:text-lg">{settings.address || 'মিরপুর, কুষ্টিয়া।'}</p>
        </div>
        <div className="hidden w-16 sm:block" />
      </div>

      {/* Established / mobile / EIIN + grading scale — wraps on phones so the
          grading table drops below instead of pushing the card off the edge. */}
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4 text-base">
        <div className="pt-1">
          <p>স্থাপিতঃ {toBn(settings.established_year || '১৯৭২')} ইং</p>
          <p>মোবাইল নম্বরঃ {toBn(settings.phone || '')}</p>
        </div>
        <p className="pt-1 text-lg">EIIN: {toBn(settings.eiin || '')}</p>
        <table className="border-collapse text-sm">
          <thead>
            <tr><th className={cell}>গ্রেড</th><th className={cell}>ব্যাপ্তি</th><th className={cell}>পয়েন্ট</th></tr>
          </thead>
          <tbody>
            {gradingScale.length ? gradingScale.map((g) => (
              <tr key={g.grade}>
                <td className={cell}>{g.grade}</td>
                <td className={cell}>{toBn(g.min_percent)}-{toBn(g.max_percent)}</td>
                <td className={cell}>{toBnNum(g.point, 1)}</td>
              </tr>
            )) : (
              <>
                <tr><td className={cell}>A+</td><td className={cell}>৮০-১০০</td><td className={cell}>৫</td></tr>
                <tr><td className={cell}>A</td><td className={cell}>৭০-৭৯</td><td className={cell}>৪</td></tr>
                <tr><td className={cell}>A-</td><td className={cell}>৬০-৬৯</td><td className={cell}>৩.৫</td></tr>
                <tr><td className={cell}>B</td><td className={cell}>৫০-৫৯</td><td className={cell}>৩</td></tr>
                <tr><td className={cell}>C</td><td className={cell}>৪০-৪৯</td><td className={cell}>২</td></tr>
                <tr><td className={cell}>D</td><td className={cell}>৩৩-৩৯</td><td className={cell}>১</td></tr>
                <tr><td className={cell}>F</td><td className={cell}>০-৩২</td><td className={cell}>০</td></tr>
              </>
            )}
          </tbody>
        </table>
      </div>

      {/* Exam title */}
      <h2 className="mt-3 text-center text-xl font-bold">{bnExamName(examName, examYear)}</h2>

      {/* Student line */}
      <div className="mt-3 flex flex-wrap justify-between gap-2 text-base font-medium">
        <span>শিক্ষার্থীর নামঃ {student.full_name}</span>
        <span>শ্রেণিঃ {bnClassName(student.className)}</span>
        <span>শাখাঃ {bnSection(student.sectionName)}</span>
        <span>রোলঃ {toBn(String(student.roll).padStart(2, '0'))}</span>
      </div>

      {/* Marks table — scrolls sideways on a narrow screen instead of
          pushing the card (and the Roll / Merit lines) off the edge. */}
      <div className="overflow-x-auto print:overflow-visible">
      <table className="mt-3 w-full border-collapse text-base">
        <thead>
          <tr>
            <th className="border border-gray-800 border-b-2 px-2 py-1.5 text-left">ক্রমিক</th>
            <th className="border border-gray-800 border-b-2 px-2 py-1.5 text-left">বিষয়ের নাম</th>
            <th className="border border-gray-800 border-b-2 px-2 py-1.5 text-center">রচনা</th>
            {showMcq && <th className="border border-gray-800 border-b-2 px-2 py-1.5 text-center">নৈর্ব্যক্তিক</th>}
            {showPractical && <th className="border border-gray-800 border-b-2 px-2 py-1.5 text-center">ব্যবহারিক</th>}
            <th className="border border-gray-800 border-b-2 px-2 py-1.5 text-center">মোট</th>
            <th className="border border-gray-800 border-b-2 px-2 py-1.5 text-center">গ্রেড</th>
            <th className="border border-gray-800 border-b-2 px-2 py-1.5 text-center">পয়েন্ট</th>
            <th className="border border-gray-800 border-b-2 px-2 py-1.5 text-center">জি পি এ</th>
          </tr>
        </thead>
        <tbody>
          {flatRows.map((s, i) => (
            <tr key={s.key}>
              <td className="border border-gray-800 px-2 py-1">{toBn(i + 1)}</td>
              <td className="border border-gray-800 px-2 py-1">{s.nameBn || s.name}</td>
              <td className="border border-gray-800 px-2 py-1 text-center">{s.written !== null ? toBnNum(s.written, 0) : ''}</td>
              {showMcq && <td className="border border-gray-800 px-2 py-1 text-center">{s.mcq !== null ? toBnNum(s.mcq, 0) : ''}</td>}
              {showPractical && <td className="border border-gray-800 px-2 py-1 text-center">{s.practical !== null ? toBnNum(s.practical, 0) : ''}</td>}
              {s.showTotal && (
                <>
                  <td className="border border-gray-800 px-2 py-1 text-center font-medium" rowSpan={s.totalSpan}>{s.total !== null ? toBnNum(s.total, 0) : '—'}</td>
                  <td className="border border-gray-800 px-2 py-1 text-center" rowSpan={s.totalSpan}>{s.grade ?? '—'}</td>
                  <td className="border border-gray-800 px-2 py-1 text-center" rowSpan={s.totalSpan}>{s.point !== null ? toBnNum(s.point, 1) : '—'}</td>
                </>
              )}
              {i === 0 && (
                <td className="border border-gray-800 px-2 py-1 text-center align-middle text-lg font-bold" rowSpan={flatRows.length}>
                  {toBnNum(gpa, 2)}
                </td>
              )}
            </tr>
          ))}
          <tr className="font-bold">
            <td className="border border-gray-800 px-2 py-1" />
            <td className="border border-gray-800 px-2 py-1" />
            <td className="border border-gray-800 px-2 py-1 text-right" colSpan={1 + (showMcq ? 1 : 0) + (showPractical ? 1 : 0)}>মোট</td>
            <td className="border border-gray-800 px-2 py-1 text-center">{toBnNum(totalMarks, 0)}</td>
            <td className="border border-gray-800 px-2 py-1" />
            <td className="border border-gray-800 px-2 py-1" />
            <td className="border border-gray-800 px-2 py-1" />
          </tr>
        </tbody>
      </table>
      </div>

      {/* Totals + merit + publish date */}
      <div className="mt-6 flex justify-between text-base">
        <span>সর্বমোট নম্বরঃ {toBnNum(totalMarks, 0)}</span>
        <span>মেধাক্রমঃ {meritPosition !== null ? toBn(meritPosition) : ''}</span>
      </div>
      <p className="mt-5 text-base">ফলাফল প্রকাশের তারিখঃ</p>

      {/* Signatures */}
      <div className="mt-8 flex justify-between gap-4 text-base sm:mt-12">
        <div className="text-center">
          <p className="border-t border-black px-4 pt-1 sm:px-8">শ্রেণি শিক্ষকের স্বাক্ষর</p>
        </div>
        <div className="text-center">
          <p className="border-t border-black px-4 pt-1 sm:px-8">প্রধান শিক্ষকের স্বাক্ষর</p>
        </div>
      </div>
      <p className="mt-4 text-center text-sm text-gray-500">গ্রেড: {grade} · শিক্ষার্থী আইডি: {student.student_code}</p>
    </div>
  )
}
