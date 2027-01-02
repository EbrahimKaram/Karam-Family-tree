<template>
  <aside
    ref="sidebarRef"
    class="sidebar"
    tabindex="-1"
    aria-labelledby="person-panel-title"
    @click.stop
    @keydown.esc.stop.prevent="requestClose"
  >
    <div class="sidebar-header">
      <h2 id="person-panel-title">{{ panelTitle }}</h2>
      <button ref="closeRef" class="close-btn" type="button" :aria-label="'Close ' + panelTitle.toLowerCase()" @click="requestClose">&times;</button>
    </div>

    <div class="sidebar-body">
      <p v-if="!editable" class="empty">Viewer mode — editing is disabled.</p>
      <fieldset :disabled="!editable || saving" class="fields">
      <section class="field-group">
        <h3>English Name</h3>
        <label><span>First Name</span><input v-model="form.first_name" autocomplete="given-name" /></label>
        <label><span>Last Name</span><input v-model="form.last_name" autocomplete="family-name" /></label>
        <label v-if="form.gender === 'Female'">
          <span>Maiden / Birth Surname</span>
          <input v-model="form.maiden_name" autocomplete="off" placeholder="Optional" />
        </label>
      </section>

      <section class="field-group">
        <h3>Arabic Name</h3>
        <div class="arabic-field">
          <label class="arabic-field-label" for="first-name-ar">الاسم الأول</label>
          <ArabicNameInput
            id="first-name-ar"
            v-model="form.first_name_ar"
            :known-names="knownFirstNames"
          />
        </div>
        <div v-if="form.gender === 'Female'" class="arabic-field">
          <label class="arabic-field-label" for="maiden-name-ar">اسم العائلة قبل الزواج</label>
          <ArabicNameInput
            id="maiden-name-ar"
            v-model="form.maiden_name_ar"
            :known-names="knownLastNames"
          />
        </div>
        <div class="arabic-field">
          <label class="arabic-field-label" for="last-name-ar">اسم العائلة</label>
          <ArabicNameInput
            id="last-name-ar"
            v-model="form.last_name_ar"
            :known-names="knownLastNames"
          />
        </div>
      </section>

      <section class="field-group">
        <h3>Details</h3>
        <label>
          <span>Gender</span>
          <select v-model="form.gender">
            <option value="Male">Male</option>
            <option value="Female">Female</option>
          </select>
        </label>
        <label>
          <span>Date of Birth</span>
          <div class="dob-row">
            <input type="date" v-model="form.birthday" />
            <button v-if="form.birthday" type="button" class="mini-clear" @click="form.birthday = ''">Clear</button>
          </div>
        </label>
        <label v-if="canViewAdminFields"><span>Religion</span><input v-model="form.religion" /></label>
        <label v-if="canViewAdminFields"><span>National ID</span><input v-model="form.national_id" /></label>
        <label v-if="canViewAdminFields"><span>Registration</span><input v-model="form.registration" /></label>
      </section>

      <section class="field-group">
        <h3>Photo</h3>
        <label><span>Photo URL</span><input v-model="form.photo_url" placeholder="https://..." /></label>
        <template v-if="!isNew">
          <label>
            <span>Upload image</span>
            <input
              ref="photoInput"
              class="photo-file-input"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              @change="selectPhoto"
            />
          </label>
          <div v-if="photoFile" class="photo-selection">
            <span>{{ photoFile.name }}</span>
            <button type="button" @click="clearPhotoSelection">Clear</button>
          </div>
          <p class="photo-hint">JPEG, PNG, WebP, or GIF; maximum 5 MB. Uploads replace the URL above when saved.</p>
        </template>
        <p v-else class="empty">Save this person before uploading a photo.</p>
      </section>

      <section class="field-group">
        <h3>Notes</h3>
        <textarea v-model="form.notes" rows="3"></textarea>
      </section>

      <section class="field-group">
        <h3>Marriages</h3>
        <p v-if="isNew" class="empty">Save this person before linking a spouse.</p>
        <template v-else>
          <ul v-if="marriageList.length" class="marriage-list">
            <li v-for="m in marriageList" :key="m.marriage.id">
              <div class="m-text">
                <span class="spouse-name">{{ m.spouseName }}</span>
                <span v-if="m.marriage.marriage_date" class="marriage-date">{{ m.marriage.marriage_date }}</span>
              </div>
              <button type="button" class="mini-danger" @click="removeMarriage(m.marriage)">Remove</button>
            </li>
          </ul>
          <p v-else class="empty">No marriages recorded.</p>
          <p v-if="hasSpouse" class="empty">Only one spouse per person is supported — remove the current marriage to link a different spouse. Children stay linked.</p>
          <div v-else class="link-spouse-row">
            <select v-model="newSpouseId" class="spouse-select">
              <option value="">— Link existing person as spouse —</option>
              <option v-for="p in linkableSpouses" :key="p.id" :value="p.id">
                {{ personDisplayName(p) }}
                <template v-if="p.first_name_ar || p.last_name_ar || p.maiden_name_ar">
                  · {{ p.first_name_ar }} {{ p.last_name_ar }}
                  <template v-if="p.gender === 'Female' && p.maiden_name_ar"> ({{ p.maiden_name_ar }})</template>
                </template>
              </option>
            </select>
            <button class="btn-link" :disabled="!newSpouseId" @click="linkSpouse">Link</button>
          </div>
        </template>
      </section>
      </fieldset>
      <p v-if="remoteConflict" class="form-error" role="status">
        This person was changed elsewhere. Your edits are kept, and saving will overwrite those fields.
      </p>
      <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>
    </div>

    <div v-if="editable" class="sidebar-actions">
      <button class="btn-cancel" type="button" :disabled="saving" @click="requestClose">Cancel</button>
      <button class="btn-save" type="button" :disabled="saving" @click="save">
        {{ saving ? 'Saving…' : 'Save' }}
      </button>
      <button v-if="!isNew" class="btn-delete" type="button" :disabled="saving" @click="del">Delete</button>
    </div>
  </aside>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import {
  ADMIN_ONLY_PERSON_FIELDS,
  createPersonDraft,
  mergePersonForm,
  normalizePerson,
  personDisplayName,
  validatePerson
} from '../family/personForm'
import ArabicNameInput from './ArabicNameInput.vue'

const props = defineProps({
  person: { type: Object, required: true },
  marriages: { type: Array, default: () => [] },
  people: { type: Array, default: () => [] },
  isNew: { type: Boolean, default: false },
  autofocus: { type: Boolean, default: false },
  saving: { type: Boolean, default: false },
  // Phase 3: false for viewer-role users. Fields disable via fieldset,
  // actions hide entirely.
  editable: { type: Boolean, default: true },
  canViewAdminFields: { type: Boolean, default: false }
})

const emit = defineEmits(['close', 'save', 'delete', 'add-marriage', 'remove-marriage', 'dirty-change'])

const form = ref({})
const formError = ref('')
const initialSnapshot = ref('')
const sidebarRef = ref(null)
const closeRef = ref(null)
const photoInput = ref(null)
const photoFile = ref(null)
const remoteConflict = ref(false)
const panelTitle = computed(() =>
  props.isNew ? 'New Person' : props.editable ? 'Edit Person' : 'View Person'
)
// What Save last emitted, to tell our own update from someone else's.
let submitted = null

function loadForm() {
  form.value = formFromPerson(props.person)
  formError.value = ''
  remoteConflict.value = false
  submitted = null
  initialSnapshot.value = JSON.stringify(form.value)
  clearPhotoSelection()
}

loadForm()
watch(() => props.person, (person, previous) => {
  const latest = formFromPerson(person)
  const isOwnSave = submitted && Object.keys(submitted)
    .every(key => key === 'photo_url' || submitted[key] === latest[key])
  if (!person.id || person.id !== previous.id || isOwnSave) {
    loadForm()
    return
  }
  const merged = mergePersonForm(form.value, JSON.parse(initialSnapshot.value), latest)
  form.value = merged.form
  remoteConflict.value = remoteConflict.value || merged.conflict
  initialSnapshot.value = JSON.stringify(latest)
})
watch(() => props.canViewAdminFields, loadForm)

function formFromPerson(person) {
  const draft = { ...createPersonDraft(), ...person }
  if (!props.canViewAdminFields) {
    for (const field of ADMIN_ONLY_PERSON_FIELDS) delete draft[field]
  }
  return draft
}

const isDirty = computed(() =>
  JSON.stringify(form.value) !== initialSnapshot.value || Boolean(photoFile.value)
)
watch(isDirty, dirty => emit('dirty-change', dirty), { immediate: true })

const hasSpouse = computed(() => props.marriages.length > 0)

const marriageList = computed(() => {
  return props.marriages.map(m => {
    const spouseId = m.person_a_id === props.person.id ? m.person_b_id : m.person_a_id
    const spouse = props.people.find(p => p.id === spouseId)
    return {
      marriage: m,
      spouseName: spouse ? personDisplayName(spouse) : 'Unknown'
    }
  })
})

const newSpouseId = ref('')

const alreadyLinkedIds = computed(() => {
  const ids = new Set(props.marriages.map(m =>
    m.person_a_id === props.person.id ? m.person_b_id : m.person_a_id
  ))
  ids.add(props.person.id)
  return ids
})

const linkableSpouses = computed(() =>
  props.people.filter(p => !alreadyLinkedIds.value.has(p.id))
)

const knownFirstNames = computed(() =>
  props.people
    .filter(person => person.first_name && person.first_name_ar)
    .map(person => ({ latin: person.first_name, arabic: person.first_name_ar }))
)

const knownLastNames = computed(() =>
  props.people
    .flatMap(person => [
      { latin: person.last_name, arabic: person.last_name_ar },
      { latin: person.maiden_name, arabic: person.maiden_name_ar }
    ])
    .filter(pair => pair.latin && pair.arabic)
)

function linkSpouse() {
  if (!newSpouseId.value) return
  emit('add-marriage', { person_a_id: props.person.id, person_b_id: newSpouseId.value })
  newSpouseId.value = ''
}

function removeMarriage(marriage) {
  emit('remove-marriage', marriage.id)
}

function selectPhoto(event) {
  const file = event.target.files?.[0] || null
  if (!file) return
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
    clearPhotoSelection()
    formError.value = 'Choose a JPEG, PNG, WebP, or GIF image.'
    return
  }
  if (file.size > 5 * 1024 * 1024) {
    clearPhotoSelection()
    formError.value = 'Image is too large (max 5 MB).'
    return
  }
  formError.value = ''
  photoFile.value = file
}

function clearPhotoSelection() {
  photoFile.value = null
  if (photoInput.value) photoInput.value.value = ''
}

function save() {
  const normalized = normalizePerson(form.value)
  formError.value = validatePerson(normalized)
  if (formError.value) {
    sidebarRef.value?.querySelector('input:not(:disabled)')?.focus()
    return
  }
  submitted = normalized
  emit('save', normalized, photoFile.value)
}

function del() {
  emit('delete', props.person.id)
}

function requestClose() {
  if (props.saving) return
  emit('close', isDirty.value)
}

onMounted(() => {
  if (props.autofocus) nextTick(() => closeRef.value?.focus())
})
</script>

<style scoped>
.sidebar {
  /* floating overlay: the tree canvas keeps its full width behind it,
     so the background never squeezes when the panel opens */
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 340px;
  max-width: 92vw;
  background: var(--panel);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border-left: 1px solid var(--line-soft);
  display: flex;
  flex-direction: column;
  box-shadow: -12px 0 40px rgba(0, 0, 0, 0.45);
  z-index: 40;
  animation: sidebar-in 0.22s ease;
}
@keyframes sidebar-in {
  from { transform: translateX(28px); opacity: 0; }
  to { transform: translateX(0); opacity: 1; }
}
.sidebar-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 15px 18px;
  border-bottom: 1px solid var(--line-soft);
}
.sidebar-header h2 {
  margin: 0;
  font-size: 15px;
  font-family: var(--font-display);
  font-weight: 600;
  color: var(--ink);
  letter-spacing: 0.3px;
}
.close-btn {
  background: none;
  border: none;
  font-size: 22px;
  cursor: pointer;
  color: var(--muted);
  line-height: 1;
  padding: 2px 6px;
  border-radius: 6px;
}
.close-btn:hover {
  color: var(--ink);
  background: rgba(90, 169, 255, 0.1);
}
.close-btn:focus-visible,
.btn-cancel:focus-visible,
.btn-save:focus-visible,
.btn-delete:focus-visible {
  outline: 3px solid rgba(90, 169, 255, 0.55);
  outline-offset: 2px;
}
.sidebar-body {
  flex: 1;
  overflow-y: auto;
  padding: 16px 18px;
}
.fields {
  border: none;
  padding: 0;
  margin: 0;
  min-width: 0;
}
.fields:disabled {
  opacity: 0.75;
}
.field-group {
  margin-bottom: 20px;
}
.field-group h3 {
  margin: 0 0 9px;
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 1.1px;
}
.field-group label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 10px;
  font-size: 13px;
  color: var(--ink2);
}
.field-group label span {
  font-weight: 500;
  font-size: 12px;
  color: var(--muted);
}
.arabic-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 10px;
}
.field-group .arabic-field-label {
  display: block;
  margin: 0;
  font-weight: 500;
  font-size: 12px;
  color: var(--muted);
}
.field-group input,
.field-group select,
.field-group textarea {
  padding: 8px 11px;
  border: 1px solid var(--line);
  border-radius: 8px;
  font-size: 13px;
  font-family: inherit;
  background: var(--card);
  color: var(--ink);
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.field-group input::placeholder,
.field-group textarea::placeholder {
  color: var(--muted);
}
.field-group input:focus,
.field-group select:focus,
.field-group textarea:focus {
  border-color: var(--amber);
  box-shadow: 0 0 0 3px rgba(245, 165, 36, 0.14);
}
.field-group select option {
  background: var(--bg1);
}
.field-group textarea { resize: vertical; }
.photo-file-input {
  padding: 7px;
  cursor: pointer;
}
.photo-file-input::file-selector-button {
  margin-right: 9px;
  padding: 6px 9px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--panel);
  color: var(--ink);
  font-family: inherit;
  cursor: pointer;
}
.photo-selection {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: -2px;
  font-size: 12px;
  color: var(--ink2);
}
.photo-selection span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.photo-selection button {
  border: 0;
  background: transparent;
  color: var(--amber);
  font-family: inherit;
  cursor: pointer;
}
.photo-hint {
  margin: 7px 0 0;
  color: var(--muted);
  font-size: 11px;
  line-height: 1.45;
}
.marriage-list {
  list-style: none;
  padding: 0;
  margin: 0;
}
.marriage-list li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  background: rgba(90, 169, 255, 0.07);
  border: 1px solid var(--line-soft);
  border-radius: 7px;
  margin-bottom: 5px;
  font-size: 13px;
}
.m-text {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
}
.dob-row {
  display: flex;
  gap: 8px;
  align-items: center;
}
.dob-row input { flex: 1; min-width: 0; }
.mini-clear {
  flex: none;
  background: transparent;
  border: 1px solid var(--line);
  color: var(--ink2);
  border-radius: 7px;
  font-size: 12px;
  font-family: inherit;
  padding: 7px 11px;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.mini-clear:hover {
  background: var(--card);
  color: var(--ink);
}
.mini-danger {
  flex: none;
  background: transparent;
  border: 1px solid rgba(251, 113, 133, 0.4);
  color: var(--rose);
  border-radius: 7px;
  font-size: 12px;
  font-family: inherit;
  padding: 5px 10px;
  cursor: pointer;
  transition: background 0.15s ease;
}
.mini-danger:hover { background: rgba(251, 113, 133, 0.12); }
.spouse-name { font-weight: 500; color: var(--ink); }
.marriage-date { font-size: 12px; color: var(--muted); }
.empty { color: var(--muted); font-size: 13px; margin: 4px 0; }
.link-spouse-row {
  display: flex;
  gap: 6px;
  margin-top: 8px;
}
.spouse-select {
  flex: 1;
  padding: 7px 9px;
  border: 1px solid var(--line);
  border-radius: 8px;
  font-size: 12px;
  font-family: inherit;
  background: var(--card);
  color: var(--ink);
  min-width: 0;
  outline: none;
}
.spouse-select:focus {
  border-color: var(--amber);
}
.btn-link {
  padding: 7px 13px;
  background: #2563eb;
  color: #fff;
  border: none;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s ease;
}
.btn-link:hover:not(:disabled) { background: #1d4ed8; }
.btn-link:disabled { opacity: 0.4; cursor: default; }
.sidebar-actions {
  padding: 15px 18px;
  border-top: 1px solid var(--line-soft);
  display: flex;
  gap: 10px;
}
.btn-save {
  flex: 1;
  padding: 10px;
  background: linear-gradient(180deg, var(--amber-soft), var(--amber));
  color: #241503;
  border: none;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  box-shadow: 0 2px 14px rgba(245, 165, 36, 0.3);
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}
.btn-save:hover {
  box-shadow: 0 4px 20px rgba(245, 165, 36, 0.45);
}
.btn-save:disabled,
.btn-cancel:disabled,
.btn-delete:disabled {
  opacity: 0.55;
  cursor: wait;
}
.btn-cancel {
  padding: 10px 13px;
  background: transparent;
  color: var(--ink2);
  border: 1px solid var(--line);
  border-radius: 8px;
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
}
.btn-cancel:hover { background: var(--card); color: var(--ink); }
.btn-delete {
  padding: 10px 15px;
  background: transparent;
  color: var(--rose);
  border: 1px solid rgba(251, 113, 133, 0.4);
  border-radius: 8px;
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
  transition: background 0.15s ease;
}
.btn-delete:hover { background: rgba(251, 113, 133, 0.1); }
.form-error {
  margin: 0 0 12px;
  padding: 9px 11px;
  color: #fecdd3;
  background: rgba(190, 64, 85, 0.16);
  border: 1px solid rgba(251, 113, 133, 0.35);
  border-radius: 8px;
  font-size: 13px;
}
@media (max-width: 600px) {
  .sidebar {
    width: 100%;
    max-width: none;
    border-left: 0;
    box-shadow: none;
  }
  .sidebar-header {
    padding: 14px 16px;
  }
  .sidebar-body {
    padding: 16px;
  }
  .field-group input,
  .field-group select,
  .field-group textarea {
    min-height: 42px;
    font-size: 16px;
  }
  .sidebar-actions {
    padding: 12px 16px max(12px, env(safe-area-inset-bottom));
  }
  .sidebar-actions button {
    min-height: 42px;
  }
}
</style>
