<template>
  <div class="tree-container" ref="containerRef">
    <canvas ref="starsRef" class="stars" aria-hidden="true"></canvas>
    <div class="calligraphy-bg" aria-hidden="true">كرم</div>
    <svg ref="svgRef"></svg>
    <div class="hint">Drag a card to play &middot; Click to select &middot; Right-click for actions &middot; Scroll to zoom</div>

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

// ── person card builder ─────────────────────────────────────────────
// Builds the card DOM for any selection of node groups (one or many).
// Shared by the static path, the springy path, and the shrink-out ghosts.
function buildPersonCard(g, NW, NH, hw, hh, genderColor) {
  // card bg
  g.append('rect')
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
  g.append('rect')
    .attr('x', -hw + 12).attr('y', -hh)
    .attr('width', NW - 24).attr('height', 3.5)
    .attr('rx', 1.75)
    .attr('fill', genderColor)
    .attr('opacity', 0.9)

  // photo circle bg
  g.append('circle')
    .attr('cx', 0).attr('cy', -hh + 32)
    .attr('r', 21)
    .attr('fill', '#131e35')
    .attr('stroke', genderColor)
    .attr('stroke-width', 1.5)
    .attr('opacity', 0.95)

  // photo image with clip
  g.each(function (d) {
    const gg = d3.select(this)
    const photoY = -hh + 32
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

  // English name
  g.append('text')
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
  g.append('text')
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
  g.append('text')
    .attr('y', -hh + 101)
    .attr('text-anchor', 'middle')
    .attr('font-size', '11px')
    .attr('fill', C.dob)
    .text(d => d.person.birthday || '')

  // collapse indicator — only on primary (left) person so it appears centered in the couple gap
  const collapseBtn = g.filter(d => d.hasChildren && d.isPrimary)

  collapseBtn
    .append('circle')
    .attr('class', 'collapse-btn')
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
}

// ── CodeFlower-style spring physics ─────────────────────────────────
// Every card rides on an under-damped spring toward its layout target,
// so expanding / collapsing / searching settles with a soft elastic
// wobble instead of snapping. Each card also carries a scale spring:
// newly revealed members bloom in (the bubble grows), removed ones
// shrink out as ghosts, and dragging a card tugs its neighbours
// through the link adjacency. A single rAF loop drives it all and
// sleeps once everything has settled.
const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const springs = new Map() // id -> {x,y,vx,vy,tx,ty,hx,hy,s,vs,ts,hold,dead,el,d}
const ghosts = new Map()  // id -> spring of a removed node, shrinking out
let liveLinks = []        // link descriptors referencing node ids
let linkDraws = []        // { L, segs: [{el, kind, kid}] } live SVG segments
let adj = new Map()       // id -> Set of neighbour ids, for drag tugging
let linkHW = 80
let linkHH = 60
let tickRAF = 0
let dragD = null
let dragMoved = false
let dragSX = 0
let dragSY = 0

// ── single vs double click ────────────────────────────────────────────
// A double-click fires two single-click selects before the dblclick event,
// which popped the edit panel on every expand/collapse. So single-click
// select is delayed; a dblclick cancels the pending select.
let pendingSelectTimer = 0
function scheduleSelect(person) {
  cancelPendingSelect()
  pendingSelectTimer = setTimeout(() => {
    pendingSelectTimer = 0
    emit('select-person', person)
  }, 260)
}
function cancelPendingSelect() {
  if (pendingSelectTimer) { clearTimeout(pendingSelectTimer); pendingSelectTimer = 0 }
}

function applyTransform(sp) {
  if (!sp.el) return
  const sc = Math.max(0.001, sp.s)
  sp.el.setAttribute('transform', 'translate(' + sp.x.toFixed(1) + ',' + sp.y.toFixed(1) + ') scale(' + sc.toFixed(3) + ')')
  if (sp.dead) sp.el.setAttribute('opacity', Math.max(0, Math.min(1, sp.s)).toFixed(2))
}

function wakeTick() {
  if (REDUCED || tickRAF) return
  tickRAF = requestAnimationFrame(tickSprings)
}

function tickSprings() {
  tickRAF = 0
  let alive = false
  for (const [id, sp] of springs) {
    if (sp.hold > 0) { sp.hold--; alive = true; continue }
    // position spring: slightly under-damped for an elastic settle
    sp.vx = (sp.vx + (sp.tx - sp.x) * 0.085) * 0.80
    sp.vy = (sp.vy + (sp.ty - sp.y) * 0.085) * 0.80
    sp.x += sp.vx
    sp.y += sp.vy
    // scale spring: bouncier, so blooms pop
    sp.vs = (sp.vs + (sp.ts - sp.s) * 0.12) * 0.75
    sp.s += sp.vs
    if (sp.dead) {
      if (sp.s < 0.03) {
        if (sp.el) sp.el.remove()
        springs.delete(id)
        ghosts.delete(id)
        continue
      }
      alive = true
    } else {
      const qx = Math.abs(sp.tx - sp.x) < 0.15 && Math.abs(sp.vx) < 0.05
      const qy = Math.abs(sp.ty - sp.y) < 0.15 && Math.abs(sp.vy) < 0.05
      const qs = Math.abs(sp.ts - sp.s) < 0.004 && Math.abs(sp.vs) < 0.004
      if (qx && qy && qs) {
        sp.x = sp.tx; sp.y = sp.ty; sp.s = sp.ts
        sp.vx = sp.vy = sp.vs = 0
      } else alive = true
    }
    applyTransform(sp)
  }
  updateLinks()
  if (alive || dragD) tickRAF = requestAnimationFrame(tickSprings)
}

const lerp = (a, b, t) => a + (b - a) * t
// eases a 0..1 blend toward its target; snaps when close so the rAF loop sleeps
function easeBlend(v, target) {
  const nv = v + (target - v) * 0.25
  return Math.abs(nv - target) < 0.02 ? target : nv
}

function updateLinks() {
  const hw = linkHW
  const hh = linkHH
  const dragged = dragD ? dragD.id : null
  for (const draw of linkDraws) {
    const L = draw.L
    if (L.type === 'marriage') {
      const a = springs.get(L.a)
      const b = springs.get(L.b)
      if (!a || !b || !a.el || !b.el) continue
      const l = a.x <= b.x ? a : b
      const r = l === a ? b : a
      const y = (a.y + b.y) / 2
      const sg = draw.segs[0]
      // while a spouse is dragged the link runs center-to-center instead of
      // edge-to-edge, easing between the two so it never pops
      sg.str = easeBlend(sg.str, (dragged && (L.a === dragged || L.b === dragged)) ? 1 : 0)
      const t = sg.str
      sg.el
        .attr('x1', lerp(l.x + hw, l.x, t)).attr('y1', lerp(y, l.y, t))
        .attr('x2', lerp(r.x - hw, r.x, t)).attr('y2', lerp(y, r.y, t))
    } else {
      const p = springs.get(L.p)
      if (!p || !p.el) continue
      const s = L.s ? springs.get(L.s) : null
      const px = (s && s.el) ? (p.x + s.x) / 2 : p.x
      const py = p.y + hh
      const kids = []
      for (const k of L.kids) {
        const ks = springs.get(k)
        if (ks && ks.el) kids.push(ks)
      }
      if (!kids.length) continue
      const dSp = dragged ? springs.get(dragged) : null
      const parentDragged = !!(dragged && dSp && dSp.el && (L.p === dragged || L.s === dragged))
      // the horizontal bar ignores a dragged child so it never stretches
      const spanKids = (dragged ? kids.filter(k => k.id !== dragged) : kids)
      const sk = spanKids.length ? spanKids : kids
      let top = Infinity
      for (const k of sk) top = Math.min(top, k.y - hh)
      // in-law connectors run in their own lane (below the main bar) so the
      // two never sit on top of each other and read as one overlapped line
      const midY = py + (top - py) / 2 + (L.laneDy || 0)
      // bar center from non-dragged kids; with every kid dragged (single
      // child) the trunk just stays vertical under the parents
      let mn = Infinity, mx = -Infinity
      for (const k of spanKids) { mn = Math.min(mn, k.x); mx = Math.max(mx, k.x) }
      const barMidX = spanKids.length ? (mn + mx) / 2 : px
      // single married child: the trunk (at px) and the child's drop (at the
      // child's card center) need a short bridge, otherwise they hang disjoint.
      // While a parent is dragged the bridge must NOT chase the parent —
      // otherwise the bar stretches sideways into the long horizontal
      // artifact. The dragged trunk already connects parent -> bar center.
      const bridgePts = sk.map(k => k.x)
      if (!parentDragged && sk.length === 1 && Math.abs(sk[0].x - px) > 0.5) bridgePts.push(px)
      // a dragged single child already connects via its straight drop —
      // the bridge would just chase it, so hide it while dragged
      const drawBridge = bridgePts.length > 1
        && !(sk.length === 1 && dragged && sk[0].id === dragged)
      // at rest the trunk lands on the bridge's parent-side end (px), keeping
      // it vertical; when a parent is dragged it eases toward the bar center
      const trunkRestX = (drawBridge && sk.length === 1) ? px : barMidX
      // bridge jumps: an in-law connector hops over (arcs across) any line
      // not associated with it instead of touching it
      let jumpXs = []
      if (L.inLaw && drawBridge) {
        const jx1 = Math.min(...bridgePts), jx2 = Math.max(...bridgePts)
        const jset = new Set()
        for (const od of linkDraws) {
          const L2 = od.L
          if (L2 === L || L2.type !== 'family') continue
          const p2 = springs.get(L2.p)
          if (!p2 || !p2.el) continue
          const s2 = L2.s ? springs.get(L2.s) : null
          const px2 = (s2 && s2.el) ? (p2.x + s2.x) / 2 : p2.x
          const py2 = p2.y + hh
          const kids2 = []
          for (const k of L2.kids) { const ks = springs.get(k); if (ks && ks.el) kids2.push(ks) }
          if (!kids2.length) continue
          let top2 = Infinity
          for (const k of kids2) top2 = Math.min(top2, k.y - hh)
          const barY2 = py2 + (top2 - py2) / 2 + (L2.laneDy || 0)
          for (const k2 of kids2) {
            if (k2.x > jx1 && k2.x < jx2 && midY > barY2 && midY < k2.y - hh) jset.add(k2.x)
          }
          if (px2 > jx1 && px2 < jx2 && midY > py2 && midY < barY2) jset.add(px2)
        }
        jumpXs = [...jset].sort((a, b) => a - b)
      }
      for (const sg of draw.segs) {
        if (sg.kind === 'couple') {
          // a dragged spouse already reaches its partner through the marriage
          // line, so this stub fades out instead of floating mid-air
          sg.fade = easeBlend(sg.fade, parentDragged ? 1 : 0)
          sg.el.attr('opacity', 0.9 * (1 - sg.fade))
            .attr('x1', px).attr('y1', p.y).attr('x2', px).attr('y2', py)
        } else if (sg.kind === 'trunk') {
          sg.str = easeBlend(sg.str, parentDragged ? 1 : 0)
          const t = sg.str
          // dSp is null when nobody is dragged: guard it, since JS evaluates
          // lerp() arguments eagerly (a null deref here kills the whole render)
          const dx = dSp ? dSp.x : px
          const dy = dSp ? dSp.y : py
          sg.el.attr('x1', lerp(px, dx, t)).attr('y1', lerp(py, dy, t))
            .attr('x2', lerp(trunkRestX, barMidX, t)).attr('y2', midY)
        } else if (sg.kind === 'bar') {
          if (!drawBridge) { sg.el.attr('opacity', 0); continue }
          sg.el.attr('opacity', 0.9)
          const bbx1 = Math.min(...bridgePts), bbx2 = Math.max(...bridgePts)
          if (sg.el.node().tagName === 'path') {
            // in-law bar: straight run with a hop (bridge jump) over each
            // unrelated line it crosses
            const r = 7
            let d = 'M ' + bbx1 + ',' + midY
            let cur = bbx1
            for (const jx of jumpXs) {
              if (jx - r - 1 > cur) { d += ' H ' + (jx - r); cur = jx - r }
              d += ' A ' + r + ',' + r + ' 0 0 1 ' + (jx + r) + ',' + midY
              cur = jx + r
            }
            d += ' H ' + bbx2
            sg.el.attr('d', d)
          } else {
            sg.el
              .attr('x1', bbx1).attr('y1', midY)
              .attr('x2', bbx2).attr('y2', midY)
          }
        } else if (sg.kind === 'drop') {
          const k = springs.get(sg.kid)
          if (!k || !k.el) continue
          sg.str = easeBlend(sg.str, (dragged && sg.kid === dragged) ? 1 : 0)
          const t = sg.str
          // straight: card center -> trunk top; elbow: vertical drop off the bar
          sg.el.attr('x1', k.x).attr('y1', lerp(midY, k.y, t))
            .attr('x2', lerp(k.x, px, t)).attr('y2', lerp(k.y - hh, py, t))
        }
      }
    }
  }
}

function reconcileSprings(nodes) {
  const nodeIds = new Set(nodes.map(n => n.id))
  // a drag whose card vanished mid-gesture (delete) ends here
  if (dragD && !nodeIds.has(dragD.id)) { dragD = null; dragMoved = false }
  // removed ids become shrink-out ghosts
  for (const sp of springs.values()) {
    if (!nodeIds.has(sp.id) && !sp.dead) {
      sp.dead = true
      sp.ts = 0
      ghosts.set(sp.id, sp)
    }
  }
  // resurrected ids (collapse undone mid-shrink) come back
  for (const id of [...ghosts.keys()]) {
    if (nodeIds.has(id)) {
      const sp = springs.get(id)
      sp.dead = false
      sp.ts = 1
      ghosts.delete(id)
    }
  }
  const firstBloom = isFirstRender && springs.size === 0
  for (const n of nodes) {
    let sp = springs.get(n.id)
    if (!sp) {
      // new cards bloom from their parent's spot when expanding, else in place
      let sx = n.x, sy = n.y
      const par = [n.person.father_id, n.person.mother_id].find(pid => pid && springs.has(pid))
      if (par) { sx = springs.get(par).x; sy = springs.get(par).y }
      springs.set(n.id, {
        id: n.id, d: n,
        x: sx, y: sy, vx: 0, vy: 0,
        tx: n.x, ty: n.y, hx: n.x, hy: n.y,
        s: 0.01, vs: 0, ts: 1,
        hold: firstBloom ? 6 + Math.round(n.y / 200) * 5 : 0,
        dead: false, el: null
      })
    } else {
      sp.d = n
      sp.hx = n.x
      sp.hy = n.y
      if (!dragD || dragD.id !== n.id) { sp.tx = n.x; sp.ty = n.y }
    }
  }
}

function buildLiveLinks(nodes, links, hw, hh) {
  liveLinks = []
  adj = new Map()
  const nodeIds = new Set(nodes.map(n => n.id))
  const addAdj = (a, b) => {
    if (!a || !b || a === b) return
    if (!adj.has(a)) adj.set(a, new Set())
    if (!adj.has(b)) adj.set(b, new Set())
    adj.get(a).add(b)
    adj.get(b).add(a)
  }
  // marriage connectors straight from the data (both partners rendered)
  for (const m of (props.data.marriages || [])) {
    if (nodeIds.has(m.person_a_id) && nodeIds.has(m.person_b_id)) {
      liveLinks.push({ type: 'marriage', a: m.person_a_id, b: m.person_b_id })
      addAdj(m.person_a_id, m.person_b_id)
    }
  }
  const marriedTo = new Map()
  for (const L of liveLinks) {
    marriedTo.set(L.a, L.b)
    marriedTo.set(L.b, L.a)
  }
  // family connectors: re-derive the layout's geometry but id-referenced,
  // so every segment tracks the springs instead of frozen coordinates
  const centerToId = new Map(nodes.map(n => [(n.x + ',' + n.y), n.id]))
  for (const link of links) {
    if (link.type !== 'family') continue
    const cy = link.parentY - hh
    let p = centerToId.get(link.parentX + ',' + cy)
    // married unit: parentX is the couple midpoint, so fall back to the
    // primary card center (NODE_W/2 + COUPLE_GAP/2 to its left)
    if (!p) p = centerToId.get((link.parentX - hw - 25) + ',' + cy)
    if (!p) continue
    const kids = []
    for (const c of link.children) {
      const id = centerToId.get(c.x + ',' + (c.y + hh))
      if (id) kids.push(id)
    }
    if (!kids.length) continue
    const s = marriedTo.get(p) || null
    // in-law connectors run in their own lane (below the main family bar)
    // so they never overlap the primary parents' bar, and hop over any
    // unrelated line they cross instead of touching it
    liveLinks.push({ type: 'family', p, s, kids, laneDy: link.laneDy || 0, inLaw: !!link.inLaw })
    for (const k of kids) {
      addAdj(p, k)
      if (s) addAdj(s, k)
    }
  }
}

function renderSpringy(nodes, links, NW, NH, hw, hh, genderColor) {
  linkHW = hw
  linkHH = hh
  reconcileSprings(nodes)
  buildLiveLinks(nodes, links, hw, hh)

  const linkG = zoomG.append('g').attr('class', 'links-layer')
  linkDraws = []
  const mkLine = (stroke, w, dash) => {
    const l = linkG.append('line')
      .attr('stroke', stroke).attr('stroke-width', w).attr('opacity', 0.9)
    if (dash) l.attr('stroke-dasharray', dash)
    return l
  }
  for (const L of liveLinks) {
    if (L.type === 'marriage') {
      linkDraws.push({ L, segs: [{ el: mkLine(C.marriage, 2.5, '7,4'), kind: 'marriage' }] })
    } else {
      const segs = []
      if (L.s) segs.push({ el: mkLine(C.link, 2), kind: 'couple' })
      segs.push({ el: mkLine(C.link, 2), kind: 'trunk' })
      // always present: hidden unless it spans 2+ kids or bridges a single
      // married child's offset drop back to the trunk.
      // In-law bars are paths — they hop over (bridge-jump) any unrelated
      // line they cross instead of touching it.
      const barEl = L.inLaw
        ? linkG.append('path').attr('fill', 'none')
            .attr('stroke', C.link).attr('stroke-width', 2).attr('opacity', 0.9)
        : mkLine(C.link, 2)
      segs.push({ el: barEl, kind: 'bar' })
      for (const kid of L.kids) segs.push({ el: mkLine(C.link, 2), kind: 'drop', kid })
      linkDraws.push({ L, segs })
    }
  }
  for (const d of linkDraws) for (const sg of d.segs) { sg.str = 0; sg.fade = 0 }

  const nodeG = zoomG.append('g').attr('class', 'nodes-layer')
  const groups = nodeG.selectAll('g.node')
    .data(nodes, d => d.id)
    .enter()
    .append('g')
    .attr('class', d => 'node' + (d.id === props.selectedPersonId ? ' selected' : ''))
    .style('cursor', 'grab')
    .on('pointerdown', onNodePointerDown)
    .on('dblclick', (event, d) => {
      // double-click expands/collapses descendants (zoom-on-double-click is disabled)
      // and must NOT open the edit panel: cancel the pending single-click select
      event.stopPropagation()
      event.preventDefault()
      cancelPendingSelect()
      if (d.hasChildren) emit('toggle-collapse', d.collapseId)
    })
    .on('pointerenter', (event, d) => hoverScale(d.id, 1.07))
    .on('pointerleave', (event, d) => hoverScale(d.id, 1))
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
        canRemoveMarriage: personMarriages.length === 1,
        singleMarriageId: personMarriages.length === 1 ? personMarriages[0].id : null
      }
    })

  groups.each(function (d) {
    buildPersonCard(d3.select(this), NW, NH, hw, hh, genderColor)
    const sp = springs.get(d.id)
    if (sp) { sp.el = this; applyTransform(sp) }
  })

  // ghosts of just-removed nodes, shrinking out of the tree
  const ghostG = zoomG.append('g').attr('class', 'ghosts-layer').attr('pointer-events', 'none')
  for (const sp of ghosts.values()) {
    // bind the datum: without it every d => ... accessor in the card
    // builder throws and leaves a stray empty rect behind
    const gg = ghostG.append('g').datum(sp.d).attr('class', 'node ghost')
    buildPersonCard(gg, NW, NH, hw, hh, genderColor)
    sp.el = gg.node()
    applyTransform(sp)
  }

  updateLinks()
  wakeTick()
}

function onNodePointerDown(event, d) {
  if (event.button !== 0) return
  if (event.target.closest && event.target.closest('.collapse-btn')) return
  event.stopPropagation()
  event.preventDefault()
  const sp = springs.get(d.id)
  if (!sp || sp.dead) return
  dragD = d
  dragMoved = false
  dragSX = event.clientX
  dragSY = event.clientY
  try { this.setPointerCapture(event.pointerId) } catch (e) { /* noop */ }
  const sel = d3.select(this)
  sel.on('pointermove.spring', onNodePointerMove)
  sel.on('pointerup.spring', onNodePointerUp)
  sel.on('pointercancel.spring', onNodePointerUp)
  wakeTick()
}

function onNodePointerMove(event) {
  if (!dragD) return
  const sp = springs.get(dragD.id)
  if (!sp || sp.dead || !zoomG) return
  if (!dragMoved) {
    if (Math.hypot(event.clientX - dragSX, event.clientY - dragSY) <= 6) return
    dragMoved = true
    if (sp.el) sp.el.style.cursor = 'grabbing'
  }
  const pt = d3.pointer(event, zoomG.node())
  const dx = pt[0] - sp.x
  const dy = pt[1] - sp.y
  sp.x = pt[0]
  sp.y = pt[1]
  sp.vx = 0
  sp.vy = 0
  sp.tx = pt[0]
  sp.ty = pt[1]
  // tug the neighbours — the elasticity between members
  const nbs = adj.get(dragD.id)
  if (nbs) {
    for (const nb of nbs) {
      const ns = springs.get(nb)
      if (ns && !ns.dead) { ns.x += dx * 0.22; ns.y += dy * 0.22 }
    }
  }
  wakeTick()
}

function onNodePointerUp(event) {
  const sel = d3.select(this)
  sel.on('pointermove.spring', null)
  sel.on('pointerup.spring', null)
  sel.on('pointercancel.spring', null)
  if (!dragD) return
  const d = dragD
  const wasDrag = dragMoved
  dragD = null
  dragMoved = false
  const sp = springs.get(d.id)
  if (sp && !sp.dead) {
    if (sp.el) sp.el.style.cursor = ''
    if (wasDrag) {
      // let go: spring home with a little release pop
      sp.tx = sp.hx
      sp.ty = sp.hy
      sp.ts = 1.06
      setTimeout(() => {
        const s2 = springs.get(d.id)
        if (s2 && !s2.dead) { s2.ts = 1; wakeTick() }
      }, 160)
    } else if (!(event.target.closest && event.target.closest('.collapse-btn'))) {
      scheduleSelect(d.person)
    }
  }
  wakeTick()
}

function hoverScale(id, v) {
  if (dragD && dragD.id === id) return
  const sp = springs.get(id)
  if (sp && !sp.dead) { sp.ts = v; wakeTick() }
}

function pulseFocus(id) {
  if (REDUCED || !id) return
  const sp = springs.get(id)
  if (sp && !sp.dead) {
    sp.ts = 1.35
    wakeTick()
    setTimeout(() => {
      const s2 = springs.get(id)
      if (s2 && !s2.dead) { s2.ts = 1; wakeTick() }
    }, 550)
  }
}

// ── ambient backdrop: serene Maronite atmosphere ─────────────────────
// Warm dark air, soft light shafts, scattered incense, golden dust
// motes, and a faint three-barred Maronite cross with trefoil buds
// breathing at the center. Rendered on the background canvas behind
// the tree so it always feels alive.
let smokeRAF = 0
let shafts = []
let puffs = []
let incense = []
let dust = []
let bgW = 0
let bgH = 0

const DUST_HUES = [[255, 212, 145], [255, 182, 105], [245, 205, 165]]
const CROSS_BARS = [[0.18, 0.24], [0.31, 0.38], [0.44, 0.52]] // [yFrac, halfLenFrac]

function newDust(w, h, anyY) {
  return {
    x: Math.random() * w,
    y: anyY ? Math.random() * h : h * 0.25 + Math.random() * h * 0.75,
    vy: 0.05 + Math.random() * 0.28,
    drift: (Math.random() - 0.5) * 0.3,
    swayFreq: 0.0004 + Math.random() * 0.001,
    phase: Math.random() * Math.PI * 2,
    s: 0.6 + Math.random() * 2.0,
    life: 0,
    max: 620 + Math.random() * 820,
    flick: 0.003 + Math.random() * 0.01,
    hue: DUST_HUES[(Math.random() * DUST_HUES.length) | 0],
    big: Math.random() < 0.12
  }
}

function seedBackdrop(w, h) {
  shafts = []
  const ns = Math.max(3, Math.round(w / 420))
  for (let i = 0; i < ns; i++) {
    shafts.push({
      x: (w * (i + 0.7)) / (ns + 0.4) + (Math.random() - 0.5) * 60,
      w: 70 + Math.random() * 70,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.03 + Math.random() * 0.028
    })
  }
  puffs = []
  const np = Math.min(12, Math.max(8, Math.round(w / 160)))
  for (let i = 0; i < np; i++) {
    puffs.push({
      bx: Math.random() * w,
      y: Math.random() * h,
      r: 110 + Math.random() * 160,
      speed: 0.05 + Math.random() * 0.1,
      swayAmp: 20 + Math.random() * 36,
      swayFreq: 0.00006 + Math.random() * 0.00012,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.018 + Math.random() * 0.028
    })
  }
  incense = []
  const ni = Math.min(28, Math.max(12, Math.round((w * h) / 20000)))
  for (let i = 0; i < ni; i++) {
    incense.push({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 18 + Math.random() * 34,
      phase: Math.random() * Math.PI * 2,
      flick: 0.0004 + Math.random() * 0.0009,
      drift: (Math.random() - 0.5) * 0.14,
      vy: -(0.03 + Math.random() * 0.1),
      alpha: 0.035 + Math.random() * 0.05
    })
  }
  dust = []
  const nd = Math.min(150, Math.max(60, Math.round((w * h) / 12000)))
  for (let i = 0; i < nd; i++) dust.push(newDust(w, h, true))
}

function seg(g, x1, y1, x2, y2) {
  g.beginPath()
  g.moveTo(x1, y1)
  g.lineTo(x2, y2)
  g.stroke()
}

function crossLines(g, cx, top, bot, R) {
  seg(g, cx, top, cx, bot)
  for (const [yf, hf] of CROSS_BARS) {
    const y = top + (bot - top) * yf
    const hl = R * hf
    seg(g, cx - hl, y, cx + hl, y)
  }
}

function trefoil(g, x, y, ang, br) {
  for (const off of [0, 0.62, -0.62]) {
    const a = ang + off
    g.beginPath()
    g.arc(x + Math.cos(a) * br * 0.85, y + Math.sin(a) * br * 0.85, br, 0, Math.PI * 2)
    g.fill()
  }
}

function paintMaroniteCross(g, t) {
  const cx = bgW / 2
  const cy = bgH * 0.40
  const R = Math.min(bgW, bgH) * 0.30
  const pulse = 0.72 + 0.28 * Math.sin(t * 0.0009)
  const top = cy - R
  const bot = cy + R
  const ends = [
    { x: cx, y: top, ang: -Math.PI / 2 },
    { x: cx, y: bot, ang: Math.PI / 2 }
  ]
  for (const [yf, hf] of CROSS_BARS) {
    const y = top + (bot - top) * yf
    const hl = R * hf
    ends.push({ x: cx - hl, y, ang: Math.PI }, { x: cx + hl, y, ang: 0 })
  }
  g.save()
  g.lineCap = 'round'
  g.strokeStyle = 'rgba(220,175,105,' + (0.05 * pulse).toFixed(3) + ')'
  g.fillStyle = 'rgba(220,175,105,' + (0.05 * pulse).toFixed(3) + ')'
  g.lineWidth = 17
  crossLines(g, cx, top, bot, R)
  for (const e of ends) trefoil(g, e.x, e.y, e.ang, 6)
  g.strokeStyle = 'rgba(224,182,112,' + (0.17 * pulse).toFixed(3) + ')'
  g.fillStyle = 'rgba(224,182,112,' + (0.17 * pulse).toFixed(3) + ')'
  g.lineWidth = 5
  crossLines(g, cx, top, bot, R)
  for (const e of ends) trefoil(g, e.x, e.y, e.ang, 5.5)
  g.restore()
}

function paintBackground(t) {
  const canvas = starsRef.value
  if (!canvas) return
  const g = canvas.getContext('2d')
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.fillStyle = 'rgba(10,8,5,0.30)'
  g.fillRect(0, 0, bgW, bgH)

  // soft light shafts from above
  for (const sh of shafts) {
    const x = sh.x + Math.sin(t * 0.00008 + sh.phase) * 24
    const grad = g.createLinearGradient(0, 0, 0, bgH * 0.85)
    grad.addColorStop(0, 'rgba(255,226,172,' + sh.alpha.toFixed(3) + ')')
    grad.addColorStop(1, 'rgba(255,226,172,0)')
    g.fillStyle = grad
    g.fillRect(x - sh.w / 2, 0, sh.w, bgH * 0.85)
  }

  // ambient haze
  for (const p of puffs) {
    p.y -= p.speed
    if (p.y < -p.r) {
      p.y = bgH + p.r
      p.bx = Math.random() * bgW
    }
    const x = p.bx + Math.sin(t * p.swayFreq + p.phase) * p.swayAmp
    const grad = g.createRadialGradient(x, p.y, 0, x, p.y, p.r)
    grad.addColorStop(0, 'rgba(150,140,165,' + p.alpha.toFixed(3) + ')')
    grad.addColorStop(1, 'rgba(150,140,165,0)')
    g.fillStyle = grad
    g.beginPath()
    g.arc(x, p.y, p.r, 0, Math.PI * 2)
    g.fill()
  }

  paintMaroniteCross(g, t)

  // incense scattered across the field
  for (const c of incense) {
    c.y += c.vy
    c.x += c.drift
    if (c.y < -c.r) {
      c.y = bgH + c.r
      c.x = Math.random() * bgW
    }
    if (c.x < -c.r) c.x = bgW + c.r
    if (c.x > bgW + c.r) c.x = -c.r
    const a = c.alpha * (0.45 + 0.55 * Math.sin(t * c.flick + c.phase))
    if (a <= 0.004) continue
    const grad = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r)
    grad.addColorStop(0, 'rgba(208,190,165,' + a.toFixed(3) + ')')
    grad.addColorStop(1, 'rgba(208,190,165,0)')
    g.fillStyle = grad
    g.beginPath()
    g.arc(c.x, c.y, c.r, 0, Math.PI * 2)
    g.fill()
  }

  // golden dust motes drifting in the light
  for (let i = 0; i < dust.length; i++) {
    const e = dust[i]
    e.life++
    e.y -= e.vy
    e.x += e.drift + Math.sin(t * e.swayFreq + e.phase) * 0.5
    if (e.life > e.max || e.y < -16) {
      dust[i] = newDust(bgW, bgH, false)
      continue
    }
    const fadeIn = Math.min(1, e.life / 70)
    const fadeOut = Math.min(1, (e.max - e.life) / 180)
    const tw = 0.3 + 0.7 * Math.abs(Math.sin(t * e.flick + e.phase * 2))
    const a = fadeIn * fadeOut * tw
    if (a <= 0.02) continue
    const h = e.hue
    if (e.big) {
      const br = e.s * 6
      const grad = g.createRadialGradient(e.x, e.y, 0, e.x, e.y, br)
      grad.addColorStop(0, 'rgba(' + h[0] + ',' + h[1] + ',' + h[2] + ',' + (0.16 * a).toFixed(3) + ')')
      grad.addColorStop(1, 'rgba(' + h[0] + ',' + h[1] + ',' + h[2] + ',0)')
      g.fillStyle = grad
      g.beginPath()
      g.arc(e.x, e.y, br, 0, Math.PI * 2)
      g.fill()
    } else {
      const r = e.s * 2.8
      const grad = g.createRadialGradient(e.x, e.y, 0, e.x, e.y, r)
      grad.addColorStop(0, 'rgba(' + h[0] + ',' + h[1] + ',' + h[2] + ',' + (0.9 * a).toFixed(3) + ')')
      grad.addColorStop(0.5, 'rgba(' + h[0] + ',' + h[1] + ',' + h[2] + ',' + (0.26 * a).toFixed(3) + ')')
      grad.addColorStop(1, 'rgba(' + h[0] + ',' + h[1] + ',' + h[2] + ',0)')
      g.fillStyle = grad
      g.beginPath()
      g.arc(e.x, e.y, r, 0, Math.PI * 2)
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
  seedBackdrop(bgW, bgH)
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
  // the editor panel floats over the right edge: aim left of it when open
  const cx = props.selectedPersonId ? vw / 2 - 170 : vw / 2
  svg.transition()
    .duration(700)
    .ease(d3.easeCubicOut)
    .call(
      zoomBehavior.transform,
      d3.zoomIdentity.translate(cx - n.x * k, vh / 2 - n.y * k).scale(k)
    )
  pulseFocus(id)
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
  // double-click is expand/collapse on a node, not zoom
  svg.on('dblclick.zoom', null)
  svg.on('contextmenu', e => e.preventDefault())
  window.addEventListener('click', closeCtx)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('resize', onResize)
  initBackground()
  render()
})

onBeforeUnmount(() => {
  cancelAnimationFrame(smokeRAF)
  cancelAnimationFrame(tickRAF)
  cancelPendingSelect()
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

  if (!REDUCED) {
    renderSpringy(nodes, links, NW, NH, hw, hh, genderColor)
  } else {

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
      // in-law lane: keep the connector off the primary parents' bar
      const midY = parentY + (children[0].y - parentY) / 2 + (link.laneDy || 0)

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

      // horizontal bar spanning all children — and, for a single married child,
      // the short bridge from the trunk (parentX) to the child's drop, which
      // would otherwise hang disjoint from the trunk.
      // In-law bars hop over (bridge-jump) any unrelated line they cross.
      const barXs = children.map(c => c.x)
      if (barXs.length === 1 && Math.abs(barXs[0] - parentX) > 0.5) barXs.push(parentX)
      if (barXs.length > 1) {
        const bbx1 = Math.min(...barXs), bbx2 = Math.max(...barXs)
        if (link.inLaw) {
          const jset = new Set()
          for (const o of links) {
            if (o === link || o.type !== 'family') continue
            const opy = o.parentY
            const obarY = opy + (o.children[0].y - opy) / 2 + (o.laneDy || 0)
            for (const oc of o.children) {
              if (oc.x > bbx1 && oc.x < bbx2 && midY > obarY && midY < oc.y) jset.add(oc.x)
            }
            if (o.parentX > bbx1 && o.parentX < bbx2 && midY > opy && midY < obarY) jset.add(o.parentX)
          }
          const jumps = [...jset].sort((a, b) => a - b)
          const r = 7
          let d = 'M ' + bbx1 + ',' + midY
          let cur = bbx1
          for (const jx of jumps) {
            if (jx - r - 1 > cur) { d += ' H ' + (jx - r); cur = jx - r }
            d += ' A ' + r + ',' + r + ' 0 0 1 ' + (jx + r) + ',' + midY
            cur = jx + r
          }
          d += ' H ' + bbx2
          linkG.append('path')
            .attr('d', d).attr('fill', 'none')
            .attr('stroke', C.link).attr('stroke-width', 2).attr('opacity', 0.85)
        } else {
          linkG.append('line')
            .attr('x1', bbx1).attr('y1', midY)
            .attr('x2', bbx2).attr('y2', midY)
            .attr('stroke', C.link).attr('stroke-width', 2).attr('opacity', 0.85)
        }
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
      scheduleSelect(d.person)
    })
    .on('dblclick', (event, d) => {
      // double-click expands/collapses descendants (zoom-on-double-click is disabled)
      // and must NOT open the edit panel: cancel the pending single-click select
      event.stopPropagation()
      event.preventDefault()
      cancelPendingSelect()
      if (d.hasChildren) emit('toggle-collapse', d.collapseId)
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

  buildPersonCard(groups, NW, NH, hw, hh, genderColor)

  } // end static render path (springy path returns via renderSpringy above)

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
    radial-gradient(120% 90% at 50% 118%, rgba(190, 130, 60, 0.12), transparent 55%),
    radial-gradient(150% 120% at 50% 40%, transparent 55%, rgba(0, 0, 0, 0.6) 100%),
    #0a0805;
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
.ghosts-layer .node text {
  user-select: none;
  pointer-events: none;
}
</style>
