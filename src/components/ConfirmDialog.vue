<template>
  <div class="dialog-backdrop" @click.self="$emit('cancel')">
    <section
      ref="dialogRef"
      class="dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-message"
      @keydown.esc.prevent="$emit('cancel')"
      @keydown.tab="trapFocus"
    >
      <h2 id="confirm-dialog-title">{{ title }}</h2>
      <p id="confirm-dialog-message">{{ message }}</p>
      <div class="dialog-actions">
        <button ref="cancelRef" class="btn-cancel" type="button" @click="$emit('cancel')">
          {{ cancelLabel }}
        </button>
        <button
          class="btn-confirm"
          :class="{ danger }"
          type="button"
          @click="$emit('confirm')"
        >
          {{ confirmLabel }}
        </button>
      </div>
    </section>
  </div>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

defineProps({
  title: { type: String, required: true },
  message: { type: String, required: true },
  confirmLabel: { type: String, default: 'Confirm' },
  cancelLabel: { type: String, default: 'Cancel' },
  danger: { type: Boolean, default: false }
})

defineEmits(['confirm', 'cancel'])

const dialogRef = ref(null)
const cancelRef = ref(null)
let previousFocus = null

onMounted(() => {
  previousFocus = document.activeElement
  nextTick(() => cancelRef.value?.focus())
})

onBeforeUnmount(() => {
  if (previousFocus?.isConnected) previousFocus.focus()
})

function trapFocus(event) {
  const buttons = [...(dialogRef.value?.querySelectorAll('button:not(:disabled)') || [])]
  if (!buttons.length) return
  const first = buttons[0]
  const last = buttons[buttons.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}
</script>

<style scoped>
.dialog-backdrop {
  position: fixed;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 20px;
  z-index: 200;
  background: rgba(2, 4, 10, 0.74);
  backdrop-filter: blur(8px);
}
.dialog {
  width: min(420px, 100%);
  padding: 22px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: #0d1628;
  box-shadow: 0 24px 80px rgba(0, 0, 0, 0.72);
}
.dialog h2 {
  margin: 0 0 10px;
  font: 600 18px var(--font-display);
  color: var(--ink);
}
.dialog p {
  margin: 0;
  font-size: 14px;
  line-height: 1.55;
  color: var(--ink2);
}
.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 9px;
  margin-top: 22px;
}
.dialog-actions button {
  min-height: 38px;
  padding: 8px 15px;
  border-radius: 8px;
  font: 600 13px var(--font-ui);
  cursor: pointer;
}
.btn-cancel {
  color: var(--ink2);
  border: 1px solid var(--line);
  background: transparent;
}
.btn-confirm {
  color: #241503;
  border: 1px solid var(--amber);
  background: var(--amber);
}
.btn-confirm.danger {
  color: white;
  border-color: #be4055;
  background: #be4055;
}
.dialog-actions button:hover {
  filter: brightness(1.08);
}
.dialog-actions button:focus-visible {
  outline: 3px solid rgba(90, 169, 255, 0.55);
  outline-offset: 2px;
}
</style>
