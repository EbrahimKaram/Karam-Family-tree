<template>
  <aside class="sidebar" @click.stop>
    <div class="sidebar-header">
      <h2>{{ isNew ? 'New Person' : 'Edit Person' }}</h2>
      <button class="close-btn" @click="$emit('close')">&times;</button>
    </div>

    <div class="sidebar-body">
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
        <label><span>Date of Birth</span><input type="date" v-model="form.birthday" /></label>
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
            <span class="spouse-name">{{ m.spouseName }}</span>
            <span v-if="m.marriage.marriage_date" class="marriage-date">{{ m.marriage.marriage_date }}</span>
          </li>
        </ul>
        <p v-else class="empty">No marriages recorded.</p>
        <div class="link-spouse-row">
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
    </div>

    <div class="sidebar-actions">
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
  people: { type: Array, default: () => [] }
})

const emit = defineEmits(['close', 'save', 'delete', 'add-marriage'])

const form = ref({})

function loadForm() {
  form.value = { ...props.person }
}

loadForm()
watch(() => props.person, loadForm)

const isNew = computed(() => !props.person || props.person.first_name === 'New')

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
  width: 340px;
  min-width: 340px;
  background: #fff;
  border-left: 1px solid #e2e8f0;
  display: flex;
  flex-direction: column;
  height: 100%;
  box-shadow: -2px 0 8px rgba(0,0,0,0.06);
  z-index: 20;
}
.sidebar-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 18px;
  border-bottom: 1px solid #e2e8f0;
}
.sidebar-header h2 { margin: 0; font-size: 16px; color: #1e293b; }
.close-btn {
  background: none; border: none; font-size: 22px; cursor: pointer; color: #64748b;
  line-height: 1;
}
.sidebar-body {
  flex: 1;
  overflow-y: auto;
  padding: 14px 18px;
}
.field-group {
  margin-bottom: 18px;
}
.field-group h3 {
  margin: 0 0 8px;
  font-size: 13px;
  font-weight: 600;
  color: #475569;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}
.field-group label {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-bottom: 10px;
  font-size: 13px;
  color: #334155;
}
.field-group label span {
  font-weight: 500;
  font-size: 12px;
  color: #64748b;
}
.field-group input,
.field-group select,
.field-group textarea {
  padding: 7px 10px;
  border: 1px solid #d1d5db;
  border-radius: 5px;
  font-size: 13px;
  font-family: inherit;
  background: #f8fafc;
}
.field-group input:focus,
.field-group select:focus,
.field-group textarea:focus {
  outline: none;
  border-color: #2563eb;
  background: #fff;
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
  padding: 6px 8px;
  background: #f1f5f9;
  border-radius: 4px;
  margin-bottom: 4px;
  font-size: 13px;
}
.spouse-name { font-weight: 500; color: #1e293b; }
.marriage-date { font-size: 12px; color: #64748b; }
.empty { color: #94a3b8; font-size: 13px; margin: 4px 0; }
.link-spouse-row {
  display: flex;
  gap: 6px;
  margin-top: 8px;
}
.spouse-select {
  flex: 1;
  padding: 6px 8px;
  border: 1px solid #d1d5db;
  border-radius: 5px;
  font-size: 12px;
  font-family: inherit;
  background: #f8fafc;
  min-width: 0;
}
.spouse-select:focus {
  outline: none;
  border-color: #2563eb;
  background: #fff;
}
.btn-link {
  padding: 6px 12px;
  background: #0f766e;
  color: #fff;
  border: none;
  border-radius: 5px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}
.btn-link:hover:not(:disabled) { background: #0d6b63; }
.btn-link:disabled { opacity: 0.45; cursor: default; }
.sidebar-actions {
  padding: 14px 18px;
  border-top: 1px solid #e2e8f0;
  display: flex;
  gap: 10px;
}
.btn-save {
  flex: 1;
  padding: 9px;
  background: #2563eb;
  color: #fff;
  border: none;
  border-radius: 5px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}
.btn-save:hover { background: #1d4ed8; }
.btn-delete {
  padding: 9px 14px;
  background: #fff;
  color: #dc2626;
  border: 1px solid #fecaca;
  border-radius: 5px;
  font-size: 13px;
  cursor: pointer;
}
.btn-delete:hover { background: #fef2f2; }
</style>
