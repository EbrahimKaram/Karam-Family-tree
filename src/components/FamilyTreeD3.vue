<template>
  <div class="tree-container" ref="containerRef">
    <canvas ref="starsRef" class="stars" aria-hidden="true"></canvas>
    <div class="calligraphy-bg" aria-hidden="true">كرم</div>
    <svg ref="svgRef"></svg>
    <div class="hint">Click to select &middot; Right-click for actions &middot; Scroll to zoom</div>

    <div
      v-if="ctx.visible"
      class="context-menu"
      :style="{ top: ctx.y + 'px', left: ctx.x + 'px' }"
      @click.stop
    >
      <button @click="ctxAction('addChild')">Add child</button>
      <button @click="ctxAction('addSpouse')">Add spouse</button>
      <button @click="ctxAction('addParents')">Add parents</button>
      <button @click="ctxAction('toggleCollapse')" v-if="ctx.hasChildren">
        {{ ctx.isCollapsed ? 'Expand' : 'Collapse' }}
      </button>
      <button class="danger" @click="ctxAction('removeMarriage')" v-if="ctx.canRemoveMarriage">Remove marriage</button>
      <button class="danger" @click="ctxAction('delete')">Delete</button>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import * as d3 from 'd3'
import { buildFamilyTree } from '../utils/buildFamilyTree'
import { avatarPlaceholder } from '../utils/avatarPlaceholder'

// Palette — matches the dark observatory theme in styles.css
const C = {
  cardFill: '#0d1628',
  cardStroke: '#2b3a5e',
  cardStrokeHover: '#5aa9ff',
  selected: '#f5a524',
  name: '#eef2ff',
  nameAr: '#a8b6d8',
  dob: '#5f7099',
  male: '#5aa9ff',
  female: '#ff7aa8',
  link: '#46587f',
  marriage: '#fb7185'
}

const props = defineProps({
  data: { type: Object, required: true },
  collapsedIds: { type: Object, default: () => new Set() },
  selectedPersonId: { type: String, default: null },
  recenterKey: { type: Number, default: 0 },
  focusPersonId: { type: String, default: null },
  focusKey: { type: Number, default: 0 }
})

const emit = defineEmits([
  'select-person',
  'add-child',
  'add-spouse',
  'add-parents',
  'delete-person',
  'remove-marriage',
  'toggle-collapse'
])

const containerRef = ref(null)
const svgRef = ref(null)
const starsRef = ref(null)

const ctx = ref({ visible: false, x: 0, y: 0, personId: null, collapseId: null, hasChildren: false, isCollapsed: false, canRemoveMarriage: false, singleMarriageId: null })

function closeCtx() { ctx.value.visible = false }

function onKeyDown(e) { if (e.key === 'Escape') closeCtx() }

function ctxAction(action) {
  const id = ctx.value.personId
  closeCtx()
  if (!id) return
  if (action === 'addChild') emit('add-child', id)
  else if (action === 'addSpouse') emit('add-spouse', id)
  else if (action === 'addParents') emit('add-parents', id)
  else if (action === 'toggleCollapse') emit('toggle-collapse', ctx.value.collapseId || id)
  else if (action === 'removeMarriage') {
    if (ctx.value.singleMarriageId && confirm('Remove this marriage? The children will stay linked to their parents.')) {
      emit('remove-marriage', ctx.value.singleMarriageId)
    }
  }
  else if (action === 'delete') {
    if (confirm('Delete this person?')) emit('delete-person', id)
  }
}

let svg, defs, zoomG, zoomBehavior
let isFirstRender = true
let lastNodes = []

// ── ambient backdrop: starfield + drifting incense smoke ────────────
// Warm-tinted smoke banks drift upward with a slow sway, plus thin
// incense wisps rising from below. Rendered on the background canvas
// behind the tree so it always feels alive.
let smokeRAF = 0
let starLayer = null
let puffs = []
let wisps = []
let bgW = 0
let bgH = 0

const TINT = '206,178,142' // warm incense tint

function buildStarLayer(w, h) {
  const c = document.createElement('canvas')
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  c.width = Math.floor(w * dpr)
  c.height = Math.floor(h * dpr)
  const g = c.getContext('2d')
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  const count = Math.floor((w * h) / 11000)
  const tints = ['255,255,255', '255,255,255', '255,255,255', '154,184,255', '245,200,140']
  for (let i = 0; i < count; i++) {
    const x = Math.random() * w
    const y = Math.random() * h
    const r = Math.random() * 1.3 + 0.25
    const a = Math.random() * 0.55 + 0.1
    const t = tints[(Math.random() * tints.length) | 0]
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fillStyle = 'rgba(' + t + ',' + a.toFixed(2) + ')'
    g.fill()
  }
  return c
}

function seedSmoke(w, h) {
  puffs = []
  const n = Math.max(10, Math.floor(w / 110))
  for (let i = 0; i < n; i++) {
    puffs.push({
      bx: Math.random() * w,
      y: Math.random() * h,
      r: 130 + Math.random() * 230,
      speed: 0.12 + Math.random() * 0.3,
      swayAmp: 24 + Math.random() * 46,
      swayFreq: 0.00012 + Math.random() * 0.00025,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.028 + Math.random() * 0.05
    })
  }
  wisps = []
  for (let i = 0; i < 3; i++) {
    wisps.push({
      bx: w * (0.2 + 0.3 * i) + Math.random() * 60,
      phase: Math.random() * Math.PI * 2
    })
  }
}

function paintBackground(t) {
  const canvas = starsRef.value
  if (!canvas) return
  const g = canvas.getContext('2d')
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, bgW, bgH)
  if (starLayer) g.drawImage(starLayer, 0, 0, bgW, bgH)

  // drifting smoke banks
  for (const p of puffs) {
    p.y -= p.speed
    if (p.y < -p.r) {
      p.y = bgH + p.r
      p.bx = Math.random() * bgW
    }
    const x = p.bx + Math.sin(t * p.swayFreq + p.phase) * p.swayAmp
    const grad = g.createRadialGradient(x, p.y, 0, x, p.y, p.r)
    grad.addColorStop(0, 'rgba(' + TINT + ',' + p.alpha.toFixed(3) + ')')
    grad.addColorStop(1, 'rgba(' + TINT + ',0)')
    g.fillStyle = grad
    g.beginPath()
    g.arc(x, p.y, p.r, 0, Math.PI * 2)
    g.fill()
  }

  // thin incense wisps curling upward
  for (const wsp of wisps) {
    for (let yy = bgH + 40; yy > -40; yy -= 26) {
      const rise = (bgH + 40 - yy) / (bgH + 80) // 0 at bottom → 1 at top
      const wob = Math.sin(yy * 0.008 + t * 0.00045 + wsp.phase + rise * 3) * (14 + rise * 46)
      const x = wsp.bx + wob
      const r = 7 + rise * 20
      const a = 0.05 * (1 - rise) + 0.008
      const grad = g.createRadialGradient(x, yy, 0, x, yy, r)
      grad.addColorStop(0, 'rgba(' + TINT + ',' + a.toFixed(3) + ')')
      grad.addColorStop(1, 'rgba(' + TINT + ',0)')
      g.fillStyle = grad
      g.beginPath()
      g.arc(x, yy, r, 0, Math.PI * 2)
      g.fill()
    }
  }

  smokeRAF = requestAnimationFrame(paintBackground)
}

function initBackground() {
  const canvas = starsRef.value
  const box = containerRef.value
  if (!canvas || !box) return
  cancelAnimationFrame(smokeRAF)
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  bgW = box.clientWidth
  bgH = box.clientHeight
  if (!bgW || !bgH) return
  canvas.width = Math.floor(bgW * dpr)
  canvas.height = Math.floor(bgH * dpr)
  starLayer = buildStarLayer(bgW, bgH)
  seedSmoke(bgW, bgH)
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  paintBackground(0)
  if (reduceMotion) {
    cancelAnimationFrame(smokeRAF)
  }
}

function onResize() {
  initBackground()
}

// ── camera ──────────────────────────────────────────────────────────
function centerTree() {
  if (!zoomG || !svgRef.value) return
  requestAnimationFrame(() => {
    const bbox = zoomG.node().getBBox()
    const vw = svgRef.value.clientWidth
    const vh = svgRef.value.clientHeight
    if (!vw || !vh || !bbox.width || !bbox.height) return
    const scale = Math.min(vw / (bbox.width + 120), vh / (bbox.height + 120), 1)
    const tx = vw / 2 - (bbox.x + bbox.width / 2) * scale
    const ty = vh / 2 - (bbox.y + bbox.height / 2) * scale
    svg.call(zoomBehavior.transform, d3.zoomIdentity.translate(tx, ty).scale(scale))
  })
}

function focusPerson(id) {
  if (!svg || !zoomBehavior || !svgRef.value || !id) return
  const n = lastNodes.find(n => n.id === id)
  if (!n) return
  const vw = svgRef.value.clientWidth
  const vh = svgRef.value.clientHeight
  const k = Math.max(d3.zoomTransform(svg.node()).k, 1)
  svg.transition()
    .duration(700)
    .ease(d3.easeCubicOut)
    .call(
      zoomBehavior.transform,
      d3.zoomIdentity.translate(vw / 2 - n.x * k, vh / 2 - n.y * k).scale(k)
    )
}

function addShadowFilter(defsEl) {
  const f = defsEl.append('filter').attr('id', 'card-shadow')
    .attr('x', '-40%').attr('y', '-40%').attr('width', '180%').attr('height', '180%')
  f.append('feDropShadow')
    .attr('dx', 0).attr('dy', 6)
    .attr('stdDeviation', 10)
    .attr('flood-color', '#000000')
    .attr('flood-opacity', 0.55)
}

onMounted(() => {
  svg = d3.select(svgRef.value).attr('width', '100%').attr('height', '100%')
  defs = svg.append('defs')
  addShadowFilter(defs)
  zoomG = svg.append('g')
  zoomBehavior = d3.zoom().scaleExtent([0.1, 4]).on('zoom', e => zoomG.attr('transform', e.transform))
  svg.call(zoomBehavior)
  svg.on('contextmenu', e => e.preventDefault())
  window.addEventListener('click', closeCtx)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('resize', onResize)
  initBackground()
  render()
})

onBeforeUnmount(() => {
  cancelAnimationFrame(smokeRAF)
  window.removeEventListener('click', closeCtx)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('resize', onResize)
})

watch(() => props.data, render, { deep: true })
watch(() => props.collapsedIds, render, { deep: true })
watch(() => props.selectedPersonId, render)
watch(() => props.recenterKey, (val, old) => { if (val !== old) { render(); centerTree() } })
watch(() => props.focusKey, (val, old) => {
  if (val !== old && props.focusPersonId) focusPerson(props.focusPersonId)
})

function render() {
  if (!zoomG) return
  zoomG.selectAll('*').remove()
  defs.selectAll('.person-clip').remove()

  const { nodes, links, nodeWidth: NW, nodeHeight: NH } = buildFamilyTree(
    props.data.people,
    props.data.marriages,
    props.collapsedIds
  )

  lastNodes = nodes
  if (!nodes.length) return

  const hw = NW / 2
  const hh = NH / 2
  const genderColor = d => d.person.gender === 'Female' ? C.female : C.male

  // draw links
  const linkG = zoomG.append('g').attr('class', 'links-layer')
  links.forEach(link => {
    if (link.type === 'marriage') {
      linkG.append('line')
        .attr('x1', link.x1).attr('y1', link.y1)
        .attr('x2', link.x2).attr('y2', link.y2)
        .attr('stroke', C.marriage).attr('stroke-width', 2.5)
        .attr('stroke-dasharray', '7,4')
        .attr('opacity', 0.9)
    } else if (link.type === 'family') {
      const { parentX, parentY, coupleY, children } = link
      const xs = children.map(c => c.x)
      const minX = Math.min(...xs)
      const maxX = Math.max(...xs)
      const midY = parentY + (children[0].y - parentY) / 2

      // if couple: draw connector from couple midpoint down through the card gap
      if (coupleY != null) {
        linkG.append('line')
          .attr('x1', parentX).attr('y1', coupleY)
          .attr('x2', parentX).attr('y2', parentY)
          .attr('stroke', C.link).attr('stroke-width', 2).attr('opacity', 0.85)
      }

      // vertical trunk from card bottom to midY
      linkG.append('line')
        .attr('x1', parentX).attr('y1', parentY)
        .attr('x2', parentX).attr('y2', midY)
        .attr('stroke', C.link).attr('stroke-width', 2).attr('opacity', 0.85)

      // horizontal bar spanning all children
      if (children.length > 1) {
        linkG.append('line')
          .attr('x1', minX).attr('y1', midY)
          .attr('x2', maxX).attr('y2', midY)
          .attr('stroke', C.link).attr('stroke-width', 2).attr('opacity', 0.85)
      }

      // vertical drop per child
      children.forEach(child => {
        linkG.append('line')
          .attr('x1', child.x).attr('y1', midY)
          .attr('x2', child.x).attr('y2', child.y)
          .attr('stroke', C.link).attr('stroke-width', 2).attr('opacity', 0.85)
      })
    }
  })

  // draw nodes
  const nodeG = zoomG.append('g').attr('class', 'nodes-layer')
  const groups = nodeG.selectAll('g.node')
    .data(nodes, d => d.id)
    .enter()
    .append('g')
    .attr('class', d => 'node' + (d.id === props.selectedPersonId ? ' selected' : ''))
    .attr('transform', d => 'translate(' + d.x + ',' + d.y + ')')
    .style('cursor', 'pointer')
    .on('click', (event, d) => {
      event.stopPropagation()
      emit('select-person', d.person)
    })
    .on('contextmenu', (event, d) => {
      event.preventDefault()
      event.stopPropagation()
      const rect = containerRef.value.getBoundingClientRect()
      const personMarriages = (props.data.marriages || []).filter(
        m => m.person_a_id === d.id || m.person_b_id === d.id
      )
      ctx.value = {
        visible: true,
        x: event.clientX - rect.left + 4,
        y: event.clientY - rect.top + 4,
        personId: d.id,
        collapseId: d.collapseId,
        hasChildren: d.hasChildren,
        isCollapsed: d.isCollapsed,
        // Shortcut only when unambiguous; multiple marriages are managed
        // from the sidebar list.
        canRemoveMarriage: personMarriages.length === 1,
        singleMarriageId: personMarriages.length === 1 ? personMarriages[0].id : null
      }
    })

  // card bg
  groups.append('rect')
    .attr('class', 'card')
    .attr('x', -hw).attr('y', -hh)
    .attr('width', NW).attr('height', NH)
    .attr('rx', 12).attr('ry', 12)
    .attr('fill', C.cardFill)
    .attr('fill-opacity', 0.96)
    .attr('stroke', d => d.id === props.selectedPersonId ? C.selected : C.cardStroke)
    .attr('stroke-width', d => d.id === props.selectedPersonId ? 2.5 : 1.25)
    .style('filter', 'url(#card-shadow)')

  // gender accent bar across the top of the card
  groups.append('rect')
    .attr('x', -hw + 12).attr('y', -hh)
    .attr('width', NW - 24).attr('height', 3.5)
    .attr('rx', 1.75)
    .attr('fill', genderColor)
    .attr('opacity', 0.9)

  // photo circle bg
  groups.append('circle')
    .attr('cx', 0).attr('cy', -hh + 32)
    .attr('r', 21)
    .attr('fill', '#131e35')
    .attr('stroke', genderColor)
    .attr('stroke-width', 1.5)
    .attr('opacity', 0.95)

  // photo image with clip
  groups.each(function (d) {
    const g = d3.select(this)
    const photoY = -hh + 32
    const clipId = 'clip-photo-' + d.id.replace(/[^a-zA-Z0-9]/g, '_')

    defs.append('clipPath').attr('class', 'person-clip').attr('id', clipId)
      .append('circle').attr('cx', 0).attr('cy', photoY).attr('r', 19)

    g.append('image')
      .attr('x', -19).attr('y', photoY - 19)
      .attr('width', 38).attr('height', 38)
      .attr('href', d.person.photo_url || avatarPlaceholder(d.person.gender))
      .attr('clip-path', 'url(#' + clipId + ')')
      .attr('preserveAspectRatio', 'xMidYMid slice')
  })

  // English name
  groups.append('text')
    .attr('y', -hh + 66)
    .attr('text-anchor', 'middle')
    .attr('font-size', '13px')
    .attr('font-weight', '600')
    .attr('fill', C.name)
    .attr('font-family', 'Inter, sans-serif')
    .text(d => {
      const name = ((d.person.first_name || '') + ' ' + (d.person.last_name || '')).trim() || 'Unnamed'
      return name.length > 18 ? name.slice(0, 17) + '…' : name
    })

  // Arabic name
  groups.append('text')
    .attr('y', -hh + 84)
    .attr('text-anchor', 'middle')
    .attr('font-size', '12px')
    .attr('fill', C.nameAr)
    .attr('direction', 'rtl')
    .text(d => {
      const name = ((d.person.first_name_ar || '') + ' ' + (d.person.last_name_ar || '')).trim()
      return name.length > 20 ? name.slice(0, 19) + '…' : name
    })

  // DOB
  groups.append('text')
    .attr('y', -hh + 101)
    .attr('text-anchor', 'middle')
    .attr('font-size', '11px')
    .attr('fill', C.dob)
    .text(d => d.person.birthday || '')

  // collapse indicator — only on primary (left) person so it appears centered in the couple gap
  const collapseBtn = groups.filter(d => d.hasChildren && d.isPrimary)

  collapseBtn
    .append('circle')
    .attr('cx', d => d.collapseIndicatorOffsetX).attr('cy', hh + 4)
    .attr('r', 9)
    .attr('fill', d => d.isCollapsed ? C.selected : '#101a30')
    .attr('stroke', d => d.isCollapsed ? C.selected : '#3b4f7d')
    .attr('stroke-width', 1.25)
    .style('cursor', 'pointer')
    .on('click', (event, d) => {
      event.stopPropagation()
      emit('toggle-collapse', d.collapseId)
    })

  collapseBtn
    .append('text')
    .attr('x', d => d.collapseIndicatorOffsetX).attr('y', hh + 8)
    .attr('text-anchor', 'middle')
    .attr('font-size', '11px')
    .attr('font-weight', '600')
    .attr('fill', d => d.isCollapsed ? '#241503' : '#a8b6d8')
    .attr('pointer-events', 'none')
    .text(d => d.isCollapsed ? '+' : String.fromCharCode(8722))

  // center on first render
  if (isFirstRender && nodes.length) {
    isFirstRender = false
    centerTree()
  }
}
</script>

<style scoped>
.tree-container {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background:
    radial-gradient(1200px 700px at 72% -10%, rgba(64, 100, 220, 0.16), transparent 60%),
    radial-gradient(900px 620px at 12% 112%, rgba(245, 165, 36, 0.07), transparent 60%),
    radial-gradient(700px 500px at 50% 55%, rgba(30, 48, 96, 0.12), transparent 65%),
    #04060c;
}
.stars {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
/* Giant "كرم" calligraphy watermark, barely there — parchment soul */
.calligraphy-bg {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-arabic);
  font-size: min(58vmin, 560px);
  line-height: 1;
  color: rgba(222, 164, 90, 0.055);
  text-shadow: 0 0 120px rgba(222, 164, 90, 0.08);
  pointer-events: none;
  user-select: none;
  animation: calligraphy-breathe 14s ease-in-out infinite;
}
@keyframes calligraphy-breathe {
  0%, 100% { transform: translateY(0) scale(1); opacity: 0.85; }
  50% { transform: translateY(-14px) scale(1.015); opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .calligraphy-bg { animation: none; }
}
.tree-container svg {
  display: block;
  position: relative;
  z-index: 1;
}
.hint {
  position: absolute;
  top: 12px;
  left: 12px;
  font-size: 12px;
  color: var(--ink2);
  background: rgba(10, 17, 32, 0.82);
  backdrop-filter: blur(8px);
  border: 1px solid var(--line-soft);
  border-radius: 8px;
  padding: 6px 11px;
  pointer-events: none;
  z-index: 5;
}
.context-menu {
  position: absolute;
  background: rgba(10, 17, 32, 0.97);
  backdrop-filter: blur(12px);
  border: 1px solid var(--line);
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.6);
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  z-index: 100;
  min-width: 150px;
  overflow: hidden;
  padding: 5px;
}
.context-menu button {
  background: none;
  border: none;
  padding: 9px 12px;
  text-align: left;
  cursor: pointer;
  font-size: 13px;
  font-family: inherit;
  color: var(--ink);
  border-radius: 6px;
}
.context-menu button:hover { background: rgba(90, 169, 255, 0.12); }
.context-menu button.danger { color: var(--rose); }
.context-menu button.danger:hover { background: rgba(251, 113, 133, 0.12); }
</style>

<style>
/* Unscoped: D3 creates these nodes outside Vue's scoped-CSS reach */
.nodes-layer .node {
  transition: filter 0.18s ease;
}
.nodes-layer .node:hover .card {
  stroke: #5aa9ff;
}
.nodes-layer .node.selected {
  filter: drop-shadow(0 0 14px rgba(245, 165, 36, 0.45));
}
.nodes-layer .node text {
  user-select: none;
  pointer-events: none;
}
</style>
