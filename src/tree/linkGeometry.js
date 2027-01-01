export function familyBarSpan(parentX, childXs) {
  let min = parentX
  let max = parentX
  for (const x of childXs) {
    min = Math.min(min, x)
    max = Math.max(max, x)
  }
  return max - min > 0.5 ? [min, max] : null
}

export function familyChildDrop(childX, childTop, barY) {
  return { x1: childX, y1: barY, x2: childX, y2: childTop }
}
