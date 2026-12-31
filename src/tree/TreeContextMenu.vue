<template>
  <div
    v-if="menu.visible"
    ref="menuRef"
    class="context-menu"
    :style="{ top: menu.y + 'px', left: menu.x + 'px' }"
    role="menu"
    aria-label="Person actions"
    @click.stop
    @keydown.esc.stop.prevent="$emit('close')"
    @keydown.up.prevent="moveFocus(-1)"
    @keydown.down.prevent="moveFocus(1)"
  >
    <button role="menuitem" @click="$emit('action', 'edit')">Edit details</button>
    <button role="menuitem" @click="$emit('action', 'addChild')">Add child</button>
    <button v-if="!menu.hasSpouse" role="menuitem" @click="$emit('action', 'addSpouse')">Add spouse</button>
    <button v-if="!menu.hasParents" role="menuitem" @click="$emit('action', 'addParents')">Add parents</button>
    <button v-if="menu.hasChildren" role="menuitem" @click="$emit('action', 'toggleCollapse')">
      {{ menu.isCollapsed ? 'Expand' : 'Collapse' }}
    </button>
    <button v-if="menu.canRemoveMarriage" role="menuitem" class="danger" @click="$emit('action', 'removeMarriage')">Remove marriage</button>
    <button role="menuitem" class="danger" @click="$emit('action', 'delete')">Delete</button>
  </div>
</template>

<script setup>
import { nextTick, ref, watch } from 'vue'

// Presentational only: visibility/position/flags in, action name out.
// Confirm dialogs + emits stay in the parent (FamilyTreeD3 ctxAction).
const props = defineProps({
  menu: { type: Object, required: true }
})

defineEmits(['action', 'close'])

const menuRef = ref(null)

watch(() => props.menu.visible, (visible) => {
  if (visible) nextTick(() => menuRef.value?.querySelector('button')?.focus())
})

function moveFocus(direction) {
  const buttons = [...(menuRef.value?.querySelectorAll('button') || [])]
  if (!buttons.length) return
  const current = buttons.indexOf(document.activeElement)
  const next = current < 0 ? 0 : (current + direction + buttons.length) % buttons.length
  buttons[next].focus()
}
</script>

<style scoped>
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
.context-menu button:focus-visible {
  outline: 2px solid rgba(90, 169, 255, 0.65);
  outline-offset: -2px;
  background: rgba(90, 169, 255, 0.12);
}
.context-menu button.danger { color: var(--rose); }
.context-menu button.danger:hover { background: rgba(251, 113, 133, 0.12); }
</style>
