<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { api } from '@/api'
import type { Patient } from '@/api/types'
import { formatDate, patientName, shortId } from '@/lib/format'
import AppIcon from './AppIcon.vue'
import Spinner from './Spinner.vue'

// A searchable patient picker following the ARIA combobox pattern. It
// filters the patients the form already loaded as you type. The API only
// matches family names exactly, so a search of every patient is an explicit
// option rather than a request on each keystroke.

const props = defineProps<{
  modelValue: string
  patients: Patient[]
  id?: string
  invalid?: boolean
  describedby?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [id: string] }>()

const uid = useId()
const inputId = computed(() => props.id ?? `pp-${uid}`)
const listId = `pp-list-${uid}`
const optionId = (i: number) => `pp-opt-${uid}-${i}`

const query = ref('')
const open = ref(false)
const active = ref(-1)
const input = ref<HTMLInputElement | null>(null)

const found = ref<Patient[]>([])
const searching = ref(false)
const searchedFor = ref('')
const searchError = ref(false)

const known = computed(() => {
  const map = new Map<string, Patient>()
  for (const p of [...props.patients, ...found.value]) map.set(p.id, p)
  return map
})
const selected = computed(() => known.value.get(props.modelValue))

function label(p: Patient): string {
  return patientName(p)
}

function detail(p: Patient): string {
  const parts = [p.birthDate ? `Born ${formatDate(p.birthDate)}` : 'Birth date not recorded']
  if (!p.active) parts.push('Inactive')
  parts.push(`ID ${shortId(p.id)}`)
  return parts.join(' · ')
}

function haystack(p: Patient): string {
  return [label(p), ...(p.name ?? []).map((n) => n.family), p.birthDate ?? '', p.id].join(' ').toLowerCase()
}

const searchedNow = computed(() => !!searchedFor.value && query.value.trim().toLowerCase() === searchedFor.value.toLowerCase())
const terms = computed(() => query.value.trim().toLowerCase().split(/\s+/).filter(Boolean))
const editing = computed(() => !selected.value || query.value !== label(selected.value))

const matches = computed(() => {
  const all = [...known.value.values()]
  if (!editing.value || terms.value.length === 0) return all
  return all.filter((p) => terms.value.every((t) => haystack(p).includes(t)))
})

/** A single word without digits can be looked up across every patient by family name. */
const lookupTerm = computed(() => {
  const q = query.value.trim()
  if (!editing.value || !q || /[\s\d]/.test(q) || q.length > 200) return ''
  return q.toLowerCase() === searchedFor.value.toLowerCase() ? '' : q
})

interface Item {
  kind: 'patient' | 'lookup'
  patient?: Patient
}

const items = computed<Item[]>(() => [
  ...matches.value.map((p) => ({ kind: 'patient' as const, patient: p })),
  ...(lookupTerm.value ? [{ kind: 'lookup' as const }] : []),
])

const status = computed(() => {
  if (searching.value) return `Searching all patients for the family name ${searchedFor.value}.`
  if (searchError.value) return 'The search failed. Try again.'
  if (!open.value) return ''
  const n = matches.value.length
  return n === 0 ? 'No matching patients.' : `${n} ${n === 1 ? 'patient' : 'patients'} found.`
})

// Show the chosen patient's name in the box whenever the choice changes.
watch(
  selected,
  (p) => {
    if (p) query.value = label(p)
    else if (!props.modelValue) query.value = ''
  },
  { immediate: true },
)

function show(): void {
  open.value = true
  if (active.value >= items.value.length) active.value = items.value.length - 1
}

function close(): void {
  open.value = false
  active.value = -1
}

function onInput(): void {
  searchError.value = false
  active.value = items.value.length ? 0 : -1
  open.value = true
}

function choose(item: Item | undefined): void {
  if (!item) return
  if (item.kind === 'lookup') {
    void lookup(query.value.trim())
    return
  }
  const p = item.patient!
  emit('update:modelValue', p.id)
  query.value = label(p)
  close()
}

async function lookup(family: string): Promise<void> {
  searching.value = true
  searchError.value = false
  searchedFor.value = family
  try {
    const page = await api.patients.list({ family, limit: 50 })
    const ids = new Set(found.value.map((p) => p.id))
    found.value = [...found.value, ...page.data.filter((p) => !ids.has(p.id))]
    open.value = true
    await nextTick()
    const first = items.value.findIndex((i) => i.patient?.name?.some((n) => n.family.toLowerCase() === family.toLowerCase()))
    active.value = first
  } catch {
    searchError.value = true
    searchedFor.value = ''
  } finally {
    searching.value = false
  }
}

function move(delta: number): void {
  if (!open.value) {
    show()
    if (active.value < 0) active.value = Math.max(0, items.value.findIndex((i) => i.patient?.id === props.modelValue))
    return
  }
  const n = items.value.length
  if (n === 0) return
  active.value = active.value < 0 ? (delta > 0 ? 0 : n - 1) : (active.value + delta + n) % n
}

function onKeydown(e: KeyboardEvent): void {
  switch (e.key) {
    case 'ArrowDown':
      e.preventDefault()
      if (e.altKey) show()
      else move(1)
      break
    case 'ArrowUp':
      e.preventDefault()
      move(-1)
      break
    case 'Enter':
      // Never submit the form from here: Enter picks the highlighted option.
      if (open.value) {
        e.preventDefault()
        choose(items.value[active.value])
      }
      break
    case 'Escape':
      if (open.value) {
        e.preventDefault()
        close()
      } else if (editing.value) {
        e.preventDefault()
        revert()
      }
      break
    case 'Tab':
      close()
      break
  }
}

/** Puts the box back to the current choice after an abandoned edit. */
function revert(): void {
  query.value = selected.value ? label(selected.value) : ''
}

function onBlur(e: FocusEvent): void {
  const next = e.relatedTarget as Node | null
  if (next && input.value?.parentElement?.parentElement?.contains(next)) return
  close()
  revert()
}

function clear(): void {
  emit('update:modelValue', '')
  query.value = ''
  input.value?.focus()
  onInput()
}

watch(active, async (i) => {
  if (i < 0) return
  await nextTick()
  document.getElementById(optionId(i))?.scrollIntoView?.({ block: 'nearest' })
})
</script>

<template>
  <div class="relative">
    <div class="relative">
      <AppIcon name="search" class="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
      <input
        :id="inputId"
        ref="input"
        v-model="query"
        type="text"
        role="combobox"
        class="input pr-10 pl-9"
        autocomplete="off"
        spellcheck="false"
        placeholder="Type a name, birth date or ID"
        aria-autocomplete="list"
        :aria-expanded="open"
        :aria-controls="listId"
        :aria-activedescendant="open && active >= 0 ? optionId(active) : undefined"
        :aria-invalid="invalid ? true : undefined"
        :aria-describedby="describedby"
        aria-required="true"
        @input="onInput"
        @keydown="onKeydown"
        @focus="input?.select()"
        @click="open ? close() : show()"
        @blur="onBlur"
      />
      <button
        v-if="modelValue || query"
        type="button"
        class="btn btn-ghost btn-sm btn-icon absolute top-1/2 right-1 -translate-y-1/2"
        aria-label="Clear patient"
        title="Clear patient"
        @click="clear"
      >
        <AppIcon name="x" class="size-4" />
      </button>
    </div>

    <ul
      v-show="open"
      :id="listId"
      role="listbox"
      aria-label="Patients"
      class="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
    >
      <li
        v-for="(item, i) in items"
        :id="optionId(i)"
        :key="item.patient?.id ?? 'lookup'"
        role="option"
        :aria-selected="item.patient ? item.patient.id === modelValue : false"
        :class="[
          'flex cursor-pointer items-center gap-3 px-3 py-2 text-sm',
          i === active ? 'bg-brand-50 dark:bg-brand-950/60' : '',
          item.kind === 'lookup' ? 'border-t border-slate-100 dark:border-slate-800' : '',
        ]"
        @mousedown.prevent
        @mousemove="active = i"
        @click="choose(item)"
      >
        <template v-if="item.patient">
          <span class="min-w-0 flex-1">
            <span class="block truncate font-medium text-slate-900 dark:text-white">{{ label(item.patient) }}</span>
            <span class="text-muted block truncate text-xs">{{ detail(item.patient) }}</span>
          </span>
          <AppIcon v-if="item.patient.id === modelValue" name="check" class="size-4 shrink-0 text-brand-700 dark:text-brand-300" />
        </template>
        <template v-else>
          <AppIcon name="search" class="text-muted size-4 shrink-0" />
          <span class="min-w-0 flex-1">
            <span class="block font-medium text-brand-700 dark:text-brand-300">Search all patients with the family name "{{ lookupTerm }}"</span>
            <span class="text-muted block text-xs">Exact match, not case sensitive.</span>
          </span>
        </template>
      </li>
      <li v-if="items.length === 0" class="text-muted px-3 py-2 text-sm" role="presentation">
        {{ searching ? 'Searching...' : searchedNow ? `No patients with the family name "${searchedFor}".` : 'No matching patients.' }}
      </li>
    </ul>

    <p class="sr-only" role="status" aria-live="polite">{{ status }}</p>
    <p v-if="searching" class="text-muted mt-1.5 flex items-center gap-1.5 text-xs" aria-hidden="true">
      <Spinner /> Searching all patients...
    </p>
    <p v-else-if="searchError" class="field-error">The search failed. Check your connection and try again.</p>
    <p v-else-if="searchedFor && !open" class="text-muted mt-1.5 text-xs">
      Includes results for the family name "{{ searchedFor }}".
    </p>
  </div>
</template>
