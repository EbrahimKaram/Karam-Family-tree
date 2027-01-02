import { describe, it, expect } from 'vitest'
import {
  collapseScale,
  hiddenDescendantCount,
  countPersonsInSubtree,
  COLLAPSE_SCALE_MAX
} from '../../src/family/collapseScale'

describe('collapseScale', () => {
  it('returns 1.0 for zero/negative counts', () => {
    expect(collapseScale(0)).toBe(1.0)
    expect(collapseScale(-3)).toBe(1.0)
  })

  it('grows sub-linearly and spot-checks the formula', () => {
    // N=4: 1 + 0.18 * sqrt(4) ≈ 1.36
    expect(collapseScale(4)).toBeCloseTo(1.36, 2)
    expect(collapseScale(10)).toBeGreaterThan(collapseScale(4))
    // sub-linear: doubling N from 4 to 16 less than doubles the growth
    const g4 = collapseScale(4) - 1
    const g16 = collapseScale(16) - 1
    expect(g16).toBeLessThan(g4 * 2)
  })

  it('caps at MAX', () => {
    expect(collapseScale(10000)).toBe(COLLAPSE_SCALE_MAX)
  })
})

describe('hiddenDescendantCount', () => {
  const leaf = (spouse = false) => ({ spouse, children: [], isCollapsed: false })
  it('counts persons in subtree including spouses', () => {
    const unit = { spouse: true, children: [leaf(), leaf(true)] }
    // own 2 + 1 + 2
    expect(countPersonsInSubtree(unit)).toBe(5)
  })

  it('is 0 when expanded, full hidden subtree when collapsed', () => {
    const unit = { spouse: false, children: [leaf(), leaf()], isCollapsed: false }
    expect(hiddenDescendantCount(unit)).toBe(0)
    unit.isCollapsed = true
    expect(hiddenDescendantCount(unit)).toBe(2)
  })

  it('includes nested collapsed subtrees transitively', () => {
    const inner = { spouse: false, children: [leaf()], isCollapsed: true }
    const outer = { spouse: true, children: [inner], isCollapsed: true }
    // inner subtree = 1 (self) + 1 (leaf) = 2
    expect(hiddenDescendantCount(outer)).toBe(2)
  })

  it('uses complete collapse children and counts shared descendants once', () => {
    const grandchild = leaf()
    const child = { spouse: true, collapseChildren: [grandchild] }
    const unit = {
      spouse: true,
      children: [],
      collapseChildren: [child, grandchild],
      isCollapsed: true
    }

    expect(hiddenDescendantCount(unit)).toBe(3)
  })
})
