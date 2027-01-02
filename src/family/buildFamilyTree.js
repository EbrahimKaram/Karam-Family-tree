/**
 * Transforms flat people[] + marriages[] into positioned nodes and links
 * for D3 rendering with couple-aware layout.
 *
 * CodeFlower-style collapse growth: a collapsed unit absorbs its hidden
 * descendants and its card(s) scale up uniformly (both spouses share the
 * same scale — father and mother side grow together). Expanding shrinks
 * them back to 1.0. Each node carries hiddenCount + collapseScale so the
 * renderer can grow/shrink cards elastically without rebuilding the layout.
 *
 * Supports multiple disconnected family branches and collapse/expand.
 *
  * Dual parents: when both spouses have their own (different) parents, the
  * couple hangs under the male spouse's parent set when possible. This keeps
  * paternal siblings together regardless of database row order. Parent couples
  * with their own ancestry stay in that family tree so siblings remain
  * together; root in-law couples are laid out beside the main tree and aligned
  * like normal parents. Both parent sets connect to the claimant through their
  * own family links.
  */
import { collapseScale, hiddenDescendantCount } from './collapseScale'
import { BASE_CARD_HEIGHT, personCardLayout } from './personCardLayout'
export function buildFamilyTree(people, marriages, collapsedIds = new Set()) {
  if (!people.length) return { nodes: [], links: [], totalWidth: 0, totalHeight: 0 }

  const NODE_W = 160
  const NODE_H = BASE_CARD_HEIGHT
  const COUPLE_GAP = 50
  const LEVEL_H = 200
  const SIBLING_GAP = 50
  const TREE_GAP = 140
  const INLAW_LANE_DY = 22

  const peopleMap = new Map(people.map(p => [p.id, p]))
  const personIndex = new Map(people.map((p, i) => [p.id, i]))

  const marriagesByPerson = new Map()
  marriages.forEach(m => {
    if (!marriagesByPerson.has(m.person_a_id)) marriagesByPerson.set(m.person_a_id, [])
    if (!marriagesByPerson.has(m.person_b_id)) marriagesByPerson.set(m.person_b_id, [])
    marriagesByPerson.get(m.person_a_id).push(m)
    marriagesByPerson.get(m.person_b_id).push(m)
  })

  function coupleKey(a, b) { return [a, b].sort().join(':') }

  // 'c:f:m' for a parent couple, 's:p' for a single parent, null for none
  function parentKey(p) {
    const f = p.father_id && peopleMap.has(p.father_id) ? p.father_id : null
    const m = p.mother_id && peopleMap.has(p.mother_id) ? p.mother_id : null
    if (f && m) return 'c:' + coupleKey(f, m)
    if (f) return 's:' + f
    if (m) return 's:' + m
    return null
  }
  const parentKeyIds = pk => pk.slice(2).split(':')
  // ── Phase 1: form couple units — every person belongs to exactly one ──
  const processed = new Set()
  const units = []
  const personToUnit = new Map()
  for (const p of people) {
    if (processed.has(p.id)) continue
    processed.add(p.id)
    let spouse = null
    let marriage = null
    for (const m of marriagesByPerson.get(p.id) || []) {
      const spId = m.person_a_id === p.id ? m.person_b_id : m.person_a_id
      if (!processed.has(spId) && peopleMap.has(spId)) {
        spouse = peopleMap.get(spId)
        marriage = m
        processed.add(spId)
        break
      }
    }
    const unit = {
      person: p, spouse, marriage,
      children: [], collapseChildren: [], parentUnit: null,
      parentChildId: null,
      inLawUnit: null, inLawChildId: null, claimedAsInLaw: false,
      hasChildren: false, isCollapsed: false, isHidden: false, collapseId: p.id
    }
    units.push(unit)
    personToUnit.set(p.id, unit)
    if (spouse) personToUnit.set(spouse.id, unit)
  }

  // would attaching unit under parentUnit create a cycle? (bad-data guard)
  function createsCycle(unit, parentUnit) {
    let cur = parentUnit
    while (cur) {
      if (cur === unit) return true
      cur = cur.parentUnit
    }
    return false
  }
  function treeRoot(unit) {
    let cur = unit
    while (cur.parentUnit) cur = cur.parentUnit
    return cur
  }
  function unitDepth(unit) {
    let d = 0, cur = unit
    while (cur.parentUnit) { d++; cur = cur.parentUnit }
    return d
  }

  // ── Phase 2: attach each unit under its primary parent unit ──
  for (const unit of units) {
    const pkP = parentKey(unit.person)
    const pkS = unit.spouse ? parentKey(unit.spouse) : null
    const collapseKeys = new Set([pkP, pkS].filter(Boolean))
    for (const collapseKey of collapseKeys) {
      const parentUnit = personToUnit.get(parentKeyIds(collapseKey)[0])
      if (parentUnit && parentUnit !== unit && !parentUnit.collapseChildren.includes(unit)) {
        parentUnit.collapseChildren.push(unit)
      }
    }

    let primaryKey = null
    if (pkP && pkS && pkP !== pkS) {
      const personIsMale = unit.person.gender === 'Male'
      const spouseIsMale = unit.spouse?.gender === 'Male'
      const usePersonParents = personIsMale !== spouseIsMale
        ? personIsMale
        : unit.person.id.localeCompare(unit.spouse.id) <= 0
      primaryKey = usePersonParents ? pkP : pkS
      const inLawKey = primaryKey === pkP ? pkS : pkP
      const inLawUnit = personToUnit.get(parentKeyIds(inLawKey)[0])
      if (inLawUnit && inLawUnit !== unit && !inLawUnit.claimedAsInLaw) {
        inLawUnit.claimedAsInLaw = true
        unit.inLawUnit = inLawUnit
        unit.inLawChildId = primaryKey === pkP ? unit.spouse.id : unit.person.id
      }
    } else {
      primaryKey = pkP || pkS
    }
    if (primaryKey) {
      unit.parentChildId = primaryKey === pkP ? unit.person.id : unit.spouse?.id || unit.person.id
    }
    if (primaryKey) {
      const parentUnit = personToUnit.get(parentKeyIds(primaryKey)[0])
      if (parentUnit && parentUnit !== unit && !createsCycle(unit, parentUnit)) {
        unit.parentUnit = parentUnit
        parentUnit.children.push(unit)
      }
    }
  }
  function connectedChild(unit) {
    return unit.parentChildId ? peopleMap.get(unit.parentChildId) || unit.person : unit.person
  }

  function birthdayValue(unit) {
    const birthday = connectedChild(unit).birthday
    return typeof birthday === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(birthday.trim())
      ? birthday.trim()
      : null
  }

  for (const unit of units) {
    unit.children.sort((a, b) => {
      const aBirthday = birthdayValue(a)
      const bBirthday = birthdayValue(b)
      if (aBirthday && bBirthday) {
        const dateOrder = aBirthday.localeCompare(bBirthday)
        if (dateOrder) return dateOrder
      } else if (aBirthday) {
        return -1
      } else if (bBirthday) {
        return 1
      }
      return personIndex.get(connectedChild(a).id) - personIndex.get(connectedChild(b).id)
    })
  }

  // collapse state (canonical key = primary person's id, shared by spouses)
  for (const unit of units) {
    unit.hasChildren = unit.collapseChildren.length > 0
    unit.isCollapsed = unit.hasChildren && collapsedIds.has(unit.collapseId)
  }

  const hiddenUnits = new Set()
  function hideCollapseDescendants(unit) {
    for (const child of unit.collapseChildren) {
      if (hiddenUnits.has(child)) continue
      hiddenUnits.add(child)
      hideCollapseDescendants(child)
    }
  }
  for (const unit of units) {
    if (unit.isCollapsed) hideCollapseDescendants(unit)
  }
  for (const unit of units) unit.isHidden = hiddenUnits.has(unit)

  const hw = NODE_W / 2
  const hh = NODE_H / 2
  const cardHeightFor = person => personCardLayout(person).height
  const cardHalfHeightFor = (person, scale = 1) => cardHeightFor(person) * scale / 2

  // CodeFlower-style growth: how many person-cards each collapsed unit
  // absorbed, + scale. Identical for both spouses so the father and
  // mother cards grow/shrink together.
  for (const unit of units) {
    unit.hiddenCount = hiddenDescendantCount(unit)
    unit.collapseScale = collapseScale(unit.hiddenCount)
    // half-distance from couple center to each spouse center, grown so
    // scaled cards keep COUPLE_GAP between their inner edges instead of
    // overlapping (see screenshot: s=1.6 cards overlapped at fixed gap)
    unit.halfSep = unit.spouse ? hw * unit.collapseScale + COUPLE_GAP / 2 : 0
  }



  // ── Phase 4 (as a function): layout a given tree order ──
  // ordered: [{ unit, yOff }] — yOff shifts a whole tree vertically (used to
  // align in-law trees one level above their claimant, like normal parents)
  function doLayout(ordered) {
    const widthCache = new Map()
    const nodes = []
    const links = []
    const laidOut = new Set()

    function calcWidth(unit) {
      if (widthCache.has(unit)) return widthCache.get(unit)
      // scaled own width: grown cards reserve their visual extent so
      // neighbours never slide under them
      const s = unit.collapseScale || 1
      const ownWidth = unit.spouse ? (NODE_W * s * 2 + COUPLE_GAP) : NODE_W * s
      let w = ownWidth
      const kids = unit.isCollapsed ? [] : unit.children.filter(child => !child.isHidden)
      if (kids.length) {
        const kidsW = kids.reduce((s, c) => s + calcWidth(c), 0)
          + (kids.length - 1) * SIBLING_GAP
        w = Math.max(w, kidsW)
      }
      widthCache.set(unit, w)
      return w
    }

    function pushNode(id, person, x, y, unit, isPrimary) {
      nodes.push({
        id, person, x, y,
        hasChildren: unit.hasChildren,
        isCollapsed: unit.isCollapsed,
        collapseId: unit.collapseId,
        isPrimary,
        hiddenCount: unit.hiddenCount,
        collapseScale: unit.collapseScale,
        cardHeight: cardHeightFor(person),
        // Badge lives inside the primary card's scaled <g>, so its local
        // x must be pre-divided by s: global = personX + local * s = cx.
        // (Without this the offset overshoots and the badge drifts under
        // the spouse card once the couple grows.)
        collapseIndicatorOffsetX: isPrimary && unit.spouse ? unit.halfSep / (unit.collapseScale || 1) : 0
      })
    }

    function layoutUnit(unit, cx, cy, depth) {
      if (unit.isHidden) return
      if (laidOut.has(unit)) return // bad-data guard: never lay out twice
      laidOut.add(unit)

      if (unit.spouse) {
        const personX = cx - unit.halfSep
        const spouseX = cx + unit.halfSep
        pushNode(unit.person.id, unit.person, personX, cy, unit, true)
        pushNode(unit.spouse.id, unit.spouse, spouseX, cy, unit, false)
        const edge = hw * unit.collapseScale
        links.push({ type: 'marriage', x1: personX + edge, y1: cy, x2: spouseX - edge, y2: cy })
      } else {
        pushNode(unit.person.id, unit.person, cx, cy, unit, true)
      }

      const kids = unit.isCollapsed ? [] : unit.children.filter(child => !child.isHidden)
      if (kids.length) {
        const kidWs = kids.map(k => calcWidth(k))
        const totalW = kidWs.reduce((a, b) => a + b, 0) + (kids.length - 1) * SIBLING_GAP
        let startX = cx - totalW / 2
        // keep the visual gap constant when parent/children are grown:
        // child row drops by the extra half-heights on both sides
        const ps = unit.collapseScale || 1
        const parentHalfHeight = unit.spouse
          ? Math.max(cardHalfHeightFor(unit.person, ps), cardHalfHeightFor(unit.spouse, ps))
          : cardHalfHeightFor(unit.person, ps)
        const maxKidHalfHeight = Math.max(...kids.map(k => {
          const child = k.spouse && k.parentChildId === k.spouse.id ? k.spouse : k.person
          return cardHalfHeightFor(child, k.collapseScale || 1)
        }))
        const childY = cy + LEVEL_H
          + parentHalfHeight - hh
          + maxKidHalfHeight - hh
        const childConnections = []
        const kidIds = []
        kids.forEach((child, i) => {
          const childCx = startX + kidWs[i] / 2
          let childConnectX = childCx
          if (child.spouse) {
            childConnectX = child.parentChildId === child.spouse.id
              ? childCx + child.halfSep
              : childCx - child.halfSep
          }
          const cs = child.collapseScale || 1
          const connectedPerson = child.spouse && child.parentChildId === child.spouse.id
            ? child.spouse
            : child.person
          childConnections.push({
            x: childConnectX,
            y: childY - cardHalfHeightFor(connectedPerson, cs)
          })
          kidIds.push(child.parentChildId || child.person.id)
          layoutUnit(child, childCx, childY, depth + 1)
          startX += kidWs[i] + SIBLING_GAP
        })
        links.push({
          type: 'family',
          parentX: cx,
          parentY: cy + parentHalfHeight,
          coupleY: unit.spouse ? cy : null,
          children: childConnections,
          pId: unit.person.id,
          sId: unit.spouse ? unit.spouse.id : null,
          kidIds
        })
      }
    }

    let globalX = 0
    for (const { unit, yOff } of ordered) {
      const w = calcWidth(unit)
      layoutUnit(unit, globalX + w / 2, yOff, 0)
      globalX += w + TREE_GAP
    }

    return { nodes, links, totalWidth: Math.max(globalX - TREE_GAP, 0) }
  }

  // ── Phase 3: order trees ──
  // Pass 1: provisional layout purely to learn x positions, so each in-law
  // tree can go on the side its child actually sits on (otherwise its
  // connector has to stretch across the main tree and land on top of the
  // other parents' family bar).
  const roots = units.filter(u => !u.isHidden && !u.parentUnit && !u.claimedAsInLaw)
  const inLawTrees = units.filter(u =>
    !u.isHidden && u.claimedAsInLaw && !u.parentUnit
  )
  const pass1 = doLayout([...roots, ...inLawTrees].map(u => ({ unit: u, yOff: 0 })))
  const pass1ById = new Map(pass1.nodes.map(n => [n.id, n]))

  function treeCenterX(rootUnit) {
    let lo = Infinity, hi = -Infinity
    for (const n of pass1.nodes) {
      const un = personToUnit.get(n.id)
      if (un && treeRoot(un) === rootUnit) {
        lo = Math.min(lo, n.x); hi = Math.max(hi, n.x)
      }
    }
    return (lo + hi) / 2
  }

  // inLawUnit -> { side, claimantRoot, yOff }
  const inLawPlacement = new Map()
  function placeInLaw(claimantUnit, inLawUnit) {
    if (
      claimantUnit.isHidden ||
      inLawUnit.isHidden ||
      inLawUnit.parentUnit ||
      inLawPlacement.has(inLawUnit)
    ) return
    const childNode = pass1ById.get(claimantUnit.inLawChildId)
    const claimantRoot = treeRoot(claimantUnit)
    // y-align one level above the claimant, like normal parents; nested
    // in-law-of-in-law chains off its claimant's placed level
    let yOff
    if (claimantUnit.claimedAsInLaw) {
      const cp = inLawPlacement.get(claimantUnit)
      yOff = cp ? cp.yOff - LEVEL_H : -LEVEL_H
    } else {
      yOff = (unitDepth(claimantUnit) - 1) * LEVEL_H
    }
    inLawPlacement.set(inLawUnit, {
      side: childNode && childNode.x < treeCenterX(claimantRoot) ? 'left' : 'right',
      claimantRoot,
      yOff: Math.max(yOff, 0)
    })
  }
  for (const u of units) if (u.inLawUnit && !u.claimedAsInLaw) placeInLaw(u, u.inLawUnit)
  for (const u of units) if (u.inLawUnit && u.claimedAsInLaw) placeInLaw(u, u.inLawUnit)

  // Pass 2: final order — each in-law tree directly beside its main tree,
  // on the side closest to the in-law's child.
  const orderedTrees = []
  const placed = new Set()
  function placeWithInLaws(rootUnit) {
    if (!rootUnit || rootUnit.isHidden || placed.has(rootUnit)) return
    for (const [iu, pl] of inLawPlacement) {
      if (!placed.has(iu) && pl.claimantRoot === rootUnit && pl.side === 'left') placeWithInLaws(iu)
    }
    placed.add(rootUnit)
    const pl = inLawPlacement.get(rootUnit)
    orderedTrees.push({ unit: rootUnit, yOff: pl ? pl.yOff : 0 })
    for (const [iu, pl2] of inLawPlacement) {
      if (!placed.has(iu) && pl2.claimantRoot === rootUnit && pl2.side === 'right') placeWithInLaws(iu)
    }
  }
  for (const r of roots) placeWithInLaws(r)
  for (const iu of inLawTrees) placeWithInLaws(iu) // safety net

  const { nodes, links, totalWidth } = doLayout(orderedTrees)

  // in-law connectors: standard family links from the in-law couple to
  // their child. Emitted after layout so both endpoints exist; the
  // component maps them to live springs like any other family link.
  // Each runs in its own lane (offset below the main bar) so it never
  // sits on top of / overlaps the primary parents' family bar.
  let inLawLane = 0
  for (const u of units) {
    if (!u.inLawUnit) continue
    const inLaw = u.inLawUnit
    const pNode = nodes.find(n => n.id === inLaw.person.id)
    const sNode = inLaw.spouse ? nodes.find(n => n.id === inLaw.spouse.id) : null
    const childNode = nodes.find(n => n.id === u.inLawChildId)
    if (!pNode || !childNode) continue
    const parentX = sNode ? (pNode.x + sNode.x) / 2 : pNode.x
    links.push({
      type: 'family',
      parentX,
      parentY: pNode.y + Math.max(
        cardHalfHeightFor(inLaw.person, pNode.collapseScale || 1),
        inLaw.spouse ? cardHalfHeightFor(inLaw.spouse, pNode.collapseScale || 1) : 0
      ),
      coupleY: sNode ? pNode.y : null,
      children: [{
        x: childNode.x,
        y: childNode.y - childNode.cardHeight * (childNode.collapseScale || 1) / 2
      }],
      pId: inLaw.person.id,
      sId: inLaw.spouse ? inLaw.spouse.id : null,
      kidIds: [u.inLawChildId],
      inLaw: true,
      laneDy: (++inLawLane) * INLAW_LANE_DY
    })
  }

  let totalHeight = 0
  for (const n of nodes) {
    totalHeight = Math.max(
      totalHeight,
      n.y + n.cardHeight * (n.collapseScale || 1) / 2
    )
  }
  totalHeight += LEVEL_H - hh

  return {
    nodes,
    links,
    totalWidth,
    totalHeight,
    nodeWidth: NODE_W,
    nodeHeight: NODE_H
  }
}
