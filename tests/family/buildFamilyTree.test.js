import { describe, it, expect } from 'vitest'
import { buildFamilyTree } from '../../src/family/buildFamilyTree'

const person = (id, extra = {}) => ({
  id,
  first_name: id,
  last_name: '',
  first_name_ar: '',
  last_name_ar: '',
  gender: 'Male',
  birthday: '',
  father_id: null,
  mother_id: null,
  religion: '',
  national_id: '',
  registration: '',
  notes: '',
  photo_url: '',
  ...extra
})

const marriage = (id, a, b) => ({ id, person_a_id: a, person_b_id: b, marriage_date: '', notes: '' })

describe('buildFamilyTree', () => {
  it('returns empty for no people', () => {
    const r = buildFamilyTree([], [])
    expect(r.nodes).toEqual([])
    expect(r.links).toEqual([])
  })

  it('lays out a single person with no links', () => {
    const r = buildFamilyTree([person('p1')], [])
    expect(r.nodes.length).toBe(1)
    expect(r.links.length).toBe(0)
  })

  it('lays out a couple with children under the midpoint', () => {
    const people = [
      person('dad'),
      person('mom', { gender: 'Female' }),
      person('kid', { father_id: 'dad', mother_id: 'mom' })
    ]
    const marriages = [marriage('m1', 'dad', 'mom')]
    const r = buildFamilyTree(people, marriages, new Set())
    expect(r.nodes.length).toBe(3)
    const kinds = r.links.map(l => l.type).sort()
    expect(kinds).toEqual(['family', 'marriage'])
    const fam = r.links.find(l => l.type === 'family')
    const dad = r.nodes.find(n => n.id === 'dad')
    const mom = r.nodes.find(n => n.id === 'mom')
    expect(fam.parentX).toBeCloseTo((dad.x + mom.x) / 2)
  })

  it('orders siblings from oldest to youngest using the connected child birthday', () => {
    const people = [
      person('dad'),
      person('mom', { gender: 'Female' }),
      person('old-spouse', { birthday: '2000-01-01' }),
      person('young', { birthday: '1995-06-20', father_id: 'dad', mother_id: 'mom' }),
      person('old', { birthday: '1986-07-29', father_id: 'dad', mother_id: 'mom' }),
      person('middle', { birthday: '1990-03-10', father_id: 'dad', mother_id: 'mom' })
    ]
    const marriages = [
      marriage('m1', 'dad', 'mom'),
      marriage('m2', 'old-spouse', 'old')
    ]
    const r = buildFamilyTree(people, marriages, new Set())
    const xs = ['old', 'middle', 'young'].map(id => r.nodes.find(node => node.id === id).x)

    expect(xs[0]).toBeLessThan(xs[1])
    expect(xs[1]).toBeLessThan(xs[2])
  })

  it('places siblings without birthdays to the right in their original order', () => {
    const people = [
      person('dad'),
      person('mom', { gender: 'Female' }),
      person('unknown-first', { father_id: 'dad', mother_id: 'mom' }),
      person('young', { birthday: '1995-06-20', father_id: 'dad', mother_id: 'mom' }),
      person('unknown-second', { father_id: 'dad', mother_id: 'mom' }),
      person('old', { birthday: '1986-07-29', father_id: 'dad', mother_id: 'mom' })
    ]
    const r = buildFamilyTree(people, [marriage('m1', 'dad', 'mom')], new Set())
    const xs = ['old', 'young', 'unknown-first', 'unknown-second']
      .map(id => r.nodes.find(node => node.id === id).x)

    expect(xs[0]).toBeLessThan(xs[1])
    expect(xs[1]).toBeLessThan(xs[2])
    expect(xs[2]).toBeLessThan(xs[3])
  })

  it('hides descendants of collapsed units', () => {
    const people = [
      person('dad'),
      person('mom', { gender: 'Female' }),
      person('kid', { father_id: 'dad', mother_id: 'mom' })
    ]
    const marriages = [marriage('m1', 'dad', 'mom')]
    const open = buildFamilyTree(people, marriages, new Set())
    expect(open.nodes.length).toBe(3)
    const dadUnit = open.nodes.find(n => n.id === 'dad')
    const shut = buildFamilyTree(people, marriages, new Set([dadUnit.collapseId]))
    expect(shut.nodes.length).toBe(2)
  })

  it('collapses a dual-parent child from either biological parent tree', () => {
    const people = [
      person('primary-dad'),
      person('primary-mom', { gender: 'Female' }),
      person('in-law-dad'),
      person('in-law-mom', { gender: 'Female' }),
      person('child', { father_id: 'primary-dad', mother_id: 'primary-mom' }),
      person('spouse', {
        father_id: 'in-law-dad',
        mother_id: 'in-law-mom',
        gender: 'Female'
      }),
      person('grandkid', { father_id: 'child' })
    ]
    const marriages = [
      marriage('m-primary', 'primary-dad', 'primary-mom'),
      marriage('m-in-law', 'in-law-dad', 'in-law-mom'),
      marriage('m-child', 'child', 'spouse')
    ]
    const open = buildFamilyTree(people, marriages, new Set())
    const primaryParent = open.nodes.find(n => n.id === 'primary-dad')
    const inLawParent = open.nodes.find(n => n.id === 'in-law-dad')

    expect(primaryParent.hasChildren).toBe(true)
    expect(inLawParent.hasChildren).toBe(true)

    const collapsedPrimary = buildFamilyTree(
      people,
      marriages,
      new Set([primaryParent.collapseId])
    )
    const collapsedInLaw = buildFamilyTree(
      people,
      marriages,
      new Set([inLawParent.collapseId])
    )

    for (const result of [collapsedPrimary, collapsedInLaw]) {
      expect(result.nodes.some(n => n.id === 'child')).toBe(false)
      expect(result.nodes.some(n => n.id === 'spouse')).toBe(false)
      expect(result.nodes.some(n => n.id === 'grandkid')).toBe(false)
    }
    expect(collapsedInLaw.nodes.find(n => n.id === 'in-law-dad').hiddenCount).toBe(3)
  })

  it('grows both spouses uniformly when descendants collapse', () => {
    const people = [
      person('dad'),
      person('mom', { gender: 'Female' }),
      person('kid', { father_id: 'dad', mother_id: 'mom' }),
      person('grandkid', { father_id: 'kid' })
    ]
    const marriages = [marriage('m1', 'dad', 'mom')]
    const open = buildFamilyTree(people, marriages, new Set())
    for (const n of open.nodes) {
      expect(n.hiddenCount).toBe(0)
      expect(n.collapseScale).toBe(1.0)
    }
    const dadUnit = open.nodes.find(n => n.id === 'dad')
    const shut = buildFamilyTree(people, marriages, new Set([dadUnit.collapseId]))
    const dad = shut.nodes.find(n => n.id === 'dad')
    const mom = shut.nodes.find(n => n.id === 'mom')
    // kid + grandkid absorbed
    expect(dad.hiddenCount).toBe(2)
    expect(mom.hiddenCount).toBe(2)
    // father and mother side share the same growth
    expect(mom.collapseScale).toBe(dad.collapseScale)
    expect(dad.collapseScale).toBeGreaterThan(1.0)
    // badge renders at dad.x + offset * scale (inside the scaled <g>) —
    // it must land on the couple midpoint, not drift under the spouse
    const badgeGlobalX = dad.x + dad.collapseIndicatorOffsetX * dad.collapseScale
    expect(badgeGlobalX).toBeCloseTo((dad.x + mom.x) / 2, 5)
  })

  it('keeps grown spouse cards from overlapping (couple gap preserved)', () => {
    const people = [
      person('dad'),
      person('mom', { gender: 'Female' }),
      person('kid', { father_id: 'dad', mother_id: 'mom' }),
      person('grandkid', { father_id: 'kid' })
    ]
    const marriages = [marriage('m1', 'dad', 'mom')]
    const open = buildFamilyTree(people, marriages, new Set())
    const dadUnit = open.nodes.find(n => n.id === 'dad')
    const shut = buildFamilyTree(people, marriages, new Set([dadUnit.collapseId]))
    const dad = shut.nodes.find(n => n.id === 'dad')
    const mom = shut.nodes.find(n => n.id === 'mom')
    // inner gap between the scaled card edges must stay ≈ COUPLE_GAP (50)
    const innerGap = Math.abs(mom.x - dad.x) - 80 * dad.collapseScale - 80 * mom.collapseScale
    expect(innerGap).toBeCloseTo(50, 0)
  })

  it('keeps vertical gap constant when a child card is grown', () => {
    // parent open, child collapsed (absorbs grandkid) → child row drops so
    // the parent-bottom → child-top gap stays LEVEL_H - 2*hh = 80
    const people = [
      person('dad'),
      person('mom', { gender: 'Female' }),
      person('kid', { father_id: 'dad', mother_id: 'mom' }),
      person('grandkid', { father_id: 'kid' })
    ]
    const marriages = [marriage('m1', 'dad', 'mom')]
    const open = buildFamilyTree(people, marriages, new Set())
    const kidUnit = open.nodes.find(n => n.id === 'kid')
    const r = buildFamilyTree(people, marriages, new Set([kidUnit.collapseId]))
    const dad = r.nodes.find(n => n.id === 'dad')
    const kid = r.nodes.find(n => n.id === 'kid')
    expect(kid.collapseScale).toBeGreaterThan(1.0)
    const gap = (kid.y - 60 * kid.collapseScale) - (dad.y + 60 * dad.collapseScale)
    expect(gap).toBeCloseTo(80, 0)
  })

  it('grows only the card whose name wraps', () => {
    const people = [
      person('parent', { first_name: 'Marie Therese', last_name: 'Hobeika' }),
      person('child', { father_id: 'parent' })
    ]
    const r = buildFamilyTree(people, [])
    const parent = r.nodes.find(node => node.id === 'parent')
    const child = r.nodes.find(node => node.id === 'child')
    const family = r.links.find(link => link.type === 'family')

    expect(r.nodeHeight).toBe(120)
    expect(parent.cardHeight).toBe(132)
    expect(child.cardHeight).toBe(120)
    expect(family.parentY).toBe(parent.y + 66)
    expect(family.children[0].y).toBe(child.y - 60)
  })

  it('renders only the first concurrent marriage (single-spouse model)', () => {
    // A person with two live marriages: the layout pairs the first one;
    // the second marriage gets no link. The composable guards prevent
    // reaching this state via UI — this test pins the documented behavior.
    const people = [person('a'), person('b'), person('c')]
    const marriages = [marriage('m1', 'a', 'b'), marriage('m2', 'a', 'c')]
    const r = buildFamilyTree(people, marriages, new Set())
    expect(r.nodes.length).toBe(3)
    expect(r.links.filter(l => l.type === 'marriage').length).toBe(1)
  })

  it('connects in-law parents to their child in a separate lane', () => {
    // Couple kid+wife; kid's parents (gf/gm) and wife's parents (wf/wm).
    const people = [
      person('gf'),
      person('gm', { gender: 'Female' }),
      person('wf'),
      person('wm', { gender: 'Female' }),
      person('kid', { father_id: 'gf', mother_id: 'gm' }),
      person('wife', { father_id: 'wf', mother_id: 'wm', gender: 'Female' })
    ]
    const marriages = [
      marriage('m1', 'gf', 'gm'),
      marriage('m2', 'wf', 'wm'),
      marriage('m3', 'kid', 'wife')
    ]
    const r = buildFamilyTree(people, marriages, new Set())
    expect(r.nodes.length).toBe(6)
    const inLaw = r.links.filter(l => l.inLaw)
    expect(inLaw.length).toBe(1)
    expect(inLaw[0].laneDy).toBeGreaterThan(0)
  })

  it('keeps a male child with his siblings regardless of person order', () => {
    const people = [
      person('spouse-dad'),
      person('spouse-mom', { gender: 'Female' }),
      person('child-spouse', {
        father_id: 'spouse-dad',
        mother_id: 'spouse-mom',
        gender: 'Female'
      }),
      person('primary-dad'),
      person('primary-mom', { gender: 'Female' }),
      person('child', { father_id: 'primary-dad', mother_id: 'primary-mom' }),
      person('sibling', { father_id: 'primary-dad', mother_id: 'primary-mom' })
    ]
    const marriages = [
      marriage('m-spouse-parents', 'spouse-dad', 'spouse-mom'),
      marriage('m-primary-parents', 'primary-dad', 'primary-mom'),
      marriage('m-child', 'child-spouse', 'child')
    ]
    const result = buildFamilyTree(people, marriages, new Set())
    const child = result.nodes.find(node => node.id === 'child')
    const sibling = result.nodes.find(node => node.id === 'sibling')
    const inLawLink = result.links.find(link =>
      link.inLaw && link.kidIds.includes('child-spouse')
    )

    expect(child.y).toBe(sibling.y)
    expect(inLawLink).toBeTruthy()
  })

  it('keeps an in-law parent unit beside siblings in its own family tree', () => {
    const people = [
      person('primary-dad'),
      person('primary-mom', { gender: 'Female' }),
      person('grand-dad'),
      person('grand-mom', { gender: 'Female' }),
      person('in-law-dad', { father_id: 'grand-dad', mother_id: 'grand-mom' }),
      person('in-law-mom', { gender: 'Female' }),
      person('sibling', { father_id: 'grand-dad', mother_id: 'grand-mom' }),
      person('claimant', { father_id: 'primary-dad', mother_id: 'primary-mom' }),
      person('claimant-spouse', {
        father_id: 'in-law-dad',
        mother_id: 'in-law-mom',
        gender: 'Female'
      })
    ]
    const marriages = [
      marriage('m-primary', 'primary-dad', 'primary-mom'),
      marriage('m-grand', 'grand-dad', 'grand-mom'),
      marriage('m-in-law', 'in-law-dad', 'in-law-mom'),
      marriage('m-claimant', 'claimant', 'claimant-spouse')
    ]
    const result = buildFamilyTree(people, marriages, new Set())
    const inLawDad = result.nodes.find(node => node.id === 'in-law-dad')
    const sibling = result.nodes.find(node => node.id === 'sibling')
    const inLawLink = result.links.find(link =>
      link.inLaw && link.kidIds.includes('claimant-spouse')
    )

    expect(inLawDad.y).toBe(sibling.y)
    expect(inLawLink).toBeTruthy()
  })

  it('connects parents of the spouse to the spouse card', () => {
    const people = [
      person('dad'),
      person('mom', { gender: 'Female' }),
      person('primary'),
      person('spouse', { father_id: 'dad', mother_id: 'mom', gender: 'Female' })
    ]
    const marriages = [
      marriage('m1', 'dad', 'mom'),
      marriage('m2', 'primary', 'spouse')
    ]
    const r = buildFamilyTree(people, marriages, new Set())
    const family = r.links.find(link =>
      link.type === 'family' && link.kidIds.includes('spouse')
    )
    const spouse = r.nodes.find(node => node.id === 'spouse')

    expect(family.children[0].x).toBe(spouse.x)
    expect(family.kidIds).toEqual(['spouse'])
  })
})
