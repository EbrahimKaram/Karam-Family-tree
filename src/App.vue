<template>
  <div class="app-layout">
    <header class="topbar">
      <div class="brand">
        <h1>Karam <em>Family Tree</em></h1>
        <span class="brand-ar" aria-hidden="true">كرم</span>
      </div>

      <div class="search-wrap" ref="searchWrapRef">
        <svg class="search-icon" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
          <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/>
          <line x1="16.5" y1="16.5" x2="21" y2="21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
        <input
          v-model="searchQuery"
          class="search-input"
          placeholder="Search family…"
          @focus="searchOpen = true"
          @keydown.escape="clearSearch"
          @keydown.enter="goToFirstResult"
        />
        <ul v-if="searchOpen && searchResults.length" class="search-results">
          <li v-for="p in searchResults" :key="p.id" @click="goToPerson(p)">
            <span class="sr-name">{{ displayName(p) }}</span>
            <span class="sr-ar" v-if="p.first_name_ar || p.last_name_ar">
              {{ (p.first_name_ar || '') + ' ' + (p.last_name_ar || '') }}
            </span>
          </li>
        </ul>
        <p v-else-if="searchOpen && searchQuery.trim()" class="search-empty">No matches</p>
      </div>

      <div class="topbar-actions">
        <LoginButton />
        <button class="btn-ghost" @click="doUndo" :disabled="!canEdit || !canUndo" title="Undo last change">Undo</button>
        <button class="btn-ghost" @click="doRedo" :disabled="!canEdit || !canRedo" title="Redo">Redo</button>
        <button class="btn-primary" @click="onAddRootPerson" :disabled="!canEdit">+ Add Person</button>
        <button class="btn-ghost" @click="doReset" :disabled="!canEdit">Reset Data</button>
      </div>
    </header>

    <div v-if="authError" class="auth-error" role="alert">{{ authError }}</div>

    <main class="app-main">
      <div class="grain" aria-hidden="true"></div>
      <div v-if="!authReady" class="auth-gate">
        <p>Loading…</p>
      </div>
      <div v-else-if="mode === 'remote' && !user" class="auth-gate">
        <h2>Sign in to view the family tree</h2>
        <p>This tree is private to family members.</p>
        <LoginButton />
      </div>
      <template v-else>
      <FamilyTreeD3
        :data="treeData"
        :collapsed-ids="collapsedIds"
        :selected-person-id="selectedPersonId"
        :recenter-key="recenterKey"
        :focus-person-id="focusPersonId"
        :focus-key="focusKey"
        :editable="canEdit"
        @select-person="onSelectPerson"
        @add-child="onAddChild"
        @add-spouse="onAddSpouse"
        @add-parents="onAddParents"
        @delete-person="onDeletePerson"
        @remove-marriage="onRemoveMarriage"
        @toggle-collapse="onToggleCollapse"
      />

      <PersonSidebar
        v-if="selectedPerson"
        :person="selectedPerson"
        :marriages="selectedMarriages"
        :people="people"
        :editable="canEdit"
        @save="onSavePerson"
        @delete="onDeletePerson"
        @close="selectedPersonId = null"
        @add-marriage="onAddMarriageFromSidebar"
        @remove-marriage="onRemoveMarriage"
      />
      </template>
    </main>
  </div>
</template>

<script setup>
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import FamilyTreeD3 from './components/FamilyTreeD3.vue'
import PersonSidebar from './components/PersonSidebar.vue'
import LoginButton from './auth/LoginButton.vue'
import { useFamilyTree } from './family/useFamilyTree'
import { useAuth } from './auth/useAuth'
import { localRepository } from './family/localRepository'
import { createSupabaseRepository } from './family/supabaseRepository'
import { getSupabaseClient } from './lib/supabaseClient'

const auth = useAuth()
const { user, role, mode, authReady, authError } = auth

// Backend + permission seams: Supabase when configured, localStorage
// otherwise. canEdit is owned by useAuth (role-driven) and shared into
// the tree composable, so viewer/editor flips propagate everywhere.
const supabaseClient = getSupabaseClient()
const repository = supabaseClient ? createSupabaseRepository(supabaseClient) : localRepository

const {
  people,
  marriages,
  treeData,
  collapsedIds,
  selectedPersonId,
  canEdit,
  lastError,
  canUndo,
  canRedo,
  loadData,
  resetToSeed,
  updatePerson,
  addPerson,
  deletePerson,
  addChild,
  addSpouse,
  addMarriage,
  removeMarriage,
  addParents,
  toggleCollapse,
  getPersonById,
  getMarriagesForPerson,
  getSpouseInMarriage,
  undo,
  redo
} = useFamilyTree({ repository, canEdit: auth.canEdit })

function showGuardError(fallback) {
  alert(lastError.value || fallback)
}

onMounted(async () => {
  await auth.init()
  await loadData()
  window.addEventListener('click', closeSearch)
})

onBeforeUnmount(() => {
  window.removeEventListener('click', closeSearch)
})

const recenterKey = ref(0)
const focusPersonId = ref(null)
const focusKey = ref(0)

const searchQuery = ref('')
const searchOpen = ref(false)
const searchWrapRef = ref(null)

function closeSearch(e) {
  if (searchWrapRef.value && !searchWrapRef.value.contains(e.target)) {
    searchOpen.value = false
  }
}

function displayName(p) {
  return ((p.first_name || '') + ' ' + (p.last_name || '')).trim() || 'Unnamed'
}

const searchResults = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return []
  return people.value
    .filter(p => {
      const en = ((p.first_name || '') + ' ' + (p.last_name || '')).toLowerCase()
      const ar = (p.first_name_ar || '') + ' ' + (p.last_name_ar || '')
      return en.includes(q) || ar.includes(q)
    })
    .slice(0, 8)
})

function goToPerson(p) {
  selectedPersonId.value = p.id
  focusPersonId.value = p.id
  focusKey.value++
  searchOpen.value = false
  searchQuery.value = ''
}

function goToFirstResult() {
  if (searchResults.value.length) goToPerson(searchResults.value[0])
}

function clearSearch() {
  searchQuery.value = ''
  searchOpen.value = false
}

function doReset() {
  if (confirm('Reset the tree back to the seed data? Your edits will be lost.')) {
    resetToSeed()
    recenterKey.value++
  }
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
  if (!updatePerson(updated)) showGuardError('Could not save.')
  // keep sidebar open so user can continue editing
}

function doUndo() {
  if (!undo()) showGuardError('Nothing to undo.')
}

function doRedo() {
  if (!redo()) showGuardError('Nothing to redo.')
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
  if (!addSpouse(personId)) showGuardError('Could not add spouse.')
}

function onAddParents(personId) {
  if (!addParents(personId)) showGuardError('Could not add parents.')
}

function onToggleCollapse(personId) {
  toggleCollapse(personId)
}

function onAddMarriageFromSidebar(marriage) {
  if (!addMarriage(marriage)) showGuardError('Could not link spouse.')
}

function onRemoveMarriage(marriageId) {
  removeMarriage(marriageId)
}

function onAddRootPerson() {
  const p = addPerson({})
  if (!p) { showGuardError('Could not add person.'); return }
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
  background: var(--bg0);
}

.topbar {
  height: 62px;
  min-height: 62px;
  background: rgba(5, 8, 16, 0.88);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--line-soft);
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 0 20px;
  z-index: 50;
  position: relative;
}

.brand {
  display: flex;
  align-items: center;
  gap: 11px;
  user-select: none;
}

.brand h1 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 0.4px;
  color: var(--ink);
  white-space: nowrap;
}

.brand h1 em {
  font-style: normal;
  font-weight: 500;
  color: var(--muted);
}

.brand-ar {
  font-family: var(--font-arabic);
  font-size: 25px;
  line-height: 1;
  color: var(--amber);
  text-shadow: 0 0 14px rgba(245, 165, 36, 0.55);
  margin-left: 3px;
  transform: translateY(1px);
}

.search-wrap {
  position: relative;
  flex: 0 1 340px;
  margin: 0 auto;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 12px;
  color: var(--muted);
  pointer-events: none;
  flex: none;
}

.search-input {
  width: 100%;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 9px;
  color: var(--ink);
  font-family: inherit;
  font-size: 13px;
  padding: 8px 12px 8px 34px;
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.search-input::placeholder {
  color: var(--muted);
}

.search-input:focus {
  border-color: var(--amber);
  box-shadow: 0 0 0 3px rgba(245, 165, 36, 0.15);
}

.search-results {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  right: 0;
  margin: 0;
  padding: 6px;
  list-style: none;
  background: var(--panel);
  backdrop-filter: blur(14px);
  border: 1px solid var(--line);
  border-radius: 10px;
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.6);
  max-height: 320px;
  overflow-y: auto;
  z-index: 100;
}

.search-results li {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 8px 10px;
  border-radius: 7px;
  cursor: pointer;
}

.search-results li:hover {
  background: rgba(90, 169, 255, 0.1);
}

.sr-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
}

.sr-ar {
  font-size: 12px;
  color: var(--ink2);
}

.search-empty {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  right: 0;
  margin: 0;
  padding: 12px;
  font-size: 13px;
  color: var(--muted);
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 10px;
  text-align: center;
}

.topbar-actions {
  display: flex;
  gap: 10px;
  align-items: center;
  margin-left: auto;
  flex: none;
}

.btn-primary {
  background: linear-gradient(180deg, var(--amber-soft), var(--amber));
  border: none;
  color: #241503;
  padding: 8px 15px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  box-shadow: 0 2px 16px rgba(245, 165, 36, 0.35);
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}

.btn-primary:hover {
  transform: translateY(-1px);
  box-shadow: 0 4px 22px rgba(245, 165, 36, 0.5);
}

.btn-primary:active {
  transform: translateY(0);
}

.btn-ghost {
  background: transparent;
  border: 1px solid var(--line);
  color: var(--ink2);
  padding: 8px 15px;
  border-radius: 8px;
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.btn-ghost:hover {
  background: var(--card);
  color: var(--ink);
  border-color: #33477a;
}

.btn-ghost:disabled {
  opacity: 0.4;
  cursor: default;
}

.btn-primary:disabled {
  opacity: 0.4;
  cursor: default;
}

.app-main {
  display: flex;
  flex: 1;
  overflow: hidden;
  position: relative;
}

.auth-error {
  background: rgba(251, 113, 133, 0.12);
  border-bottom: 1px solid rgba(251, 113, 133, 0.4);
  color: var(--rose);
  font-size: 13px;
  padding: 8px 20px;
}

.auth-gate {
  margin: auto;
  text-align: center;
  color: var(--ink2);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  z-index: 20;
}

.auth-gate h2 {
  margin: 0;
  color: var(--ink);
  font-family: var(--font-display);
  font-size: 20px;
}

.auth-gate p {
  margin: 0;
  font-size: 14px;
}

/* faint parchment grain over the tree — aged-paper soul */
.grain {
  position: absolute;
  inset: 0;
  z-index: 10;
  pointer-events: none;
  opacity: 0.05;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E");
}
</style>
