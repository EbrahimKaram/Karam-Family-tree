<template>
  <div
    v-if="menu.visible"
    class="context-menu"
    :style="{ top: menu.y + 'px', left: menu.x + 'px' }"
    @click.stop
  >
    <button @click="$emit('action', 'addChild')">Add child</button>
    <button v-if="!menu.hasSpouse" @click="$emit('action', 'addSpouse')">Add spouse</button>
    <button v-if="!menu.hasParents" @click="$emit('action', 'addParents')">Add parents</button>
    <button v-if="menu.hasChildren" @click="$emit('action', 'toggleCollapse')">
      {{ menu.isCollapsed ? 'Expand' : 'Collapse' }}
    </button>
    <button v-if="menu.canRemoveMarriage" class="danger" @click="$emit('action', 'removeMarriage')">Remove marriage</button>
    <button class="danger" @click="$emit('action', 'delete')">Delete</button>
  </div>
</template>

<script setup>
// Presentational only: visibility/position/flags in, action name out.
// Confirm dialogs + emits stay in the parent (FamilyTreeD3 ctxAction).
defineProps({
  menu: { type: Object, required: true }
})

defineEmits(['action'])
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
.context-menu button.danger { color: var(--rose); }
.context-menu button.danger:hover { background: rgba(251, 113, 133, 0.12); }
</style>
