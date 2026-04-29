<template>
  <div class="app-layout">
    <header class="topbar">
      <h1>Karam Family Tree</h1>
      <div class="topbar-actions">
        <button class="add-root-btn" @click="onAddRootPerson">+ Add Person</button>
        <button class="reset-btn" @click="doReset">Reset Data</button>
      </div>
    </header>

    <main class="app-main">
      <FamilyTreeD3
        :data="treeData"
        :collapsed-ids="collapsedIds"
        :selected-person-id="selectedPersonId"
        :recenter-key="recenterKey"
        @select-person="onSelectPerson"
        @add-child="onAddChild"
        @add-spouse="onAddSpouse"
        @add-parents="onAddParents"
        @delete-person="onDeletePerson"
        @toggle-collapse="onToggleCollapse"
      />

      <PersonSidebar
        v-if="selectedPerson"
        :person="selectedPerson"
        :marriages="selectedMarriages"
        :people="people"
        @save="onSavePerson"
        @delete="onDeletePerson"
        @close="selectedPersonId = null"
        @add-marriage="onAddMarriageFromSidebar"
      />
    </main>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import FamilyTreeD3 from './components/FamilyTreeD3.vue'
import PersonSidebar from './components/PersonSidebar.vue'
import { useFamilyTree } from './composables/useFamilyTree'

const {
  people,
  marriages,
  treeData,
  collapsedIds,
  selectedPersonId,
  loadData,
  resetToSeed,
  updatePerson,
  addPerson,
  deletePerson,
  addChild,
  addSpouse,
  addMarriage,
  addParents,
  toggleCollapse,
  getPersonById,
  getMarriagesForPerson,
  getSpouseInMarriage
} = useFamilyTree()

onMounted(() => loadData())

const recenterKey = ref(0)

function doReset() {
  resetToSeed()
  recenterKey.value++
}

const selectedPerson = computed(() =>
  selectedPersonId.value ? getPersonById(selectedPersonId.value) : null
)

const selectedMarriages = computed(() =>
  selectedPersonId.value ? getMarriagesForPerson(selectedPersonId.value) : []
)

function onSelectPerson(person) {
  selectedPersonId.value = person.id
}

function onSavePerson(updated) {
  updatePerson(updated)
  // keep sidebar open so user can continue editing
}

function onDeletePerson(id) {
  deletePerson(id)
}

function onAddChild(parentId) {
  const parent = getPersonById(parentId)
  if (!parent) return

  const ms = getMarriagesForPerson(parentId)
  if (ms.length) {
    const spouse = getSpouseInMarriage(ms[0], parentId)
    if (parent.gender === 'Male') {
      addChild(parentId, spouse ? spouse.id : null)
    } else {
      addChild(spouse ? spouse.id : null, parentId)
    }
  } else {
    if (parent.gender === 'Male') addChild(parentId, null)
    else addChild(null, parentId)
  }
}

function onAddSpouse(personId) {
  addSpouse(personId)
}

function onAddParents(personId) {
  addParents(personId)
}

function onToggleCollapse(personId) {
  toggleCollapse(personId)
}

function onAddMarriageFromSidebar(marriage) {
  addMarriage(marriage)
}

function onAddRootPerson() {
  const p = addPerson({})
  selectedPersonId.value = p.id
}
</script>

<style scoped>
.app-layout {
  display: flex;
  flex-direction: column;
  height: 100vh;
  width: 100vw;
  overflow: hidden;
}
.topbar {
  height: 54px;
  min-height: 54px;
  background: #1e293b;
  color: #f8fafc;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 20px;
}
.topbar h1 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}
.topbar-actions {
  display: flex;
  gap: 8px;
  align-items: center;
}
.add-root-btn {
  background: #2563eb;
  border: none;
  color: #fff;
  padding: 5px 12px;
  border-radius: 4px;
  font-size: 12px;
  cursor: pointer;
  font-weight: 500;
}
.add-root-btn:hover { background: #1d4ed8; }
.reset-btn {
  background: transparent;
  border: 1px solid #475569;
  color: #94a3b8;
  padding: 5px 12px;
  border-radius: 4px;
  font-size: 12px;
  cursor: pointer;
}
.reset-btn:hover {
  background: #334155;
  color: #e2e8f0;
}
.app-main {
  display: flex;
  flex: 1;
  overflow: hidden;
}
</style>
