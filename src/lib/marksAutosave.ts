/**
 * Auto-save planning for the Marks Entry grid.
 *
 * The grid keeps a snapshot of the last-saved value of every cell. A cell
 * is dirty when its current value differs from the snapshot. Auto-save
 * writes only dirty cells that pass validation, and preserves each
 * cell's saved status: an approved mark stays approved, a submitted one
 * stays submitted, anything else saves as draft. (The old Save Draft
 * button rewrote every cell as draft, silently un-approving marks.)
 */

export interface AutoCell {
  cq: string
  mcq: string
  practical: string
  written: string
  absent: boolean
  status: string
}

export interface AutoCol {
  examSubjectId: string
  components: Record<string, number>
  visible: string[]
}

export interface SavedCell {
  values: string
  status: string
}

export type MarksSnapshot = Map<string, SavedCell>

export const cellKey = (enrollmentId: string, examSubjectId: string) => `${enrollmentId}:${examSubjectId}`

export function serializeCell(c: AutoCell): string {
  return JSON.stringify([c.cq, c.mcq, c.practical, c.written, c.absent])
}

export function buildSnapshot<C extends AutoCell>(rows: { enrollmentId: string; cells: Record<string, C> }[]): MarksSnapshot {
  const snapshot: MarksSnapshot = new Map()
  rows.forEach((r) => {
    Object.entries(r.cells).forEach(([examSubjectId, cell]) => {
      snapshot.set(cellKey(r.enrollmentId, examSubjectId), { values: serializeCell(cell), status: cell.status })
    })
  })
  return snapshot
}

export interface PlannedSave {
  key: string
  enrollmentId: string
  examSubjectId: string
  values: string
  status: string
  payload: Record<string, unknown>
}

export interface AutoSavePlan {
  saves: PlannedSave[]
  invalid: { key: string; error: string }[]
  dirtyCount: number
}

const num = (v: string, absent: boolean) => (absent || v === '' ? null : Number(v))

export function planAutoSave<C extends AutoCell, L extends AutoCol>(
  rows: { enrollmentId: string; cells: Record<string, C> }[],
  columns: L[],
  snapshot: MarksSnapshot,
  validate: (cell: C, col: L) => string | null,
): AutoSavePlan {
  const saves: PlannedSave[] = []
  const invalid: { key: string; error: string }[] = []
  let dirtyCount = 0

  for (const r of rows) {
    for (const c of columns) {
      const cell = r.cells[c.examSubjectId]
      if (!cell) continue
      const key = cellKey(r.enrollmentId, c.examSubjectId)
      const values = serializeCell(cell)
      const saved = snapshot.get(key)
      if (saved && saved.values === values) continue
      dirtyCount += 1
      const err = validate(cell, c)
      if (err) {
        invalid.push({ key, error: err })
        continue
      }
      const prevStatus = saved?.status ?? 'missing'
      const status = prevStatus === 'approved' ? 'approved' : prevStatus === 'submitted' ? 'submitted' : 'draft'
      saves.push({
        key,
        enrollmentId: r.enrollmentId,
        examSubjectId: c.examSubjectId,
        values,
        status,
        payload: {
          enrollment_id: r.enrollmentId,
          exam_subject_id: c.examSubjectId,
          cq: num(cell.cq, cell.absent),
          mcq: num(cell.mcq, cell.absent),
          practical: num(cell.practical, cell.absent),
          written: num(cell.written, cell.absent),
          is_absent: cell.absent,
          status,
        },
      })
    }
  }

  return { saves, invalid, dirtyCount }
}
