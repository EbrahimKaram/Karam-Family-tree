import { describe, expect, it } from 'vitest'
import { familyBarSpan, familyChildDrop } from '../../src/tree/linkGeometry'

describe('familyBarSpan', () => {
  it('extends an asymmetric child span to the parent trunk', () => {
    expect(familyBarSpan(250, [0, 100])).toEqual([0, 250])
  })

  it('keeps a centered trunk vertical when child extents are symmetric', () => {
    expect(familyBarSpan(100, [20, 180])).toEqual([20, 180])
  })

  it('does not draw a bar when every endpoint is coincident', () => {
    expect(familyBarSpan(100, [100])).toBeNull()
  })

  it('keeps a dragged child drop vertical at its live x-coordinate', () => {
    expect(familyChildDrop(450, 320, 200)).toEqual({
      x1: 450,
      y1: 200,
      x2: 450,
      y2: 320
    })
  })
})
