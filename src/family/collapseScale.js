/**
 * CodeFlower-style collapse growth scale (sub-linear).
 *
 * When a unit's descendants collapse inward, the parent card(s) grow
 * uniformly to absorb them; when expanded again they shrink back to 1.0.
 * Both spouses in a couple share the same scale (father + mother side).
 *
 * Sub-linear (CodeFlower-like): 1 + K * sqrt(count), hard-capped at MAX
 * so a 50-person clan can't cover the canvas.
 */

export const COLLAPSE_SCALE_MAX = 1.6
export const COLLAPSE_SCALE_K = 0.18

export function collapseScale(count) {
  const n = Math.max(0, Math.floor(count || 0))
  if (n <= 0) return 1.0
  return Math.min(1 + COLLAPSE_SCALE_K * Math.sqrt(n), COLLAPSE_SCALE_MAX)
}

/** Count of person-cards hidden under a unit (both spouses count). */
function collapseChildrenFor(unit) {
  return unit.collapseChildren || unit.children || []
}

export function countPersonsInSubtree(unit, visited = new Set()) {
  if (!unit || visited.has(unit)) return 0
  visited.add(unit)
  let n = unit.spouse ? 2 : 1
  for (const child of collapseChildrenFor(unit)) {
    n += countPersonsInSubtree(child, visited)
  }
  return n
}

/**
 * Persons hidden *because of* collapse: 0 when expanded, full subtree
 * (minus the unit's own card(s)) when collapsed. Nested collapsed units
 * are included transitively since the whole subtree is hidden.
 */
export function hiddenDescendantCount(unit) {
  if (!unit.isCollapsed) return 0
  const visited = new Set([unit])
  let n = 0
  for (const child of collapseChildrenFor(unit)) {
    n += countPersonsInSubtree(child, visited)
  }
  return n
}
