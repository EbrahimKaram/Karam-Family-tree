import * as d3 from 'd3'
import { avatarPlaceholder } from '../family/avatarPlaceholder'
import { CARD_NAME_LINE_HEIGHT, personCardLayout } from '../family/personCardLayout'
import { personDisplayName } from '../family/personForm'
import { C } from './palette'

/**
 * Builds the person-card DOM for any selection of node groups (one or many).
 * Shared by the static path, the springy path, and the shrink-out ghosts.
 *
 * Moved verbatim out of FamilyTreeD3.vue — closure inputs (defs, selection,
 * callbacks) are now explicit params so the builder is importable/testable.
 *
 * @param {object} g d3 selection of `g.node` groups with datum {id, person, ...}
 * @param {object} opts
 * @param {object} opts.defs d3 selection of the svg <defs> (clip paths land here)
 * @param {number} opts.NW node width
 * @param {number} opts.hw half width
 * @param {Function|string} opts.genderColor d3 fill accessor for the accent
 * @param {string|null} opts.selectedPersonId id getting the amber ring
 * @param {(collapseId: string) => void} opts.onToggleCollapse
 * @param {(event: Event, datum: object) => void} opts.onOpenMenu
 * @param {boolean} opts.editable
 */
export function buildPersonCard(g, {
  NW, hw, genderColor, defs, selectedPersonId, onToggleCollapse,
  onOpenMenu, editable
}) {
  const layoutFor = d => personCardLayout(d.person)
  const heightFor = d => d.cardHeight || layoutFor(d).height
  const halfHeightFor = d => heightFor(d) / 2

  // card bg
  g.append('rect')
    .attr('class', 'card')
    .attr('x', -hw).attr('y', d => -halfHeightFor(d))
    .attr('width', NW).attr('height', d => heightFor(d))
    .attr('rx', 12).attr('ry', 12)
    .attr('fill', C.cardFill)
    .attr('fill-opacity', 1)
    .attr('stroke', d => d.id === selectedPersonId ? C.selected : C.cardStroke)
    .attr('stroke-width', d => d.id === selectedPersonId ? 2.5 : 1.25)
    .style('filter', 'url(#card-shadow)')

  // gender accent bar across the top of the card
  g.append('rect')
    .attr('x', -hw + 12).attr('y', d => -halfHeightFor(d))
    .attr('width', NW - 24).attr('height', 3.5)
    .attr('rx', 1.75)
    .attr('fill', genderColor)
    .attr('opacity', 0.9)

  // photo circle bg
  g.append('circle')
    .attr('cx', 0).attr('cy', d => -halfHeightFor(d) + 32)
    .attr('r', 21)
    .attr('fill', '#131e35')
    .attr('stroke', genderColor)
    .attr('stroke-width', 1.5)
    .attr('opacity', 0.95)

  // photo image with clip
  g.each(function (d) {
    const gg = d3.select(this)
    const photoY = -halfHeightFor(d) + 32
    const clipId = 'clip-photo-' + d.id.replace(/[^a-zA-Z0-9]/g, '_')

    defs.append('clipPath').attr('class', 'person-clip').attr('id', clipId)
      .append('circle').attr('cx', 0).attr('cy', photoY).attr('r', 19)

    gg.append('image')
      .attr('x', -19).attr('y', photoY - 19)
      .attr('width', 38).attr('height', 38)
      .attr('href', d.person.photo_url || avatarPlaceholder(d.person.gender))
      .attr('clip-path', 'url(#' + clipId + ')')
      .attr('preserveAspectRatio', 'xMidYMid slice')
  })

  const menuButton = g
    .filter(function () { return editable && !this.classList.contains('ghost') })
    .append('g')
    .attr('class', 'card-menu-btn')
    .attr('role', 'button')
    .attr('tabindex', 0)
    .attr('aria-label', d => 'Actions for ' + personName(d))
    .attr('transform', d => 'translate(' + (hw - 17) + ',' + (-halfHeightFor(d) + 17) + ')')

  menuButton.append('circle')
    .attr('r', 10)
    .attr('fill', '#101a30')
    .attr('stroke', '#3b4f7d')
  menuButton.append('text')
    .attr('text-anchor', 'middle')
    .attr('y', 4)
    .attr('font-size', '12px')
    .attr('fill', C.nameAr)
    .attr('pointer-events', 'none')
    .text('\u22ef')
  menuButton.append('title').text(d => 'Open actions for ' + personName(d))
  menuButton
    .on('pointerdown', (event) => {
      event.stopPropagation()
    })
    .on('click', (event, d) => {
      event.stopPropagation()
      onOpenMenu(event, d)
    })
    .on('keydown', (event, d) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      event.stopPropagation()
      onOpenMenu(event, d)
    })

  // English name
  g.append('text')
    .attr('class', 'english-name')
    .attr('text-anchor', 'middle')
    .attr('font-size', '13px')
    .attr('font-weight', '600')
    .attr('fill', C.name)
    .attr('font-family', 'Inter, sans-serif')
    .each(function (d) {
      const layout = layoutFor(d)
      renderLines(
        this,
        layout.english,
        -halfHeightFor(d) + 66
      )
    })

  // Arabic name
  g.append('text')
    .attr('class', 'arabic-name')
    .attr('text-anchor', 'middle')
    .attr('font-size', '12px')
    .attr('fill', C.nameAr)
    .attr('direction', 'rtl')
    .each(function (d) {
      const layout = layoutFor(d)
      renderLines(
        this,
        layout.arabic,
        -halfHeightFor(d) + 84 + Math.max(0, layout.english.length - 1) * CARD_NAME_LINE_HEIGHT
      )
    })

  // Maiden names are optional and only displayed for female records.
  g.filter(d => layoutFor(d).maiden.length > 0)
    .append('text')
    .attr('class', 'maiden-name')
    .attr('text-anchor', 'middle')
    .attr('font-size', '10px')
    .attr('fill', C.nameAr)
    .each(function (d) {
      const layout = layoutFor(d)
      const previousExtraLines = Math.max(0, layout.english.length - 1)
        + Math.max(0, layout.arabic.length - 1)
      renderLines(
        this,
        layout.maiden,
        -halfHeightFor(d) + 99 + previousExtraLines * CARD_NAME_LINE_HEIGHT
      )
    })

  // DOB
  g.append('text')
    .attr('y', d => {
      const layout = layoutFor(d)
      return -halfHeightFor(d)
        + (layout.maiden.length ? 113 : 101)
        + layout.extraLines * CARD_NAME_LINE_HEIGHT
    })
    .attr('text-anchor', 'middle')
    .attr('font-size', '11px')
    .attr('fill', C.dob)
    .text(d => d.person.birthday || '')

  // collapse indicator — only on primary (left) person so it appears centered in the couple gap
  const collapseBtn = g.filter(d => d.hasChildren && d.isPrimary)

  collapseBtn
    .append('circle')
    .attr('class', 'collapse-btn')
    .attr('role', 'button')
    .attr('tabindex', 0)
    .attr('aria-label', d => d.isCollapsed ? 'Expand descendants' : 'Collapse descendants')
    .attr('cx', d => d.collapseIndicatorOffsetX).attr('cy', d => halfHeightFor(d) + 4)
    .attr('r', d => d.isCollapsed && (d.hiddenCount || 0) > 9 ? 11 : 9)
    .attr('fill', d => d.isCollapsed ? C.selected : '#101a30')
    .attr('stroke', d => d.isCollapsed ? C.selected : '#3b4f7d')
    .attr('stroke-width', 1.25)
    .style('cursor', 'pointer')
    .append('title')
    .text(d => {
      if (!d.hasChildren) return ''
      const n = d.hiddenCount || 0
      return d.isCollapsed
        ? (n + ' hidden descendant' + (n === 1 ? '' : 's') + ' — click to expand')
        : 'Click to collapse descendants'
    })

  // re-select the circle for the click handler (title is a child, not a sibling)
  collapseBtn
    .selectAll('circle.collapse-btn')
    .on('pointerdown', (event) => event.stopPropagation())
    .on('click', (event, d) => {
      event.stopPropagation()
      onToggleCollapse(d.collapseId)
    })
    .on('keydown', (event, d) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      event.stopPropagation()
      onToggleCollapse(d.collapseId)
    })

  collapseBtn
    .append('text')
    .attr('x', d => d.collapseIndicatorOffsetX).attr('y', d => halfHeightFor(d) + 8)
    .attr('text-anchor', 'middle')
    .attr('font-size', d => d.isCollapsed && (d.hiddenCount || 0) > 1 ? '9px' : '11px')
    .attr('font-weight', '600')
    .attr('fill', d => d.isCollapsed ? '#241503' : '#a8b6d8')
    .attr('pointer-events', 'none')
    .text(d => {
      if (!d.isCollapsed) return String.fromCharCode(8722)
      const n = d.hiddenCount || 0
      if (n <= 1) return '+'
      return '+' + (n > 99 ? '99+' : n)
    })
}

function personName(d) {
  return personDisplayName(d.person)
}

function renderLines(node, lines, startY) {
  d3.select(node)
    .selectAll('tspan')
    .data(lines)
    .join('tspan')
    .attr('x', 0)
    .attr('y', (_, index) => startY + index * CARD_NAME_LINE_HEIGHT)
    .text(d => d)
}
