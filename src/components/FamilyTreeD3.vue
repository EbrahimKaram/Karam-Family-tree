<template>
  <div class="tree-container" ref="containerRef">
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
      <button class="danger" @click="ctxAction('delete')">Delete</button>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import * as d3 from 'd3'
import { buildFamilyTree } from '../utils/buildFamilyTree'
import { avatarPlaceholder } from '../utils/avatarPlaceholder'

const props = defineProps({
  data: { type: Object, required: true },
  collapsedIds: { type: Object, default: () => new Set() },
  selectedPersonId: { type: String, default: null },
  recenterKey: { type: Number, default: 0 }
})

const emit = defineEmits([
  'select-person',
  'add-child',
  'add-spouse',
  'add-parents',
  'delete-person',
  'toggle-collapse'
])

const containerRef = ref(null)
const svgRef = ref(null)

const ctx = ref({ visible: false, x: 0, y: 0, personId: null, collapseId: null, hasChildren: false, isCollapsed: false })

function closeCtx() { ctx.value.visible = false }

function ctxAction(action) {
  const id = ctx.value.personId
  closeCtx()
  if (!id) return
  if (action === 'addChild') emit('add-child', id)
  else if (action === 'addSpouse') emit('add-spouse', id)
  else if (action === 'addParents') emit('add-parents', id)
  else if (action === 'toggleCollapse') emit('toggle-collapse', ctx.value.collapseId || id)
  else if (action === 'delete') {
    if (confirm('Delete this person?')) emit('delete-person', id)
  }
}

let svg, defs, zoomG, zoomBehavior
let isFirstRender = true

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

function addShadowFilter(defsEl) {
  const f = defsEl.append('filter').attr('id', 'card-shadow')
    .attr('x', '-30%').attr('y', '-30%').attr('width', '160%').attr('height', '160%')
  f.append('feGaussianBlur').attr('in', 'SourceAlpha').attr('stdDeviation', 3).attr('result', 'blur')
  f.append('feOffset').attr('in', 'blur').attr('dx', 0).attr('dy', 2).attr('result', 'off')
  const ct = f.append('feComponentTransfer')
  ct.append('feFuncA').attr('type', 'linear').attr('slope', 0.18)
  const merge = f.append('feMerge')
  merge.append('feMergeNode')
  merge.append('feMergeNode').attr('in', 'SourceGraphic')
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
  render()
})

onBeforeUnmount(() => {
  window.removeEventListener('click', closeCtx)
})

watch(() => props.data, render, { deep: true })
watch(() => props.collapsedIds, render, { deep: true })
watch(() => props.selectedPersonId, render)
watch(() => props.recenterKey, (val, old) => { if (val !== old) { render(); centerTree() } })

function render() {
  if (!zoomG) return
  zoomG.selectAll('*').remove()
  defs.selectAll('.person-clip').remove()

  const { nodes, links, nodeWidth: NW, nodeHeight: NH } = buildFamilyTree(
    props.data.people,
    props.data.marriages,
    props.collapsedIds
  )

  if (!nodes.length) return

  const hw = NW / 2
  const hh = NH / 2

  // draw links
  const linkG = zoomG.append('g').attr('class', 'links-layer')
  links.forEach(link => {
    if (link.type === 'marriage') {
      linkG.append('line')
        .attr('x1', link.x1).attr('y1', link.y1)
        .attr('x2', link.x2).attr('y2', link.y2)
        .attr('stroke', '#e91e63').attr('stroke-width', 2.5)
        .attr('stroke-dasharray', '6,3')
    } else if (link.type === 'family') {
      const { parentX, parentY, coupleY, children } = link
      const xs = children.map(c => c.x)
      const minX = Math.min(...xs)
      const maxX = Math.max(...xs)
      const midY = parentY + (children[0].y - parentY) / 2

      // if couple: draw grey connector from couple midpoint down through the card gap
      if (coupleY != null) {
        linkG.append('line')
          .attr('x1', parentX).attr('y1', coupleY)
          .attr('x2', parentX).attr('y2', parentY)
          .attr('stroke', '#94a3b8').attr('stroke-width', 2)
      }

      // vertical trunk from card bottom to midY
      linkG.append('line')
        .attr('x1', parentX).attr('y1', parentY)
        .attr('x2', parentX).attr('y2', midY)
        .attr('stroke', '#94a3b8').attr('stroke-width', 2)

      // horizontal bar spanning all children
      if (children.length > 1) {
        linkG.append('line')
          .attr('x1', minX).attr('y1', midY)
          .attr('x2', maxX).attr('y2', midY)
          .attr('stroke', '#94a3b8').attr('stroke-width', 2)
      }

      // vertical drop per child
      children.forEach(child => {
        linkG.append('line')
          .attr('x1', child.x).attr('y1', midY)
          .attr('x2', child.x).attr('y2', child.y)
          .attr('stroke', '#94a3b8').attr('stroke-width', 2)
      })
    }
  })

  // draw nodes
  const nodeG = zoomG.append('g').attr('class', 'nodes-layer')
  const groups = nodeG.selectAll('g.node')
    .data(nodes, d => d.id)
    .enter()
    .append('g')
    .attr('class', 'node')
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
      ctx.value = {
        visible: true,
        x: event.clientX - rect.left + 4,
        y: event.clientY - rect.top + 4,
        personId: d.id,
        collapseId: d.collapseId,
        hasChildren: d.hasChildren,
        isCollapsed: d.isCollapsed
      }
    })

  // card bg
  groups.append('rect')
    .attr('x', -hw).attr('y', -hh)
    .attr('width', NW).attr('height', NH)
    .attr('rx', 10).attr('ry', 10)
    .attr('fill', '#fff')
    .attr('stroke', d => d.id === props.selectedPersonId ? '#2563eb' : '#e2e8f0')
    .attr('stroke-width', d => d.id === props.selectedPersonId ? 2.5 : 1)
    .style('filter', 'url(#card-shadow)')

  // gender strip
  groups.append('rect')
    .attr('x', -hw).attr('y', -hh)
    .attr('width', 5).attr('height', NH)
    .attr('rx', 3)
    .attr('fill', d => d.person.gender === 'Female' ? '#e91e63' : '#1976d2')

  // photo circle bg
  groups.append('circle')
    .attr('cx', 0).attr('cy', -hh + 30)
    .attr('r', 20)
    .attr('fill', d => d.person.gender === 'Female' ? '#fce4ec' : '#e3f2fd')
    .attr('stroke', d => d.person.gender === 'Female' ? '#e91e63' : '#1976d2')
    .attr('stroke-width', 1.5)

  // photo image with clip
  groups.each(function (d) {
    const g = d3.select(this)
    const photoY = -hh + 30
    const clipId = 'clip-photo-' + d.id.replace(/[^a-zA-Z0-9]/g, '_')

    defs.append('clipPath').attr('class', 'person-clip').attr('id', clipId)
      .append('circle').attr('cx', 0).attr('cy', photoY).attr('r', 18)

    g.append('image')
      .attr('x', -18).attr('y', photoY - 18)
      .attr('width', 36).attr('height', 36)
      .attr('href', d.person.photo_url || avatarPlaceholder(d.person.gender))
      .attr('clip-path', 'url(#' + clipId + ')')
      .attr('preserveAspectRatio', 'xMidYMid slice')
  })

  // English name
  groups.append('text')
    .attr('y', -hh + 62)
    .attr('text-anchor', 'middle')
    .attr('font-size', '13px')
    .attr('font-weight', '600')
    .attr('fill', '#1e293b')
    .text(d => {
      const name = ((d.person.first_name || '') + ' ' + (d.person.last_name || '')).trim() || 'Unnamed'
      return name.length > 18 ? name.slice(0, 17) + '…' : name
    })

  // Arabic name
  groups.append('text')
    .attr('y', -hh + 80)
    .attr('text-anchor', 'middle')
    .attr('font-size', '12px')
    .attr('fill', '#64748b')
    .attr('direction', 'rtl')
    .text(d => {
      const name = ((d.person.first_name_ar || '') + ' ' + (d.person.last_name_ar || '')).trim()
      return name.length > 20 ? name.slice(0, 19) + '…' : name
    })

  // DOB
  groups.append('text')
    .attr('y', -hh + 97)
    .attr('text-anchor', 'middle')
    .attr('font-size', '11px')
    .attr('fill', '#94a3b8')
    .text(d => d.person.birthday || '')

  // collapse indicator — only on primary (left) person so it appears centered in the couple gap
  groups.filter(d => d.hasChildren && d.isPrimary)
    .append('circle')
    .attr('cx', d => d.collapseIndicatorOffsetX).attr('cy', hh + 2)
    .attr('r', 8)
    .attr('fill', d => d.isCollapsed ? '#64748b' : '#fff')
    .attr('stroke', '#94a3b8')
    .attr('stroke-width', 1)
    .style('cursor', 'pointer')
    .on('click', (event, d) => {
      event.stopPropagation()
      emit('toggle-collapse', d.collapseId)
    })

  groups.filter(d => d.hasChildren && d.isPrimary)
    .append('text')
    .attr('x', d => d.collapseIndicatorOffsetX).attr('y', hh + 6)
    .attr('text-anchor', 'middle')
    .attr('font-size', '10px')
    .attr('fill', d => d.isCollapsed ? '#fff' : '#64748b')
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
  background: #f8fafc;
  overflow: hidden;
}
.tree-container svg {
  display: block;
}
.hint {
  position: absolute;
  top: 10px;
  left: 10px;
  font-size: 12px;
  color: #64748b;
  background: rgba(255,255,255,0.85);
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 5px 10px;
  pointer-events: none;
  z-index: 5;
}
.context-menu {
  position: absolute;
  background: #fff;
  border: 1px solid #d1d5db;
  box-shadow: 0 4px 12px rgba(0,0,0,0.15);
  border-radius: 6px;
  display: flex;
  flex-direction: column;
  z-index: 100;
  min-width: 140px;
  overflow: hidden;
}
.context-menu button {
  background: none;
  border: none;
  padding: 9px 14px;
  text-align: left;
  cursor: pointer;
  font-size: 13px;
  color: #1e293b;
}
.context-menu button:hover { background: #f1f5f9; }
.context-menu button.danger { color: #dc2626; }
.context-menu button.danger:hover { background: #fef2f2; }
</style>
