/**
 * Transforms flat people[] + marriages[] into positioned nodes and links
 * for D3 rendering with couple-aware layout.
 *
 * Supports multiple disconnected family branches and collapse/expand.
 *
 * @param {Array} people   – flat array of person objects
 * @param {Array} marriages – flat array of marriage objects
 * @param {Set}   collapsedIds – set of person IDs whose subtrees are collapsed
 * @returns {{ nodes: Array, links: Array, totalWidth: number, totalHeight: number }}
 */
export function buildFamilyTree(people, marriages, collapsedIds = new Set()) {
  if (!people.length) return { nodes: [], links: [], totalWidth: 0, totalHeight: 0 }

  // ── constants ──
  const NODE_W = 160
  const NODE_H = 120
  const COUPLE_GAP = 50
  const LEVEL_H = 200
  const SIBLING_GAP = 50
  const TREE_GAP = 140

  // ── lookups ──
  const peopleMap = new Map(people.map(p => [p.id, p]))

  const marriagesByPerson = new Map()
  marriages.forEach(m => {
    if (!marriagesByPerson.has(m.person_a_id)) marriagesByPerson.set(m.person_a_id, [])
    if (!marriagesByPerson.has(m.person_b_id)) marriagesByPerson.set(m.person_b_id, [])
    marriagesByPerson.get(m.person_a_id).push(m)
    marriagesByPerson.get(m.person_b_id).push(m)
  })

  function coupleKey(a, b) { return [a, b].sort().join(':') }

  // children grouped by couple
  const childrenByCouple = new Map()
  // children with only one known parent
  const childrenBySingle = new Map()

  people.forEach(p => {
    const hasF = p.father_id && peopleMap.has(p.father_id)
    const hasM = p.mother_id && peopleMap.has(p.mother_id)
    if (hasF && hasM) {
      const key = coupleKey(p.father_id, p.mother_id)
      if (!childrenByCouple.has(key)) childrenByCouple.set(key, [])
      childrenByCouple.get(key).push(p.id)
      // Fallback: also reachable under each single parent. If the parents'
      // marriage is removed (divorce), the child still renders under the
      // first-laid-out parent instead of vanishing. Dedupe + the `processed`
      // set in buildUnit keep this from double-rendering while married.
      for (const par of [p.father_id, p.mother_id]) {
        if (!childrenBySingle.has(par)) childrenBySingle.set(par, [])
        childrenBySingle.get(par).push(p.id)
      }
    } else if (hasF) {
      if (!childrenBySingle.has(p.father_id)) childrenBySingle.set(p.father_id, [])
      childrenBySingle.get(p.father_id).push(p.id)
    } else if (hasM) {
      if (!childrenBySingle.has(p.mother_id)) childrenBySingle.set(p.mother_id, [])
      childrenBySingle.get(p.mother_id).push(p.id)
    }
  })

  // ── build recursive family-unit tree ──
  const processed = new Set()

  function buildUnit(personId) {
    if (processed.has(personId)) return null
    processed.add(personId)

    const person = peopleMap.get(personId)
    if (!person) return null

    // find first un-processed spouse
    let spouse = null
    let marriage = null
    const ms = marriagesByPerson.get(personId) || []
    for (const m of ms) {
      const spId = m.person_a_id === personId ? m.person_b_id : m.person_a_id
      if (!processed.has(spId) && peopleMap.has(spId)) {
        spouse = peopleMap.get(spId)
        marriage = m
        processed.add(spId)
        break
      }
    }

    // gather children IDs
    let childIds = []
    if (spouse) {
      childIds = [...(childrenByCouple.get(coupleKey(personId, spouse.id)) || [])]
    }
    const singleKids = childrenBySingle.get(personId) || []
    if (spouse) {
      const spSingleKids = childrenBySingle.get(spouse.id) || []
      childIds = [...new Set([...childIds, ...singleKids, ...spSingleKids])]
    } else {
      childIds = [...new Set([...childIds, ...singleKids])]
    }

    const hasChildren = childIds.length > 0
    // Always use the primary person's ID as the canonical collapse key so that
    // clicking either spouse's button affects the same toggle.
    const collapseId = personId
    const isCollapsed = hasChildren && collapsedIds.has(collapseId)

    let children
    if (isCollapsed) {
      // Still traverse children so all descendants are marked as processed.
      // Without this, unparented spouses (e.g. Nadia) would re-surface as
      // root nodes and drag the collapsed subtree back onto the canvas.
      childIds.forEach(cid => buildUnit(cid))
      children = []
    } else {
      children = childIds.map(cid => buildUnit(cid)).filter(Boolean)
    }

    return { person, spouse, marriage, children, hasChildren, isCollapsed, collapseId }
  }

  // roots = people whose parents are not in the dataset
  const rootPeople = people.filter(p => {
    const hasFather = p.father_id && peopleMap.has(p.father_id)
    const hasMother = p.mother_id && peopleMap.has(p.mother_id)
    return !hasFather && !hasMother
  })

  const familyTrees = []
  rootPeople.forEach(p => {
    if (!processed.has(p.id)) {
      const unit = buildUnit(p.id)
      if (unit) familyTrees.push(unit)
    }
  })

  // ── width calculation (memoised) ──
  const widthCache = new Map()
  function calcWidth(unit) {
    if (widthCache.has(unit)) return widthCache.get(unit)
    const ownWidth = unit.spouse ? (NODE_W * 2 + COUPLE_GAP) : NODE_W
    if (!unit.children.length) { widthCache.set(unit, ownWidth); return ownWidth }
    const childrenW = unit.children.reduce((s, c) => s + calcWidth(c), 0)
      + (unit.children.length - 1) * SIBLING_GAP
    const w = Math.max(ownWidth, childrenW)
    widthCache.set(unit, w)
    return w
  }

  // ── position nodes + build links ──
  const nodes = []
  const links = []
  let maxDepth = 0

  function layoutUnit(unit, cx, cy) {
    const depth = cy / LEVEL_H
    if (depth > maxDepth) maxDepth = depth

    if (unit.spouse) {
      const personX = cx - NODE_W / 2 - COUPLE_GAP / 2
      const spouseX = cx + NODE_W / 2 + COUPLE_GAP / 2

      nodes.push({ id: unit.person.id, person: unit.person, x: personX, y: cy, hasChildren: unit.hasChildren, isCollapsed: unit.isCollapsed, collapseId: unit.collapseId, isPrimary: true, collapseIndicatorOffsetX: NODE_W / 2 + COUPLE_GAP / 2 })
      nodes.push({ id: unit.spouse.id, person: unit.spouse, x: spouseX, y: cy, hasChildren: unit.hasChildren, isCollapsed: unit.isCollapsed, collapseId: unit.collapseId, isPrimary: false, collapseIndicatorOffsetX: 0 })

      // marriage connector (from right edge of person to left edge of spouse)
      links.push({
        type: 'marriage',
        x1: personX + NODE_W / 2,
        y1: cy,
        x2: spouseX - NODE_W / 2,
        y2: cy
      })
    } else {
      nodes.push({ id: unit.person.id, person: unit.person, x: cx, y: cy, hasChildren: unit.hasChildren, isCollapsed: unit.isCollapsed, collapseId: unit.collapseId, isPrimary: true, collapseIndicatorOffsetX: 0 })
    }

    if (unit.children.length) {
      const childWidths = unit.children.map(c => calcWidth(c))
      const totalW = childWidths.reduce((a, b) => a + b, 0) + (unit.children.length - 1) * SIBLING_GAP
      let startX = cx - totalW / 2
      const childY = cy + LEVEL_H
      const childConnections = []

      unit.children.forEach((child, i) => {
        const childCx = startX + childWidths[i] / 2
        // Connect to the primary person's card top (left card if married, center if single)
        // so married children line up with their siblings rather than landing in the couple gap
        const childConnectX = child.spouse ? (childCx - NODE_W / 2 - COUPLE_GAP / 2) : childCx
        childConnections.push({ x: childConnectX, y: childY - NODE_H / 2 })
        layoutUnit(child, childCx, childY)
        startX += childWidths[i] + SIBLING_GAP
      })

      links.push({
        type: 'family',
        // trunk originates from couple midpoint (cx) or single person center
        parentX: cx,
        parentY: cy + NODE_H / 2,
        // used to draw connector from marriage line down through the card gap
        coupleY: unit.spouse ? cy : null,
        children: childConnections
      })
    }
  }

  let globalX = 0
  familyTrees.forEach(tree => {
    const w = calcWidth(tree)
    layoutUnit(tree, globalX + w / 2, 0)
    globalX += w + TREE_GAP
  })

  return {
    nodes,
    links,
    totalWidth: Math.max(globalX - TREE_GAP, 0),
    totalHeight: (maxDepth + 1) * LEVEL_H,
    nodeWidth: NODE_W,
    nodeHeight: NODE_H
  }
}
