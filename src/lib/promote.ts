// Bulk promotion planner (user request, 2026-12-28): moving a class to
// the next academic year creates NEW enrolments; old enrolments and
// results stay untouched. Pure logic so the preview the admin approves
// is exactly what Apply inserts.

export type PromoteAction = 'promote' | 'repeat' | 'skip'
export type RollMode = 'keep' | 'merit' | 'serial'

export interface PromoteStudent {
  studentId: string
  name: string
  code: string
  sectionName: string
  roll: number
  groupId: string
  passed: boolean | null // null = no published result found
  merit: number | null
  total: number | null
}

export interface PlannedEnrolment {
  studentId: string
  name: string
  code: string
  action: Exclude<PromoteAction, 'skip'>
  targetClassId: string
  targetSectionId: string
  groupId: string
  roll: number
  conflict?: string
}

export function defaultAction(s: PromoteStudent): PromoteAction {
  // Pass -> promote, fail -> repeat, unknown -> promote (admin reviews
  // the preview either way; nothing applies without confirmation).
  return s.passed === false ? 'repeat' : 'promote'
}

export function planPromotion(args: {
  students: PromoteStudent[]
  actions: Record<string, PromoteAction>
  promoteClassId: string
  repeatClassId: string
  // Section name -> target section id, per destination class.
  promoteSections: Record<string, string>
  repeatSections: Record<string, string>
  groupId: string // '' = keep each student's current group
  rollMode: RollMode
  // Students already enrolled in the target year (any class).
  alreadyEnrolled: Set<string>
  // Rolls already taken in target year, key `${classId}|${sectionId}`.
  takenRolls: Record<string, Set<number>>
}): PlannedEnrolment[] {
  const { students, actions, rollMode } = args
  const planned: PlannedEnrolment[] = []

  const chosen = students.filter((s) => (actions[s.studentId] ?? defaultAction(s)) !== 'skip')

  // Roll assignment order per destination (class+section): merit mode
  // sorts passed-first by merit then total; serial keeps old-roll order
  // but renumbers from 1; keep preserves the old roll number.
  const groups = new Map<string, PromoteStudent[]>()
  for (const s of chosen) {
    const action = actions[s.studentId] ?? defaultAction(s)
    const key = `${action}|${s.sectionName}`
    groups.set(key, [...(groups.get(key) ?? []), s])
  }
  const assignedRoll = new Map<string, number>()
  for (const list of groups.values()) {
    const ordered = [...list].sort((a, b) => {
      if (rollMode === 'merit') {
        const pa = a.passed === false ? 1 : 0
        const pb = b.passed === false ? 1 : 0
        if (pa !== pb) return pa - pb
        const ma = a.merit ?? Number.MAX_SAFE_INTEGER
        const mb = b.merit ?? Number.MAX_SAFE_INTEGER
        if (ma !== mb) return ma - mb
        return (b.total ?? 0) - (a.total ?? 0)
      }
      return a.roll - b.roll
    })
    ordered.forEach((s, i) => assignedRoll.set(s.studentId, rollMode === 'keep' ? s.roll : i + 1))
  }

  const seenRoll = new Map<string, string>() // class|section|roll -> name
  for (const s of chosen) {
    const action = (actions[s.studentId] ?? defaultAction(s)) as 'promote' | 'repeat'
    const targetClassId = action === 'promote' ? args.promoteClassId : args.repeatClassId
    const sectionMap = action === 'promote' ? args.promoteSections : args.repeatSections
    const targetSectionId = sectionMap[s.sectionName] ?? ''
    const roll = assignedRoll.get(s.studentId) ?? s.roll
    let conflict: string | undefined
    if (args.alreadyEnrolled.has(s.studentId)) conflict = 'Already enrolled in target year'
    else if (!targetSectionId) conflict = `No Section ${s.sectionName} in target class`
    else if (args.takenRolls[`${targetClassId}|${targetSectionId}`]?.has(roll)) conflict = `Roll ${roll} already taken in target section`
    else {
      const k = `${targetClassId}|${targetSectionId}|${roll}`
      if (seenRoll.has(k)) conflict = `Roll ${roll} also assigned to ${seenRoll.get(k)}`
      else seenRoll.set(k, s.name)
    }
    planned.push({
      studentId: s.studentId, name: s.name, code: s.code, action,
      targetClassId, targetSectionId,
      groupId: args.groupId || s.groupId,
      roll, conflict,
    })
  }
  return planned
}
