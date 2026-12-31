import * as d3 from 'd3'
import { describe, expect, it, vi } from 'vitest'
import { buildPersonCard } from '../../src/tree/personCard'

function renderPersonCard(person, overrides = {}) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  document.body.appendChild(svg)
  const defs = d3.select(svg).append('defs')
  const selection = d3.select(svg)
    .append('g')
    .datum({
      id: person.id,
      person,
      hasChildren: false,
      isPrimary: false,
      isCollapsed: false,
      collapseId: person.id
    })

  buildPersonCard(selection, {
    NW: 160,
    NH: 120,
    hw: 80,
    hh: 60,
    genderColor: '#a8b6d8',
    defs,
    selectedPersonId: null,
    onToggleCollapse: vi.fn(),
    onOpenMenu: vi.fn(),
    editable: true,
    ...overrides
  })

  return { svg, selection, card: selection.node() }
}

describe('person card', () => {
  it('opens the menu without letting the card drag handler receive the press', () => {
    const onOpenMenu = vi.fn()
    const { svg, card } = renderPersonCard(
      { id: 'p1', first_name: 'Marie', last_name: 'Karam', gender: 'Female' },
      { onOpenMenu }
    )
    const bubbledPointerDown = vi.fn()
    svg.addEventListener('pointerdown', bubbledPointerDown)

    const menuButton = card.querySelector('.card-menu-btn')
    menuButton.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }))
    menuButton.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))

    expect(bubbledPointerDown).not.toHaveBeenCalled()
    expect(onOpenMenu).toHaveBeenCalledTimes(1)
  })

  it('shows a maiden name only on female cards', () => {
    const female = renderPersonCard({
      id: 'p2',
      first_name: 'Marie',
      last_name: 'Karam',
      maiden_name: 'Haddad',
      gender: 'Female'
    })
    const male = renderPersonCard({
      id: 'p3',
      first_name: 'George',
      last_name: 'Karam',
      maiden_name: 'Hidden',
      gender: 'Male'
    })

    expect(female.card.querySelector('.maiden-name')?.textContent).toBe('née Haddad')
    expect(male.card.querySelector('.maiden-name')).toBeNull()
  })
})
