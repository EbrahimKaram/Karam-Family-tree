<template>
  <div class="arabic-name-input">
    <input
      :id="id"
      :value="modelValue"
      dir="auto"
      autocomplete="off"
      role="combobox"
      aria-autocomplete="list"
      :aria-controls="listId"
      :aria-expanded="isOpen && suggestions.length > 0"
      :aria-activedescendant="activeOptionId"
      spellcheck="false"
      @input="updateValue"
      @focus="isFocused = true"
      @blur="close"
      @keydown="handleKeydown"
    />
    <p v-if="isOpen && !suggestions.length && hasLatinText" class="transliteration-hint">
      Type at least two Latin letters to see Arabic suggestions.
    </p>
    <ul v-else-if="isOpen && suggestions.length" :id="listId" class="suggestions" role="listbox" dir="rtl">
      <li
        v-for="(suggestion, index) in suggestions"
        :id="`${id}-option-${index}`"
        :key="suggestion.value"
        :class="{ active: activeIndex === index }"
        role="option"
        :aria-selected="activeIndex === index"
        @mousedown.prevent="choose(suggestion)"
        @mouseenter="activeIndex = index"
      >
        <span class="suggestion-value">{{ suggestion.value }}</span>
      </li>
    </ul>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { getArabicNameSuggestions } from '../family/arabicSuggestions'

const props = defineProps({
  id: { type: String, required: true },
  modelValue: { type: String, default: '' },
  knownNames: { type: Array, default: () => [] }
})

const emit = defineEmits(['update:modelValue'])
const isFocused = ref(false)
const isDismissed = ref(false)
const activeIndex = ref(0)

const listId = computed(() => `${props.id}-suggestions`)
const suggestions = computed(() => getArabicNameSuggestions(props.modelValue, props.knownNames))
const hasLatinText = computed(() => /[a-z0-9]/i.test(props.modelValue))
const isOpen = computed(() => isFocused.value && !isDismissed.value)
const activeOptionId = computed(() =>
  isOpen.value && suggestions.value.length
    ? `${props.id}-option-${activeIndex.value}`
    : undefined
)

watch(suggestions, values => {
  activeIndex.value = values.length ? 0 : -1
})

function updateValue(event) {
  isDismissed.value = false
  emit('update:modelValue', event.target.value)
}

function choose(suggestion) {
  emit('update:modelValue', suggestion.value)
  isDismissed.value = true
}

function close() {
  isFocused.value = false
  isDismissed.value = false
}

function handleKeydown(event) {
  if (!suggestions.value.length) {
    if (event.key === 'Escape') isDismissed.value = true
    return
  }

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    isDismissed.value = false
    activeIndex.value = (activeIndex.value + 1) % suggestions.value.length
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    isDismissed.value = false
    activeIndex.value = (activeIndex.value - 1 + suggestions.value.length) % suggestions.value.length
  } else if (event.key === 'Enter') {
    event.preventDefault()
    choose(suggestions.value[activeIndex.value] || suggestions.value[0])
  } else if (event.key === 'Escape') {
    event.preventDefault()
    isDismissed.value = true
  }
}
</script>

<style scoped>
.arabic-name-input {
  position: relative;
}
.arabic-name-input input {
  width: 100%;
  box-sizing: border-box;
  padding: 8px 11px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--card);
  color: var(--ink);
  font-family: inherit;
  font-size: 13px;
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.arabic-name-input input:focus {
  border-color: var(--amber);
  box-shadow: 0 0 0 3px rgba(245, 165, 36, 0.14);
}
.suggestions {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  left: 0;
  z-index: 60;
  margin: 0;
  padding: 4px;
  list-style: none;
  border: 1px solid var(--line);
  border-radius: 9px;
  background: var(--bg1);
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.38);
  overflow: hidden;
}
.suggestions li {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  min-height: 38px;
  padding: 6px 11px;
  border-radius: 6px;
  color: var(--ink);
  cursor: pointer;
}
.suggestions li:hover,
.suggestions li.active {
  background: rgba(245, 165, 36, 0.14);
}
.suggestion-value {
  font-family: Arial, Tahoma, sans-serif;
  font-size: 19px;
  font-weight: 500;
  line-height: 1.3;
  direction: rtl;
}
.transliteration-hint {
  margin: 4px 2px 0;
  color: var(--muted);
  font-size: 10px;
}
@media (max-width: 600px) {
  .arabic-name-input input {
    min-height: 42px;
    font-size: 16px;
  }
}
</style>
