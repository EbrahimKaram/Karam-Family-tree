<template>
  <div class="app-layout">
    <header class="topbar">
      <h1>Karam Family Tree</h1>
      <button class="reset-btn" @click="resetToSeed">Reset Data</button>
    </header>

    <main class="app-main">
      <FamilyTreeD3
        :data="treeData"
        :collapsed-ids="collapsedIds"
        :selected-person-id="selectedPersonId"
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
      />
    </main>
  </div>
</template>

<script setup>
import { computed, onMounted } from 'vue'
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
  deletePerson,
  addChild,
  addSpouse,
  addParents,
  toggleCollapse,
  getPersonById,
  getMarriagesForPerson,
  getSpouseInMarriage
} = useFamilyTree()

onMounted(() => loadData())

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
  selectedPersonId.value = null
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
