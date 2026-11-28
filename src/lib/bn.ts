/** Bengali display helpers for the Bengali report card. */

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯']

/** Convert any number (or numeric string) to Bengali digits, keeping . and - */
export function toBn(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  return String(value).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)])
}

/** Format a number with up to 2 decimals, then convert to Bengali digits. */
export function toBnNum(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined) return '—'
  const n = Number(value)
  if (Number.isNaN(n)) return '—'
  const text = decimals === 0 ? String(Math.round(n)) : n.toFixed(decimals).replace(/\.?0+$/, '')
  return toBn(text)
}

/** 'Class 8' -> '৮ম', 'Class 6' -> '৬ষ্ঠ'. Falls back to the raw name. */
export function bnClassName(name: string): string {
  const m = /(\d+)/.exec(name ?? '')
  if (!m) return name
  const ordinals: Record<string, string> = { '6': '৬ষ্ঠ', '7': '৭ম', '8': '৮ম', '9': '৯ম', '10': '১০ম' }
  return ordinals[m[1]] ?? toBn(m[1])
}

/** Section letter -> Bengali letter: A -> ক, B -> খ, C -> গ, D -> ঘ. */
export function bnSection(name: string): string {
  const map: Record<string, string> = { A: 'ক', B: 'খ', C: 'গ', D: 'ঘ', E: 'ঙ' }
  return map[(name ?? '').toUpperCase()] ?? name
}

/** English exam name -> Bengali exam name. Unknown names pass through. */
export function bnExamName(name: string, year?: string): string {
  const map: Record<string, string> = {
    'First Term': 'প্রথম সাময়িক পরীক্ষা',
    Midterm: 'দ্বিতীয় সাময়িক পরীক্ষা',
    'Annual Examination': 'বার্ষিক পরীক্ষা',
    'Pre-selection Examination': 'প্রাক-নির্বাচনী পরীক্ষা',
  }
  const bn = map[name] ?? name
  return year ? `${bn}- ${toBn(year)} ইং` : bn
}
