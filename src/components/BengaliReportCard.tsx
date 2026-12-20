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
  const cell = 'border border-gray-800 px-2 py-[3px] text-center'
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
    <div className="print-area mx-auto max-w-[210mm] bg-white text-black shadow rounded-lg px-8 py-4 print:px-6 print:py-2" style={bnFont}>
      {/* Header: logo + school name — fixed sizes so display and print match. */}
      <div className="flex items-start gap-4">
        <img src={logo} alt="School logo" className="h-14 w-14 shrink-0 object-contain" />
        <div className="min-w-0 flex-1 text-center">
          <h1 className="text-[26px] font-bold">{settings.school_name_bn || 'মশান মাধ্যমিক বিদ্যালয়'}</h1>
          <p className="mt-1 text-base">{settings.address || 'মিরপুর, কুষ্টিয়া।'}</p>
        </div>
        <div className="w-14" />
      </div>

      {/* Established / mobile / EIIN + grading scale — wraps on phones so the
          grading table drops below instead of pushing the card off the edge. */}
      <div className="mt-2 flex flex-wrap items-start justify-between gap-4 text-sm">
        <div className="pt-1">
          <p>স্থাপিতঃ {toBn(settings.established_year || '১৯৭২')} ইং</p>
          <p>মোবাইল নম্বরঃ {toBn(settings.phone || '')}</p>
        </div>
        <p className="pt-1 text-base">EIIN: {toBn(settings.eiin || '')}</p>
        <table className="border-collapse text-[13px] leading-[1.2]">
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
      <h2 className="mt-2 text-center text-lg font-bold">{bnExamName(examName, examYear)}</h2>

      {/* Student line */}
      <div className="mt-2 flex flex-wrap justify-between gap-2 text-sm font-medium">
        <span>শিক্ষার্থীর নামঃ {student.full_name}</span>
        <span>শ্রেণিঃ {bnClassName(student.className)}</span>
        <span>শাখাঃ {bnSection(student.sectionName)}</span>
        <span>রোলঃ {toBn(String(student.roll).padStart(2, '0'))}</span>
      </div>

      {/* Marks table — scrolls sideways on a narrow screen instead of
          pushing the card (and the Roll / Merit lines) off the edge. */}
      <div className="overflow-x-auto print:overflow-visible">
      {/* Fixed layout with the printed card's column proportions, so
          screen, print and the ZIP PDFs wrap subject names identically
          (auto layout gave the subject column more width in captures). */}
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
        <thead>
          <tr>
            <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-left">ক্রমিক</th>
            <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-left">বিষয়ের নাম</th>
            <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-center">রচনা</th>
            {showMcq && <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-center">নৈর্ব্যক্তিক</th>}
            {showPractical && <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-center">ব্যবহারিক</th>}
            <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-center">মোট</th>
            <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-center">গ্রেড</th>
            <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-center">পয়েন্ট</th>
            <th className="border border-gray-800 border-b-2 px-2 py-1 whitespace-nowrap text-center">জি পি এ</th>
          </tr>
        </thead>
        <tbody>
          {flatRows.map((s, i) => (
            <tr key={s.key}>
              <td className="border border-gray-800 px-2 py-[3px]">{toBn(i + 1)}</td>
              <td className="border border-gray-800 px-2 py-[3px]">{s.nameBn || s.name}</td>
              <td className="border border-gray-800 px-2 py-[3px] text-center">{s.written !== null ? toBnNum(s.written, 0) : ''}</td>
              {showMcq && <td className="border border-gray-800 px-2 py-[3px] text-center">{s.mcq !== null ? toBnNum(s.mcq, 0) : ''}</td>}
              {showPractical && <td className="border border-gray-800 px-2 py-[3px] text-center">{s.practical !== null ? toBnNum(s.practical, 0) : ''}</td>}
              {s.showTotal && (
                <>
                  <td className="border border-gray-800 px-2 py-[3px] text-center font-medium" rowSpan={s.totalSpan}>{s.total !== null ? toBnNum(s.total, 0) : '—'}</td>
                  <td className="border border-gray-800 px-2 py-[3px] text-center" rowSpan={s.totalSpan}>{s.grade ?? '—'}</td>
                  <td className="border border-gray-800 px-2 py-[3px] text-center" rowSpan={s.totalSpan}>{s.point !== null ? toBnNum(s.point, 1) : '—'}</td>
                </>
              )}
              {i === 0 && (
                <td className="border border-gray-800 px-2 py-[3px] text-center align-middle text-base font-bold" rowSpan={flatRows.length}>
                  {toBnNum(gpa, 2)}
                </td>
              )}
            </tr>
          ))}
          <tr className="font-bold">
            <td className="border border-gray-800 px-2 py-[3px] text-right" colSpan={3 + (showMcq ? 1 : 0) + (showPractical ? 1 : 0)}>মোট</td>
            <td className="border border-gray-800 px-2 py-[3px] text-center">{toBnNum(totalMarks, 0)}</td>
            <td className="border border-gray-800 px-2 py-[3px]" />
            <td className="border border-gray-800 px-2 py-[3px]" />
            <td className="border border-gray-800 px-2 py-[3px]" />
          </tr>
        </tbody>
      </table>
      </div>

      {/* Totals + merit + publish date */}
      <div className="mt-3 flex justify-between text-sm">
        <span>সর্বমোট নম্বরঃ {toBnNum(totalMarks, 0)}</span>
        <span>মেধাক্রমঃ {meritPosition !== null ? toBn(meritPosition) : ''}</span>
      </div>
      <p className="mt-10 text-sm">ফলাফল প্রকাশের তারিখঃ</p>

      {/* Signatures */}
      <div className="mt-14 flex justify-between gap-4 text-sm">
        <div className="text-center">
          <p className="border-t border-black px-8 pt-1">শ্রেণি শিক্ষকের স্বাক্ষর</p>
        </div>
        <div className="text-center">
          <p className="border-t border-black px-8 pt-1">প্রধান শিক্ষকের স্বাক্ষর</p>
        </div>
      </div>
      {/* Hidden for now (user, 2026-12-21): <p className="mt-2 text-center text-sm text-gray-500">গ্রেড: {grade} · শিক্ষার্থী আইডি: {student.student_code}</p> */}
    </div>
  )
}
