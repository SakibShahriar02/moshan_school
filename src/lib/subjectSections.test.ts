import { describe, expect, it } from 'vitest'
import { restrictionsBySubject, subjectAppliesToSection } from './subjectSections'

describe('subjectAppliesToSection', () => {
  const r = restrictionsBySubject([
    { subject_id: 'hec', section_id: 'secB' },
    { subject_id: 'agr', section_id: 'secA' },
    { subject_id: 'multi', section_id: 'secA' },
    { subject_id: 'multi', section_id: 'secB' },
  ])
  it('unrestricted subjects apply everywhere', () => {
    expect(subjectAppliesToSection(r, 'mat', 'secA')).toBe(true)
    expect(subjectAppliesToSection(r, 'mat', 'secB')).toBe(true)
  })
  it('restricted subjects apply only to their sections', () => {
    expect(subjectAppliesToSection(r, 'hec', 'secB')).toBe(true)
    expect(subjectAppliesToSection(r, 'hec', 'secA')).toBe(false)
    expect(subjectAppliesToSection(r, 'agr', 'secA')).toBe(true)
    expect(subjectAppliesToSection(r, 'agr', 'secB')).toBe(false)
  })
  it('multi-section restrictions apply to each listed section', () => {
    expect(subjectAppliesToSection(r, 'multi', 'secA')).toBe(true)
    expect(subjectAppliesToSection(r, 'multi', 'secB')).toBe(true)
    expect(subjectAppliesToSection(r, 'multi', 'secC')).toBe(false)
  })
})
