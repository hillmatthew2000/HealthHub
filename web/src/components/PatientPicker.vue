<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { api } from '@/api'
import type { Patient, PatientQuery } from '@/api/types'
import { formatDate, patientName, shortId } from '@/lib/format'
import { parsePatientSearch } from '@/lib/patientForm'
import { isEmail, isIsoDate } from '@/lib/validation'
import AppIcon from './AppIcon.vue'
import Spinner from './Spinner.vue'

// A searchable patient picker following the ARIA combobox pattern. It
// filters the patients the form already loaded as you type. The API matches
// family names, phone numbers, email addresses and birth dates exactly, so a
// search of every patient is an explicit option rather than a request on
// each keystroke.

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

/** An exact-match search of every patient, using one of the API's filters. */
interface Lookup {
  by: 'family' | 'birthdate' | 'phone' | 'email'
  value: string
}

/** Shorter runs of digits are more likely a birth year or part of an ID. */
const MIN_PHONE_DIGITS = 7

/**
 * The exact search the API can run for what was typed, if any. The box is
 * read the way the patient list reads its search: a date searches birth
 * dates, an email address or phone number searches contacts, and a single
 * word searches family names.
 */
function lookupFor(q: string): Lookup | null {
  const s = q.trim()
  if (!s || s.length > 200) return null
  const parsed = parsePatientSearch(s)
  if (parsed.birthdate) return isIsoDate(s) ? { by: 'birthdate', value: s } : null
  if (parsed.telecom) {
    if (s.includes('@')) return isEmail(s) ? { by: 'email', value: s } : null
    return s.replace(/\D/g, '').length >= MIN_PHONE_DIGITS ? { by: 'phone', value: s } : null
  }
  // Several words are most likely a given and a family name, which the API
  // cannot search together.
  return /[\s\d]/.test(s) ? null : { by: 'family', value: s }
}

/** Normalises a contact the way the API's search index does. */
function normContact(v: string): string {
  const s = v.trim()
  return s.includes('@') ? s.toLowerCase() : s.replace(/(?!^\+)\D/g, '')
}

function keyOf(l: Lookup): string {
  const v = l.by === 'phone' ? normContact(l.value) : l.by === 'birthdate' ? l.value : l.value.toLowerCase()
  return `${l.by}:${v}`
}

function toQuery(l: Lookup): PatientQuery {
  if (l.by === 'family') return { family: l.value }
  if (l.by === 'birthdate') return { birthdate: l.value }
  return { telecom: l.value }
}

/** Completes "patients with ...". */
function describe(l: Lookup): string {
  switch (l.by) {
    case 'family':
      return `the family name "${l.value}"`
    case 'birthdate':
      return `the birth date ${formatDate(l.value)}`
    case 'phone':
      return `the phone number "${l.value}"`
    case 'email':
      return `the email address "${l.value}"`
  }
}

const LOOKUP_HINTS: Record<Lookup['by'], string> = {
  family: 'Exact match, not case sensitive.',
  birthdate: 'Exact date.',
  phone: 'Exact number. Spaces, dashes and brackets are ignored.',
  email: 'Exact address, not case sensitive.',
}

const query = ref('')
const open = ref(false)
const active = ref(-1)
const input = ref<HTMLInputElement | null>(null)

const found = ref<Patient[]>([])
/** The patient IDs each finished lookup returned, by lookup key. */
const results = ref(new Map<string, string[]>())
const searching = ref(false)
/** The most recent lookup, running or finished. */
const searched = ref<Lookup | null>(null)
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

const terms = computed(() => query.value.trim().toLowerCase().split(/\s+/).filter(Boolean))
const editing = computed(() => !selected.value || query.value !== label(selected.value))

/** The exact search available for what is typed now. */
const current = computed(() => (editing.value ? lookupFor(query.value) : null))
const currentKey = computed(() => (current.value ? keyOf(current.value) : ''))
const searchedNow = computed(() => !!currentKey.value && results.value.has(currentKey.value))

/** The contact a phone or email search matched, to help confirm the right person. */
function matchingContact(p: Patient): string | undefined {
  const l = current.value ?? searched.value
  if (!l || (l.by !== 'phone' && l.by !== 'email')) return undefined
  const want = normContact(l.value)
  return p.telecom?.find((t) => t.value && normContact(t.value) === want)?.value
}

function detail(p: Patient): string {
  const parts = [p.birthDate ? `Born ${formatDate(p.birthDate)}` : 'Birth date not recorded']
  const contact = matchingContact(p)
  if (contact) parts.push(contact)
  if (!p.active) parts.push('Inactive')
  parts.push(`ID ${shortId(p.id)}`)
  return parts.join(' · ')
}

function haystack(p: Patient): string {
  const contacts = (p.telecom ?? []).flatMap((t) => (t.value ? [t.value, t.value.replace(/\D/g, '')] : []))
  return [label(p), ...(p.name ?? []).map((n) => n.family), p.birthDate ?? '', p.id, ...contacts].join(' ').toLowerCase()
}

const matches = computed(() => {
  const all = [...known.value.values()]
  if (!editing.value || terms.value.length === 0) return all
  // Patients the API found for this exact search come first, whether or not
  // they also match the text as typed (a phone number may be formatted
  // differently on the record).
  const fromLookup = (results.value.get(currentKey.value) ?? []).flatMap((id) => known.value.get(id) ?? [])
  const ids = new Set(fromLookup.map((p) => p.id))
  return [...fromLookup, ...all.filter((p) => !ids.has(p.id) && terms.value.every((t) => haystack(p).includes(t)))]
})

/** The exact search to offer, unless it has already run. */
const offer = computed(() => (current.value && !searchedNow.value && !searching.value ? current.value : null))

interface Item {
  kind: 'patient' | 'lookup'
  patient?: Patient
}

const items = computed<Item[]>(() => [
  ...matches.value.map((p) => ({ kind: 'patient' as const, patient: p })),
  ...(offer.value ? [{ kind: 'lookup' as const }] : []),
])

const status = computed(() => {
  if (searching.value && searched.value) return `Searching all patients with ${describe(searched.value)}.`
  if (searchError.value) return 'The search failed. Try again.'
  if (!open.value) return ''
  const n = matches.value.length
  return n === 0 ? 'No matching patients.' : `${n} ${n === 1 ? 'patient' : 'patients'} found.`
})

const emptyText = computed(() => {
  if (searching.value) return 'Searching...'
  if (searchedNow.value && current.value) return `No patients with ${describe(current.value)}.`
  return 'No matching patients.'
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
    if (offer.value) void lookup(offer.value)
    return
  }
  const p = item.patient!
  emit('update:modelValue', p.id)
  query.value = label(p)
  close()
}

async function lookup(l: Lookup): Promise<void> {
  searching.value = true
  searchError.value = false
  searched.value = l
  try {
    const page = await api.patients.list({ ...toQuery(l), limit: 50 })
    const ids = new Set(found.value.map((p) => p.id))
    found.value = [...found.value, ...page.data.filter((p) => !ids.has(p.id))]
    results.value = new Map(results.value).set(
      keyOf(l),
      page.data.map((p) => p.id),
    )
    open.value = true
    await nextTick()
    active.value = page.data.length ? 0 : -1
  } catch {
    searchError.value = true
    searched.value = null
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
        placeholder="Name, phone, birth date or ID"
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
        <template v-else-if="offer">
          <AppIcon name="search" class="text-muted size-4 shrink-0" />
          <span class="min-w-0 flex-1">
            <span class="block font-medium break-words text-brand-700 dark:text-brand-300">Search all patients with {{ describe(offer) }}</span>
            <span class="text-muted block text-xs">{{ LOOKUP_HINTS[offer.by] }}</span>
          </span>
        </template>
      </li>
      <li v-if="items.length === 0" class="text-muted px-3 py-2 text-sm" role="presentation">{{ emptyText }}</li>
    </ul>

    <p class="sr-only" role="status" aria-live="polite">{{ status }}</p>
    <p v-if="searching" class="text-muted mt-1.5 flex items-center gap-1.5 text-xs" aria-hidden="true">
      <Spinner /> Searching all patients...
    </p>
    <p v-else-if="searchError" class="field-error">The search failed. Check your connection and try again.</p>
    <p v-else-if="searched && !open" class="text-muted mt-1.5 text-xs">Includes results for {{ describe(searched) }}.</p>
  </div>
</template>
