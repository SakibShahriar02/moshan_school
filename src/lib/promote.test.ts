import { describe, expect, it } from 'vitest'
import { defaultAction, planPromotion, type PromoteStudent } from './promote'

const s = (id: string, over: Partial<PromoteStudent> = {}): PromoteStudent => ({
  studentId: id, name: `Student ${id}`, code: `MHS00${id}`, sectionName: 'B',
  roll: Number(id), groupId: 'g-general', passed: true, merit: Number(id), total: 500,
  ...over,
})

const base = {
  promoteClassId: 'c9', repeatClassId: 'c8',
  promoteSections: { A: 'c9a', B: 'c9b' }, repeatSections: { A: 'c8a', B: 'c8b' },
  groupId: '', rollMode: 'keep' as const,
  alreadyEnrolled: new Set<string>(), takenRolls: {},
}

describe('defaultAction', () => {
  it('promotes passed and unknown, repeats failed', () => {
    expect(defaultAction(s('1'))).toBe('promote')
    expect(defaultAction(s('2', { passed: false }))).toBe('repeat')
    expect(defaultAction(s('3', { passed: null }))).toBe('promote')
  })
})

describe('planPromotion', () => {
  it('routes promote/repeat to the right class and section, keeps roll and group', () => {
    const plan = planPromotion({ ...base, students: [s('1'), s('2', { passed: false })], actions: {} })
    expect(plan[0]).toMatchObject({ action: 'promote', targetClassId: 'c9', targetSectionId: 'c9b', roll: 1, groupId: 'g-general' })
    expect(plan[1]).toMatchObject({ action: 'repeat', targetClassId: 'c8', targetSectionId: 'c8b', roll: 2 })
    expect(plan.every((p) => !p.conflict)).toBe(true)
  })

  it('skip excludes, explicit action overrides the default', () => {
    const plan = planPromotion({
      ...base,
      students: [s('1'), s('2', { passed: false })],
      actions: { '1': 'skip', '2': 'promote' },
    })
    expect(plan).toHaveLength(1)
    expect(plan[0]).toMatchObject({ studentId: '2', action: 'promote', targetClassId: 'c9' })
  })

  it('merit roll mode renumbers passed-first by merit within section', () => {
    const plan = planPromotion({
      ...base, rollMode: 'merit',
      students: [
        s('1', { merit: 3, roll: 10 }),
        s('2', { merit: 1, roll: 20 }),
        s('3', { passed: false, merit: 1, roll: 30 }),
      ],
      actions: { '3': 'promote' },
    })
    const byId = Object.fromEntries(plan.map((p) => [p.studentId, p.roll]))
    expect(byId).toEqual({ '1': 2, '2': 1, '3': 3 })
  })

  it('flags already-enrolled, missing section, taken roll and duplicate roll', () => {
    const plan = planPromotion({
      ...base,
      students: [s('1'), s('2', { sectionName: 'C' }), s('3'), s('4', { roll: 3 })],
      actions: {},
      alreadyEnrolled: new Set(['1']),
      takenRolls: { 'c9|c9b': new Set([3]) },
    })
    expect(plan[0].conflict).toMatch(/Already enrolled/)
    expect(plan[1].conflict).toMatch(/No Section C/)
    expect(plan[2].conflict).toMatch(/already taken/)
    expect(plan[3].conflict).toMatch(/already taken|also assigned/)
  })

  it('group override applies to everyone', () => {
    const plan = planPromotion({ ...base, groupId: 'g-science', students: [s('1')], actions: {} })
    expect(plan[0].groupId).toBe('g-science')
  })
})
