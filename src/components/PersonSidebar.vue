<template>
  <aside class="sidebar" @click.stop>
    <div class="sidebar-header">
      <h2>{{ isNew ? 'New Person' : 'Edit Person' }}</h2>
      <button class="close-btn" @click="$emit('close')">&times;</button>
    </div>

    <div class="sidebar-body">
      <p v-if="!editable" class="empty">Read-only — you have viewer access.</p>
      <fieldset :disabled="!editable" class="fields">
      <section class="field-group">
        <h3>English Name</h3>
        <label><span>First Name</span><input v-model="form.first_name" /></label>
        <label><span>Last Name</span><input v-model="form.last_name" /></label>
      </section>

      <section class="field-group">
        <h3>Arabic Name</h3>
        <label><span>الاسم الأول</span><input v-model="form.first_name_ar" dir="rtl" /></label>
        <label><span>اسم العائلة</span><input v-model="form.last_name_ar" dir="rtl" /></label>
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
        <label><span>Religion</span><input v-model="form.religion" /></label>
        <label><span>National ID</span><input v-model="form.national_id" /></label>
        <label><span>Registration</span><input v-model="form.registration" /></label>
      </section>

      <section class="field-group">
        <h3>Photo</h3>
        <label><span>Photo URL</span><input v-model="form.photo_url" placeholder="https://..." /></label>
      </section>

      <section class="field-group">
        <h3>Notes</h3>
        <textarea v-model="form.notes" rows="3"></textarea>
      </section>

      <section class="field-group">
        <h3>Marriages</h3>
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
              {{ p.first_name }} {{ p.last_name }}
              <template v-if="p.first_name_ar || p.last_name_ar"> · {{ p.first_name_ar }} {{ p.last_name_ar }}</template>
            </option>
          </select>
          <button class="btn-link" :disabled="!newSpouseId" @click="linkSpouse">Link</button>
        </div>
      </section>
      </fieldset>
    </div>

    <div v-if="editable" class="sidebar-actions">
      <button class="btn-save" @click="save">Save</button>
      <button class="btn-delete" @click="del">Delete</button>
    </div>
  </aside>
</template>

<script setup>
import { ref, watch, computed } from 'vue'

const props = defineProps({
  person: { type: Object, required: true },
  marriages: { type: Array, default: () => [] },
  people: { type: Array, default: () => [] },
  // Phase 3: false for viewer-role users. Fields disable via fieldset,
  // actions hide entirely.
  editable: { type: Boolean, default: true }
})

const emit = defineEmits(['close', 'save', 'delete', 'add-marriage', 'remove-marriage'])

const form = ref({})

function loadForm() {
  form.value = { ...props.person }
}

loadForm()
watch(() => props.person, loadForm)

const isNew = computed(() => !props.person || props.person.first_name === 'New')

const hasSpouse = computed(() => props.marriages.length > 0)

const marriageList = computed(() => {
  return props.marriages.map(m => {
    const spouseId = m.person_a_id === props.person.id ? m.person_b_id : m.person_a_id
    const spouse = props.people.find(p => p.id === spouseId)
    return {
      marriage: m,
      spouseName: spouse ? (spouse.first_name + ' ' + spouse.last_name).trim() : 'Unknown'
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

function linkSpouse() {
  if (!newSpouseId.value) return
  emit('add-marriage', { person_a_id: props.person.id, person_b_id: newSpouseId.value })
  newSpouseId.value = ''
}

function removeMarriage(marriage) {
  const entry = marriageList.value.find(x => x.marriage.id === marriage.id)
  const name = entry ? entry.spouseName : 'this person'
  if (confirm(`Remove the marriage to ${name}? The children will stay linked to their parents.`)) {
    emit('remove-marriage', marriage.id)
  }
}

function save() {
  emit('save', { ...form.value })
}

function del() {
  if (confirm('Delete ' + form.value.first_name + ' ' + form.value.last_name + '?')) {
    emit('delete', props.person.id)
  }
}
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
  transform: translateY(-1px);
  box-shadow: 0 4px 20px rgba(245, 165, 36, 0.45);
}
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
</style>
