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
          aria-label="Search family"
          role="combobox"
          aria-autocomplete="list"
          aria-controls="family-search-results"
          :aria-expanded="searchOpen && Boolean(searchResults.length)"
          :aria-activedescendant="activeSearchId"
          @focus="searchOpen = true"
          @keydown.escape="clearSearch"
          @keydown.enter.prevent="chooseSearchResult"
          @keydown.down.prevent="moveSearchResult(1)"
          @keydown.up.prevent="moveSearchResult(-1)"
        />
        <ul
          v-if="searchOpen && searchResults.length"
          id="family-search-results"
          class="search-results"
          role="listbox"
          aria-label="Family search results"
        >
          <li
            v-for="(p, index) in searchResults"
            :id="'family-search-option-' + p.id"
            :key="p.id"
            role="option"
            :aria-selected="index === activeSearchIndex"
            :class="{ active: index === activeSearchIndex }"
            @mousedown.prevent
            @mousemove="activeSearchIndex = index"
            @click="goToPerson(p, 'pointer')"
          >
            <span class="sr-name">{{ displayName(p) }}</span>
            <span class="sr-ar" v-if="p.first_name_ar || p.last_name_ar">
              {{ (p.first_name_ar || '') + ' ' + (p.last_name_ar || '') }}
              <template v-if="p.gender === 'Female' && p.maiden_name_ar"> · {{ p.maiden_name_ar }}</template>
            </span>
          </li>
        </ul>
        <p v-else-if="searchOpen && searchQuery.trim()" class="search-empty">No matches</p>
      </div>

      <div class="topbar-actions">
        <select
          v-if="canSwitchInteractionMode"
          class="btn-ghost mode-toggle"
          :class="interactionMode"
          :value="interactionMode"
          aria-label="Interaction mode"
          title="Choose an interaction mode"
          @change="changeInteractionMode"
        >
          <option v-if="role === 'admin'" value="admin">Admin mode</option>
          <option v-if="role === 'admin' || role === 'editor'" value="editor">Editor mode</option>
          <option value="viewer">Viewer mode</option>
        </select>
        <button class="btn-ghost" @click="doUndo" :disabled="!canEdit || !canUndo" title="Undo last change">Undo</button>
        <button class="btn-ghost" @click="doRedo" :disabled="!canEdit || !canRedo" title="Redo">Redo</button>
        <button class="btn-primary" @click="onAddRootPerson" :disabled="!canEdit || loadState !== 'ready'">+ Add Person</button>
        <button v-if="mode === 'local'" class="btn-ghost" @click="doReset" :disabled="!canEdit || loadState !== 'ready'">Reset Data</button>
      </div>
      <div class="account-area">
        <LoginButton />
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
      <div v-else-if="mode === 'remote' && !canView" class="auth-gate">
        <h2>Access not available</h2>
        <p>This Google account's name does not end in Karam. Contact an admin if you should have access.</p>
        <LoginButton />
      </div>
      <div v-else-if="loadState === 'error'" class="auth-gate" role="alert">
        <h2>Couldn't load the family tree</h2>
        <p>Nothing was changed. Check your connection and try again.</p>
        <button type="button" class="btn-primary" @click="loadData">Try again</button>
      </div>
      <div v-else-if="loadState !== 'ready'" class="auth-gate">
        <p>Loading…</p>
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
        :can-view-admin-fields="canViewAdminFields"
        :is-new="isNewPerson"
        :autofocus="editorAutofocus"
        :saving="photoSaving"
        @save="onSavePerson"
        @delete="onDeletePerson"
        @close="onCloseSidebar"
        @dirty-change="editorDirty = $event"
        @add-marriage="onAddMarriageFromSidebar"
        @remove-marriage="onRemoveMarriage"
      />
      </template>
    </main>

    <div
      v-if="feedback"
      class="feedback-toast"
      :class="feedback.type"
      :role="feedback.type === 'error' ? 'alert' : 'status'"
      aria-live="polite"
    >
      {{ feedback.message }}
      <button type="button" aria-label="Dismiss message" @click="feedback = null">&times;</button>
    </div>

    <ConfirmDialog
      v-if="confirmation"
      :title="confirmation.title"
      :message="confirmation.message"
      :confirm-label="confirmation.confirmLabel"
      :cancel-label="confirmation.cancelLabel"
      :danger="confirmation.danger"
      @confirm="confirmPendingAction"
      @cancel="confirmation = null"
    />
  </div>
</template>

<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import FamilyTreeD3 from './components/FamilyTreeD3.vue'
import PersonSidebar from './components/PersonSidebar.vue'
import ConfirmDialog from './components/ConfirmDialog.vue'
import LoginButton from './auth/LoginButton.vue'
import { useFamilyTree } from './family/useFamilyTree'
import { useAuth } from './auth/useAuth'
import { localRepository } from './family/localRepository'
import { createSupabaseRepository } from './family/supabaseRepository'
import { getSupabaseClient } from './lib/supabaseClient'
import { createPersonDraft, personDisplayName } from './family/personForm'

const auth = useAuth()
const {
  user,
  role,
  mode,
  authReady,
  authError,
  canView,
  canViewAdminFields,
  interactionMode,
  canSwitchInteractionMode,
  setInteractionMode
} = auth

// Backend + permission seams: Supabase when configured, localStorage
// otherwise. canEdit is owned by useAuth (role + interaction mode) and
// shared into the tree composable, so mode flips propagate everywhere.
const supabaseClient = getSupabaseClient()
const repository = supabaseClient
  ? createSupabaseRepository(supabaseClient, { canViewAdminFields })
  : localRepository

const {
  people,
  marriages,
  treeData,
  collapsedIds,
  selectedPersonId,
  canEdit,
  lastError,
  loadState,
  canUndo,
  canRedo,
  loadData,
  unload,
  resetToSeed,
  stopSyncing,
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
} = useFamilyTree({
  repository,
  canEdit: auth.canEdit,
  canViewAdminFields
})

function showGuardError(fallback) {
  showFeedback(lastError.value || fallback, 'error')
}

onMounted(async () => {
  window.addEventListener('click', closeSearch)
  await auth.init()
})

onBeforeUnmount(() => {
  stopSyncing()
  window.removeEventListener('click', closeSearch)
  clearTimeout(feedbackTimer)
})

const recenterKey = ref(0)
const focusPersonId = ref(null)
const focusKey = ref(0)

const searchQuery = ref('')
const searchOpen = ref(false)
const searchWrapRef = ref(null)
const activeSearchIndex = ref(-1)
const draftPerson = ref(null)
const feedback = ref(null)
const confirmation = ref(null)
const editorDirty = ref(false)
const editorAutofocus = ref(false)
let feedbackTimer = 0
const photoSaving = ref(false)

watch(searchQuery, () => {
  activeSearchIndex.value = -1
})

watch(lastError, (message) => {
  if (message) showFeedback(message, 'error')
})

// Access can arrive or end at any time (role lookup, sign-in or sign-out in
// any tab): load when it arrives, drop data and live updates when it ends.
watch(
  [() => authReady.value && canView.value, canViewAdminFields],
  ([allowed]) => {
    if (allowed) {
      loadData()
      return
    }
    unload()
    closeEditor()
    confirmation.value = null
  },
  { immediate: true }
)

function closeSearch(e) {
  if (searchWrapRef.value && !searchWrapRef.value.contains(e.target)) {
    searchOpen.value = false
  }
}

function displayName(p) {
  return personDisplayName(p)
}

const searchResults = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return []
  return people.value
    .filter(p => {
      const en = ((p.first_name || '') + ' ' + (p.last_name || '')).toLowerCase()
      const ar = (p.first_name_ar || '') + ' ' + (p.last_name_ar || '')
      const maiden = p.gender === 'Female'
        ? ((p.maiden_name || '') + ' ' + (p.maiden_name_ar || '')).toLowerCase()
        : ''
      return en.includes(q) || ar.includes(q) || maiden.includes(q)
    })
    .slice(0, 8)
})

function goToPerson(p, source = 'keyboard') {
  guardEditorTransition(() => {
    draftPerson.value = null
    selectedPersonId.value = p.id
    editorAutofocus.value = source === 'keyboard'
    focusPersonId.value = p.id
    focusKey.value++
    searchOpen.value = false
    searchQuery.value = ''
  })
}

const activeSearchId = computed(() => {
  const person = searchResults.value[activeSearchIndex.value]
  return person ? 'family-search-option-' + person.id : undefined
})

function moveSearchResult(direction) {
  if (!searchResults.value.length) return
  searchOpen.value = true
  const last = searchResults.value.length - 1
  if (activeSearchIndex.value === -1) {
    activeSearchIndex.value = direction > 0 ? 0 : last
  } else {
    activeSearchIndex.value = (activeSearchIndex.value + direction + searchResults.value.length) % searchResults.value.length
  }
  requestAnimationFrame(() => {
    document.getElementById(activeSearchId.value)?.scrollIntoView({ block: 'nearest' })
  })
}

function chooseSearchResult() {
  const person = searchResults.value[activeSearchIndex.value] || searchResults.value[0]
  if (person) goToPerson(person, 'keyboard')
}

function clearSearch() {
  searchQuery.value = ''
  searchOpen.value = false
  activeSearchIndex.value = -1
}

function doReset() {
  requestConfirmation({
    title: 'Reset family tree?',
    message: 'This restores the original example data. Your browser data will be replaced, but you can undo the reset immediately.',
    confirmLabel: 'Reset data',
    danger: true
  }, () => {
    if (resetToSeed()) {
      draftPerson.value = null
      recenterKey.value++
      showFeedback('Family tree reset.', 'success')
    } else {
      showGuardError('Could not reset data.')
    }
  })
}

const selectedPerson = computed(() => {
  if (draftPerson.value) return draftPerson.value
  return selectedPersonId.value ? getPersonById(selectedPersonId.value) : null
})

const isNewPerson = computed(() => Boolean(draftPerson.value))

// A person deleted elsewhere takes the editor with it, typed changes included.
watch(selectedPerson, (person) => {
  if (!person) editorDirty.value = false
})

const selectedMarriages = computed(() => {
  if (!selectedPersonId.value || draftPerson.value) return []
  return getMarriagesForPerson(selectedPersonId.value)
})

function onSelectPerson(person, source = 'pointer') {
  if (!draftPerson.value && selectedPersonId.value === person.id) return
  guardEditorTransition(() => {
    draftPerson.value = null
    selectedPersonId.value = person.id
    editorAutofocus.value = source === 'keyboard'
  })
}

async function onSavePerson(updated, photoFile) {
  lastError.value = ''
  if (draftPerson.value) {
    const { id: _draftId, ...draft } = updated
    const created = addPerson(draft)
    if (!created) {
      showGuardError('Could not add person.')
      return
    }
    draftPerson.value = null
    selectedPersonId.value = created.id
    editorDirty.value = false
    showFeedback(personDisplayName(created) + ' added.', 'success')
    return
  }
  let personToSave = updated
  if (photoFile) {
    photoSaving.value = true
    try {
      const photoUrl = await repository.uploadPhoto(updated.id, photoFile)
      personToSave = { ...updated, photo_url: photoUrl }
    } catch (error) {
      showFeedback(error instanceof Error ? error.message : 'Could not upload photo.', 'error')
      return
    } finally {
      photoSaving.value = false
    }
  }
  if (!updatePerson(personToSave)) {
    showGuardError('Could not save.')
    return
  }
  showFeedback(personDisplayName(personToSave) + ' saved.', 'success')
  editorDirty.value = false
}

function doUndo() {
  guardEditorTransition(() => {
    if (!undo()) {
      showGuardError('Nothing to undo.')
      return
    }
    showFeedback('Last change undone.', 'success')
  })
}

function doRedo() {
  guardEditorTransition(() => {
    if (!redo()) {
      showGuardError('Nothing to redo.')
      return
    }
    showFeedback('Change restored.', 'success')
  })
}

function changeInteractionMode(event) {
  const select = event.currentTarget
  const nextMode = select.value
  select.value = interactionMode.value
  if (nextMode === interactionMode.value) return
  guardEditorTransition(() => {
    if (nextMode === 'viewer' && isNewPerson.value) closeEditor()
    setInteractionMode(nextMode)
  })
}

function onDeletePerson(id) {
  const person = getPersonById(id)
  if (!person) return
  requestConfirmation({
    title: 'Delete ' + personDisplayName(person) + '?',
    message: 'This removes the person and their marriage links. Parent references on their children are cleared. You can undo this action.',
    confirmLabel: 'Delete person',
    danger: true
  }, () => {
    if (deletePerson(id)) showFeedback(personDisplayName(person) + ' deleted.', 'success')
    else showGuardError('Could not delete person.')
  })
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
  if (!addMarriage(marriage)) {
    showGuardError('Could not link spouse.')
    return
  }
  showFeedback('Marriage linked.', 'success')
}

function onRemoveMarriage(marriageId) {
  const marriage = marriages.value.find(m => m.id === marriageId)
  const spouseNames = marriage
    ? [getPersonById(marriage.person_a_id), getPersonById(marriage.person_b_id)]
        .filter(Boolean)
        .map(personDisplayName)
        .join(' and ')
    : 'these people'
  requestConfirmation({
    title: 'Remove marriage?',
    message: 'Remove the marriage for ' + spouseNames + '? Children stay linked to their parents.',
    confirmLabel: 'Remove marriage',
    danger: true
  }, () => {
    if (removeMarriage(marriageId)) showFeedback('Marriage removed.', 'success')
    else showGuardError('Could not remove marriage.')
  })
}

function onAddRootPerson() {
  guardEditorTransition(() => {
    selectedPersonId.value = null
    draftPerson.value = createPersonDraft()
    editorAutofocus.value = false
  })
}

function onCloseSidebar(dirty) {
  editorDirty.value = dirty
  if (!dirty) {
    closeEditor()
    return
  }
  requestConfirmation({
    title: draftPerson.value ? 'Discard new person?' : 'Discard unsaved changes?',
    message: 'Changes in the editor have not been saved.',
    cancelLabel: 'Keep editing',
    confirmLabel: 'Discard changes',
    danger: true
  }, closeEditor)
}

function closeEditor() {
  editorDirty.value = false
  editorAutofocus.value = false
  draftPerson.value = null
  selectedPersonId.value = null
}

function guardEditorTransition(action) {
  if (!editorDirty.value) {
    action()
    return
  }
  requestConfirmation({
    title: 'Discard unsaved changes?',
    message: 'Leave the editor and discard the changes you have not saved?',
    cancelLabel: 'Keep editing',
    confirmLabel: 'Discard changes',
    danger: true
  }, () => {
    closeEditor()
    action()
  })
}

function requestConfirmation(options, action) {
  confirmation.value = {
    cancelLabel: 'Cancel',
    ...options,
    action
  }
}

function confirmPendingAction() {
  const action = confirmation.value?.action
  confirmation.value = null
  action?.()
}

function showFeedback(message, type = 'success') {
  clearTimeout(feedbackTimer)
  feedback.value = { message, type }
  feedbackTimer = setTimeout(() => { feedback.value = null }, type === 'error' ? 6000 : 3200)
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
  min-width: 220px;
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

.account-area {
  display: flex;
  align-items: center;
  flex: none;
  min-width: 0;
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

.search-results li.active {
  background: rgba(90, 169, 255, 0.16);
  outline: 1px solid rgba(90, 169, 255, 0.35);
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
  box-shadow: 0 4px 22px rgba(245, 165, 36, 0.5);
}

.btn-primary:active {
  filter: brightness(0.96);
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
  background-color: var(--card);
  color: var(--ink);
  border-color: #33477a;
}

.btn-ghost:disabled {
  opacity: 0.4;
  cursor: default;
}

.mode-toggle {
  appearance: none;
  -webkit-appearance: none;
  padding-right: 34px;
  cursor: pointer;
  color-scheme: dark;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='m1.5 1.5 4.5 4.5 4.5-4.5' fill='none' stroke='%23c7ccd8' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 11px center;
  background-size: 10px 7px;
}
.mode-toggle.admin {
  color: #86efac;
  border-color: rgba(134, 239, 172, 0.5);
  background-color: rgba(134, 239, 172, 0.1);
}
.mode-toggle.editor {
  color: var(--amber);
  border-color: rgba(245, 165, 36, 0.5);
  background-color: rgba(245, 165, 36, 0.1);
}
.mode-toggle.viewer {
  color: var(--ink2);
  background-color: var(--card);
}
.mode-toggle option {
  color: var(--ink);
  background: var(--panel);
}
.mode-toggle option:checked {
  color: var(--bg1);
  background: var(--amber);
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

.feedback-toast {
  position: fixed;
  left: 50%;
  bottom: 18px;
  transform: translateX(-50%);
  z-index: 180;
  max-width: min(520px, calc(100vw - 32px));
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 11px 14px;
  color: var(--ink);
  background: rgba(13, 22, 40, 0.97);
  border: 1px solid rgba(90, 169, 255, 0.45);
  border-radius: 10px;
  box-shadow: 0 14px 45px rgba(0, 0, 0, 0.45);
  font-size: 13px;
}

.feedback-toast.error {
  border-color: rgba(251, 113, 133, 0.55);
}

.feedback-toast button {
  border: 0;
  background: none;
  color: var(--ink2);
  padding: 0 3px;
  font-size: 20px;
  cursor: pointer;
}

@media (max-width: 1220px) {
  .topbar {
    height: auto;
    min-height: 62px;
    padding: 10px 14px;
    flex-wrap: wrap;
    gap: 10px 14px;
  }
  .search-wrap {
    flex: 1 1 260px;
    min-width: 200px;
    max-width: none;
    margin: 0;
  }
  .topbar-actions {
    order: 4;
    width: 100%;
    margin-left: 0;
    justify-content: flex-end;
  }
  .account-area {
    order: 3;
    margin-left: auto;
  }
}

@media (max-width: 600px) {
  .topbar {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    padding: 8px 10px;
    gap: 8px 10px;
  }
  .brand {
    grid-column: 1;
    grid-row: 1;
    gap: 6px;
  }
  .brand h1 {
    font-size: 15px;
  }
  .brand h1 em,
  .brand-ar {
    display: none;
  }
  .search-wrap {
    grid-column: 1 / -1;
    grid-row: 2;
    min-width: 0;
    width: 100%;
  }
  .search-input {
    min-height: 40px;
    font-size: 16px;
  }
  .topbar-actions {
    grid-column: 1 / -1;
    grid-row: 3;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 6px;
  }
  .account-area {
    grid-column: 2;
    grid-row: 1;
    justify-self: end;
    max-width: 100%;
  }
  .btn-ghost,
  .btn-primary {
    min-width: max-content;
    min-height: 38px;
    padding: 6px 9px;
    font-size: 11px;
    white-space: nowrap;
  }
  .mode-toggle {
    min-width: 0;
    width: auto;
    padding-right: 30px;
  }
  .feedback-toast {
    bottom: 72px;
  }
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
