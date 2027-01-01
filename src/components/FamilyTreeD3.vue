<template>
  <div class="tree-container" ref="containerRef">
    <canvas ref="starsRef" class="stars" aria-hidden="true"></canvas>
    <div class="calligraphy-bg" aria-hidden="true">كرم</div>
    <svg ref="svgRef" role="group" aria-label="Interactive Karam family tree" aria-describedby="tree-instructions"></svg>
    <div v-if="!data.people?.length" class="empty-tree">
      <strong>No family members yet</strong>
      <span>Use Add Person to start your tree.</span>
    </div>
    <div id="tree-instructions" class="hint">
      <span class="desktop-hint">Drag a card to play &middot; Click to select &middot; Use &hellip; for actions &middot; Scroll to zoom</span>
      <span class="mobile-hint">Tap a person to edit &middot; Pinch or use controls to zoom</span>
    </div>

    <div class="tree-controls" role="group" aria-label="Tree view controls">
      <button type="button" aria-label="Zoom in" title="Zoom in" @click="zoomBy(1.25)">+</button>
      <button type="button" aria-label="Zoom out" title="Zoom out" @click="zoomBy(0.8)">&minus;</button>
      <button type="button" aria-label="Fit family tree to screen" title="Fit tree to screen" @click="centerTree">Fit</button>
    </div>

    <TreeContextMenu :menu="ctx" @action="ctxAction" @close="closeCtx(true)" />
  </div>
</template>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import * as d3 from 'd3'
import { buildFamilyTree } from '../family/buildFamilyTree'
import TreeContextMenu from '../tree/TreeContextMenu.vue'
import { createBackdrop } from '../tree/backdrop'
import { buildPersonCard } from '../tree/personCard'
import { personDisplayName } from '../family/personForm'
import { C } from '../tree/palette'

const props = defineProps({
  data: { type: Object, required: true },
  collapsedIds: { type: Object, default: () => new Set() },
  selectedPersonId: { type: String, default: null },
  recenterKey: { type: Number, default: 0 },
  focusPersonId: { type: String, default: null },
  focusKey: { type: Number, default: 0 },
  // Phase 3: set false for viewer-role users (Google sign-in). Hides the
  // edit context menu; the composable's canEdit independently rejects
  // any mutation that slips through.
  editable: { type: Boolean, default: true }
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

const ctx = ref({ visible: false, x: 0, y: 0, personId: null, collapseId: null, hasChildren: false, isCollapsed: false, canRemoveMarriage: false, singleMarriageId: null, hasParents: false, hasSpouse: false })
let ctxTrigger = null

function closeCtx(restoreFocus = false) {
  ctx.value.visible = false
  if (restoreFocus === true && ctxTrigger?.isConnected) ctxTrigger.focus()
}

function onKeyDown(e) { if (e.key === 'Escape') closeCtx(true) }

// Single place that builds the right-click menu state, so the springy and
// static render paths can't drift apart. Guard flags (hasSpouse/hasParents)
// mirror the composable's single-spouse / no-orphan rules.
function openCtx(event, d) {
  event.preventDefault()
  event.stopPropagation()
  if (!props.editable) return
  const rect = containerRef.value.getBoundingClientRect()
  const targetRect = event.currentTarget?.getBoundingClientRect?.()
  ctxTrigger = event.currentTarget
  const clientX = event.clientX || (targetRect ? targetRect.left + targetRect.width / 2 : rect.left)
  const clientY = event.clientY || (targetRect ? targetRect.top + targetRect.height : rect.top)
  const personMarriages = (props.data.marriages || []).filter(
    m => m.person_a_id === d.id || m.person_b_id === d.id
  )
  const person = (props.data.people || []).find(p => p.id === d.id)
  ctx.value = {
    visible: true,
    x: Math.max(8, Math.min(clientX - rect.left + 4, rect.width - 180)),
    y: Math.max(8, Math.min(clientY - rect.top + 4, rect.height - 260)),
    personId: d.id,
    collapseId: d.collapseId,
    hasChildren: d.hasChildren,
    isCollapsed: d.isCollapsed,
    canRemoveMarriage: personMarriages.length === 1,
    singleMarriageId: personMarriages.length === 1 ? personMarriages[0].id : null,
    hasParents: !!(person && (person.father_id || person.mother_id)),
    hasSpouse: personMarriages.length > 0
  }
}

function ctxAction(action) {
  const id = ctx.value.personId
  const person = (props.data.people || []).find(p => p.id === id)
  closeCtx()
  if (!id) return
  if (action === 'edit' && person) emit('select-person', person, 'pointer')
  else if (action === 'addChild') emit('add-child', id)
  else if (action === 'addSpouse') emit('add-spouse', id)
  else if (action === 'addParents') emit('add-parents', id)
  else if (action === 'toggleCollapse') emit('toggle-collapse', ctx.value.collapseId || id)
  else if (action === 'removeMarriage' && ctx.value.singleMarriageId) {
    emit('remove-marriage', ctx.value.singleMarriageId)
  }
  else if (action === 'delete') emit('delete-person', id)
}

let svg, defs, zoomG, zoomBehavior
let isFirstRender = true
let lastNodes = []
const backdrop = createBackdrop()

function onResize() {
  backdrop.resize()
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(centerTree, 140)
}

// Person cards live in tree/personCard.js — cardOpts() binds this render's
// geometry + selection + callbacks to the shared builder.
function cardOpts(NW, NH, hw, hh, genderColor) {
  return {
    NW, NH, hw, hh, genderColor,
    defs,
    selectedPersonId: props.selectedPersonId,
    onToggleCollapse: (id) => emit('toggle-collapse', id),
    onOpenMenu: openCtx,
    editable: props.editable
  }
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

const springs = new Map() // id -> {x,y,vx,vy,tx,ty,hx,hy,s,vs,ts,baseS,mult,hold,dead,el,d}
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
let suppressClickForId = null
let resizeTimer = 0

// ── single vs double click ────────────────────────────────────────────
// A double-click fires two single-click selects before the dblclick event,
// which popped the edit panel on every expand/collapse. So single-click
// select is delayed; a dblclick cancels the pending select.
let pendingSelectTimer = 0
function scheduleSelect(person, source = 'pointer') {
  cancelPendingSelect()
  pendingSelectTimer = setTimeout(() => {
    pendingSelectTimer = 0
    emit('select-person', person, source)
  }, 260)
}
function cancelPendingSelect() {
  if (pendingSelectTimer) { clearTimeout(pendingSelectTimer); pendingSelectTimer = 0 }
}

function onNodeKeyDown(event, d) {
  if (event.target !== event.currentTarget) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    event.stopPropagation()
    emit('select-person', d.person, 'keyboard')
  } else if ((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu') {
    openCtx(event, d)
  } else if ((event.key === 'c' || event.key === 'C') && d.hasChildren) {
    event.preventDefault()
    emit('toggle-collapse', d.collapseId)
  }
}

// CodeFlower-style collapse growth: persistent per-card base scale derived
// from the node's hidden descendant count. Both spouses in a couple carry
// identical values so father + mother cards grow/shrink together.
// Transient effects (hover/drag/focus) multiply on top via sp.mult.
function baseScaleFor(n) {
  return n?.collapseScale ?? 1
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
const CHILD_CARD_CLEARANCE = 18
function familyBarY(parentBottom, childTop, laneDy, inLaw) {
  const laneY = parentBottom + (childTop - parentBottom) / 2 + (laneDy || 0)
  return inLaw
    ? Math.max(parentBottom + 8, Math.min(laneY, childTop - CHILD_CARD_CLEARANCE))
    : laneY
}
// eases a 0..1 blend toward its target; snaps when close so the rAF loop sleeps
function easeBlend(v, target) {
  const nv = v + (target - v) * 0.25
  return Math.abs(nv - target) < 0.02 ? target : nv
}

function updateLinks() {
  const hw = linkHW
  const hh = linkHH
  // live half-sizes: links ride the cards' current (animated) scale so
  // edges never sink inside a grown card mid-bloom
  const sc = sp => Math.max(0.001, sp.s || 1)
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
        .attr('x1', lerp(l.x + hw * sc(l), l.x, t)).attr('y1', lerp(y, l.y, t))
        .attr('x2', lerp(r.x - hw * sc(r), r.x, t)).attr('y2', lerp(y, r.y, t))
    } else {
      const p = springs.get(L.p)
      if (!p || !p.el) continue
      const s = L.s ? springs.get(L.s) : null
      const px = (s && s.el) ? (p.x + s.x) / 2 : p.x
      const coupleJunctionY = (s && s.el) ? (p.y + s.y) / 2 : p.y
      const kids = []
      for (const k of L.kids) {
        const ks = springs.get(k)
        if (ks && ks.el) kids.push(ks)
      }
      if (!kids.length) continue
      const dSp = dragged ? springs.get(dragged) : null
      const parentDragged = !!(dragged && dSp && dSp.el && (L.p === dragged || L.s === dragged))
      const familyParent = parentDragged && s
        ? (L.p === dragged ? s : p)
        : p
      const py = familyParent.y + hh * sc(familyParent)
      // the horizontal bar ignores a dragged child so it never stretches
      const spanKids = (dragged ? kids.filter(k => k.id !== dragged) : kids)
      const sk = spanKids.length ? spanKids : kids
      let top = Infinity
      for (const k of sk) top = Math.min(top, k.y - hh * sc(k))
      // In-law bridges stay in the open space above the child cards. The
      // clamp prevents a larger lane offset from landing on a card border.
      const midY = familyBarY(py, top, L.laneDy, L.inLaw)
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
          const py2 = p2.y + hh * sc(p2)
          const kids2 = []
          for (const k of L2.kids) { const ks = springs.get(k); if (ks && ks.el) kids2.push(ks) }
          if (!kids2.length) continue
          let top2 = Infinity
          for (const k of kids2) top2 = Math.min(top2, k.y - hh * sc(k))
          const barY2 = familyBarY(py2, top2, L2.laneDy, L2.inLaw)
          for (const k2 of kids2) {
            if (k2.x > jx1 && k2.x < jx2 && midY > barY2 && midY < k2.y - hh * sc(k2)) jset.add(k2.x)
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
          // a dragged single child already connects straight to its parents
          // through its own drop — the trunk would dangle from (px,py) down
          // to an empty midY that tracks the cursor, so fade it out (same
          // condition that hides the bridge below)
          sg.fade = easeBlend(sg.fade, (sk.length === 1 && dragged && sk[0].id === dragged) ? 1 : 0)
          const t = sg.str
          const sourceX = s && s.el ? px : (dSp ? dSp.x : px)
          const sourceY = s && s.el ? coupleJunctionY : (dSp ? dSp.y : py)
          sg.el.attr('opacity', 0.9 * (1 - sg.fade))
            .attr('x1', lerp(px, sourceX, t)).attr('y1', lerp(py, sourceY, t))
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
        } else if (sg.kind === 'jump-overlay') {
          if (!drawBridge || !jumpXs.length) { sg.el.attr('opacity', 0); continue }
          sg.el.attr('opacity', 0.9)
          const r = 7
          const d = jumpXs
            .map(jx => 'M ' + (jx - r) + ',' + midY
              + ' A ' + r + ',' + r + ' 0 0 1 ' + (jx + r) + ',' + midY)
            .join(' ')
          sg.el.attr('d', d)
        } else if (sg.kind === 'drop') {
          const k = springs.get(sg.kid)
          if (!k || !k.el) continue
          sg.str = easeBlend(sg.str, (dragged && sg.kid === dragged) ? 1 : 0)
          const t = sg.str
          // straight: card center -> trunk top; elbow: vertical drop off the bar
          sg.el.attr('x1', k.x).attr('y1', lerp(midY, k.y, t))
            .attr('x2', lerp(k.x, px, t)).attr('y2', lerp(k.y - hh * sc(k), py, t))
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
      const n = nodes.find(n => n.id === id)
      sp.dead = false
      sp.baseS = baseScaleFor(n || sp.d)
      sp.mult = 1
      sp.ts = sp.baseS
      ghosts.delete(id)
    }
  }
  const firstBloom = isFirstRender && springs.size === 0
  for (const n of nodes) {
    const baseS = baseScaleFor(n)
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
        s: 0.01, vs: 0, ts: baseS,
        baseS, mult: 1,
        hold: firstBloom ? 6 + Math.round(n.y / 200) * 5 : 0,
        dead: false, el: null
      })
    } else {
      sp.d = n
      sp.hx = n.x
      sp.hy = n.y
      if (!dragD || dragD.id !== n.id) { sp.tx = n.x; sp.ty = n.y }
      // collapse / expand: retarget the persistent base
      // scale so the card grows (absorb) or shrinks (release) elastically.
      // Preserve any active transient multiplier (hover/drag/focus).
      sp.baseS = baseS
      if (!sp.dead) sp.ts = sp.baseS * (sp.mult || 1)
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
  // family connectors: id-referenced (pId/sId/kidIds ship straight from
  // the layout, so scaled couple separations can't break the mapping),
  // with a coordinate fallback for any legacy link shape
  const centerToId = new Map(nodes.map(n => [(n.x + ',' + n.y), n.id]))
  for (const link of links) {
    if (link.type !== 'family') continue
    let p = (link.pId && nodeIds.has(link.pId)) ? link.pId : null
    if (!p) {
      const cy = link.parentY - hh
      p = centerToId.get(link.parentX + ',' + cy)
      // married unit: parentX is the couple midpoint, so fall back to the
      // primary card center (NODE_W/2 + COUPLE_GAP/2 to its left)
      if (!p) p = centerToId.get((link.parentX - hw - 25) + ',' + cy)
      if (!p) continue
    }
    let kids = []
    if (Array.isArray(link.kidIds) && link.kidIds.length) {
      kids = link.kidIds.filter(id => nodeIds.has(id))
    } else {
      for (const c of link.children) {
        const id = centerToId.get(c.x + ',' + (c.y + hh))
        if (id) kids.push(id)
        else {
          // scaled child: top edge sits at childY - hh*s, so retry across scales
          for (const n of nodes) {
            const s = n.collapseScale || 1
            if (Math.abs(n.x - c.x) < 0.01 && Math.abs((n.y - hh * s) - c.y) < 0.01) { kids.push(n.id); break }
          }
        }
      }
    }
    if (!kids.length) continue
    const s = (link.sId && nodeIds.has(link.sId)) ? link.sId : (marriedTo.get(p) || null)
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
  const overlayLinkG = zoomG.append('g')
    .attr('class', 'links-overlay-layer')
    .attr('pointer-events', 'none')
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
      if (L.inLaw) {
        segs.push({
          el: overlayLinkG.append('path').attr('fill', 'none')
            .attr('stroke', C.link).attr('stroke-width', 2).attr('opacity', 0),
          kind: 'jump-overlay'
        })
      }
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
    .attr('role', 'button')
    .attr('tabindex', 0)
    .attr('aria-label', d => 'Select ' + personLabel(d.person) + '. Press Enter to edit and C to expand or collapse descendants.')
    .attr('aria-pressed', d => d.id === props.selectedPersonId ? 'true' : 'false')
    .style('cursor', 'grab')
    .on('pointerdown', onNodePointerDown)
    .on('keydown', onNodeKeyDown)
    .on('focus', (event, d) => hoverScale(d.id, 1.07))
    .on('blur', (event, d) => hoverScale(d.id, 1))
    .on('dblclick', (event, d) => {
      event.stopPropagation()
      event.preventDefault()
      cancelPendingSelect()
      if (d.hasChildren) emit('toggle-collapse', d.collapseId)
    })
    .on('pointerenter', (event, d) => hoverScale(d.id, 1.07))
    .on('pointerleave', (event, d) => hoverScale(d.id, 1))
    .on('click', onNodeClick)
    .on('contextmenu', (event, d) => openCtx(event, d))

  groups.each(function (d) {
    buildPersonCard(d3.select(this), cardOpts(NW, NH, hw, hh, genderColor))
    const sp = springs.get(d.id)
    if (sp) { sp.el = this; applyTransform(sp) }
  })
  overlayLinkG.raise()

  // ghosts of just-removed nodes, shrinking out of the tree
  const ghostG = zoomG.append('g').attr('class', 'ghosts-layer').attr('pointer-events', 'none')
  for (const sp of ghosts.values()) {
    // bind the datum: without it every d => ... accessor in the card
    // builder throws and leaves a stray empty rect behind
    const gg = ghostG.append('g').datum(sp.d).attr('class', 'node ghost')
    buildPersonCard(gg, cardOpts(NW, NH, hw, hh, genderColor))
    sp.el = gg.node()
    applyTransform(sp)
  }

  updateLinks()
  wakeTick()
}

function onNodeClick(event, d) {
  event.stopPropagation()
  if (suppressClickForId === d.id) {
    suppressClickForId = null
    return
  }
  if (event.target.closest?.('.collapse-btn, .card-menu-btn')) return
  scheduleSelect(d.person, 'pointer')
}

function onNodePointerDown(event, d) {
  if (event.button !== 0) return
  if (event.target.closest?.('.collapse-btn, .card-menu-btn')) return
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
      // let go: spring home with a little release pop on top of the
      // persistent collapse base scale
      sp.tx = sp.hx
      sp.ty = sp.hy
      sp.mult = 1.06
      sp.ts = (sp.baseS || 1) * sp.mult
      setTimeout(() => {
        const s2 = springs.get(d.id)
        if (s2 && !s2.dead) { s2.mult = 1; s2.ts = s2.baseS || 1; wakeTick() }
      }, 160)
      suppressClickForId = d.id
      setTimeout(() => {
        if (suppressClickForId === d.id) suppressClickForId = null
      }, 300)
    }
  }
  wakeTick()
}

function hoverScale(id, v) {
  if (dragD && dragD.id === id) return
  const sp = springs.get(id)
  if (sp && !sp.dead) { sp.mult = v; sp.ts = (sp.baseS || 1) * v; wakeTick() }
}

function pulseFocus(id) {
  if (REDUCED || !id) return
  const sp = springs.get(id)
  if (sp && !sp.dead) {
    sp.mult = 1.35
    sp.ts = (sp.baseS || 1) * sp.mult
    wakeTick()
    setTimeout(() => {
      const s2 = springs.get(id)
      if (s2 && !s2.dead) { s2.mult = 1; s2.ts = s2.baseS || 1; wakeTick() }
    }, 550)
  }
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

function zoomBy(factor) {
  if (!svg || !zoomBehavior) return
  svg.transition()
    .duration(180)
    .call(zoomBehavior.scaleBy, factor)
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
  zoomBehavior = d3.zoom()
    .extent(() => {
      const width = svgRef.value?.clientWidth || 1
      const height = svgRef.value?.clientHeight || 1
      return [[0, 0], [width, height]]
    })
    .scaleExtent([0.1, 4])
    .on('zoom', e => zoomG.attr('transform', e.transform))
  svg.call(zoomBehavior)
  // double-click is expand/collapse on a node, not zoom
  svg.on('dblclick.zoom', null)
  svg.on('contextmenu', e => e.preventDefault())
  window.addEventListener('click', closeCtx)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('resize', onResize)
  backdrop.mount(starsRef.value)
  render()
})

onBeforeUnmount(() => {
  backdrop.destroy()
  cancelAnimationFrame(tickRAF)
  cancelPendingSelect()
  clearTimeout(resizeTimer)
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
  const overlayLinkG = zoomG.append('g')
    .attr('class', 'links-overlay-layer')
    .attr('pointer-events', 'none')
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
      // Keep in-law connectors in the clear lane above the child cards.
      const midY = familyBarY(parentY, children[0].y, link.laneDy, link.inLaw)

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
            const obarY = familyBarY(opy, o.children[0].y, o.laneDy, o.inLaw)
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
          overlayLinkG.append('path')
            .attr('d', jumps.map(jx => 'M ' + (jx - r) + ',' + midY
              + ' A ' + r + ',' + r + ' 0 0 1 ' + (jx + r) + ',' + midY).join(' '))
            .attr('fill', 'none')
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
    .attr('role', 'button')
    .attr('tabindex', 0)
    .attr('aria-label', d => 'Select ' + personLabel(d.person) + '. Press Enter to edit and C to expand or collapse descendants.')
    .attr('aria-pressed', d => d.id === props.selectedPersonId ? 'true' : 'false')
    .attr('transform', d => {
      const b = baseScaleFor(d)
      return 'translate(' + d.x + ',' + d.y + ')' + (b !== 1 ? ' scale(' + b.toFixed(3) + ')' : '')
    })
    .style('cursor', 'pointer')
    .on('keydown', onNodeKeyDown)
    .on('click', onNodeClick)
    .on('dblclick', (event, d) => {
      event.stopPropagation()
      event.preventDefault()
      cancelPendingSelect()
      if (d.hasChildren) emit('toggle-collapse', d.collapseId)
    })
    .on('contextmenu', (event, d) => openCtx(event, d))

  buildPersonCard(groups, cardOpts(NW, NH, hw, hh, genderColor))
  overlayLinkG.raise()

  } // end static render path (springy path returns via renderSpringy above)

  // center on first render
  if (isFirstRender && nodes.length) {
    isFirstRender = false
    centerTree()
  }
}

function personLabel(person) {
  return personDisplayName(person)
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
.mobile-hint {
  display: none;
}
.tree-controls {
  position: absolute;
  right: 14px;
  bottom: 14px;
  display: flex;
  gap: 6px;
  z-index: 8;
  padding: 5px;
  border: 1px solid var(--line-soft);
  border-radius: 10px;
  background: rgba(10, 17, 32, 0.88);
  backdrop-filter: blur(10px);
}
.tree-controls button {
  min-width: 38px;
  height: 36px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 7px;
  color: var(--ink);
  background: rgba(13, 22, 40, 0.9);
  font: 600 15px var(--font-ui);
  cursor: pointer;
}
.tree-controls button:hover {
  background: #16233b;
  border-color: #3b4f7d;
}
.tree-controls button:focus-visible {
  outline: 3px solid rgba(90, 169, 255, 0.55);
  outline-offset: 2px;
}
.empty-tree {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7px;
  z-index: 3;
  color: var(--ink2);
  pointer-events: none;
}
.empty-tree strong {
  color: var(--ink);
  font: 600 18px var(--font-display);
}
@media (max-width: 600px) {
  .hint {
    top: 8px;
    left: 8px;
    max-width: calc(100% - 16px);
    font-size: 11px;
  }
  .desktop-hint {
    display: none;
  }
  .mobile-hint {
    display: inline;
  }
  .tree-controls {
    right: 10px;
    bottom: max(10px, env(safe-area-inset-bottom));
  }
  .tree-controls button {
    min-width: 44px;
    height: 42px;
  }
}
/* context menu lives in tree/TreeContextMenu.vue */
</style>

<style>
/* Unscoped: D3 creates these nodes outside Vue's scoped-CSS reach */
.nodes-layer .node {
  transition: filter 0.18s ease;
}
.nodes-layer .node:hover .card {
  stroke: #5aa9ff;
}
.nodes-layer .node:focus {
  outline: none;
}
.nodes-layer .node:focus > .card {
  stroke: #8fc6ff;
  stroke-width: 3;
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
.nodes-layer .card-menu-btn {
  cursor: pointer;
}
.nodes-layer .card-menu-btn:focus {
  outline: none;
}
.nodes-layer .card-menu-btn:focus circle {
  stroke: #8fc6ff;
  stroke-width: 3;
}
.nodes-layer .collapse-btn:focus {
  outline: none;
  stroke: #8fc6ff;
  stroke-width: 3;
}
</style>
