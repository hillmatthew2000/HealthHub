<script setup lang="ts">
import { computed } from 'vue'
import type { Observation } from '@/api/types'
import {
  categoryCodes,
  conceptText,
  formatDateTime,
  isAbnormal,
  observationPatientId,
  observationValue,
  shortId,
  titleCase,
} from '@/lib/format'
import CopyButton from './CopyButton.vue'
import ObservationComponents from './ObservationComponents.vue'
import ReferenceRanges from './ReferenceRanges.vue'
import RelativeTime from './RelativeTime.vue'
import StatusBadge from './StatusBadge.vue'

// A read-only view of one observation, for people who may read observations
// but not change them. Everything comes from the observation itself.

const props = defineProps<{
  observation: Observation
  /** The patient's display name, when the viewer can read patients. */
  patientName?: string
  /** Whether to link to the patient record. */
  canOpenPatient?: boolean
}>()

const o = computed(() => props.observation)
const patientId = computed(() => observationPatientId(o.value))
const value = computed(() => observationValue(o.value))
const interpretations = computed(() => (o.value.interpretation ?? []).map(conceptText).filter(Boolean))
const categories = computed(() => categoryCodes(o.value))
const notes = computed(() => (o.value.note ?? []).filter((n) => n.text?.trim()))
const codings = computed(() => (o.value.code.coding ?? []).filter((c) => c.code || c.display || c.system))
const absentReason = computed(() => conceptText(o.value.dataAbsentReason))
const bodySite = computed(() => conceptText(o.value.bodySite))
const method = computed(() => conceptText(o.value.method))
const components = computed(() => o.value.component ?? [])

// FHIR elements this page does not display, named so readers know they exist.
const SHOWN = new Set([
  'id',
  'status',
  'category',
  'code',
  'subject',
  'effectiveDateTime',
  'issued',
  'valueQuantity',
  'valueCodeableConcept',
  'valueString',
  'valueBoolean',
  'valueInteger',
  'valueRange',
  'valueRatio',
  'valueTime',
  'valueDateTime',
  'valuePeriod',
  'dataAbsentReason',
  'interpretation',
  'note',
  'bodySite',
  'method',
  'referenceRange',
  'component',
  'createdAt',
  'updatedAt',
  'createdBy',
  'resourceType',
])
const otherElements = computed(() =>
  Object.keys(o.value)
    .filter((k) => !SHOWN.has(k) && o.value[k] !== undefined && o.value[k] !== null)
    .map((k) => titleCase(k.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase())),
)
</script>

<template>
  <div class="grid grid-cols-1 gap-6 lg:grid-cols-3 print:grid-cols-3 print:gap-4">
    <div class="space-y-6 lg:col-span-2 print:col-span-2 print:space-y-4">
      <section class="card" aria-labelledby="obs-result-title">
        <div class="card-header"><h2 id="obs-result-title" class="card-title">Result</h2></div>
        <div class="card-body space-y-5">
          <div class="flex flex-wrap items-baseline gap-x-3 gap-y-2">
            <p v-if="value" class="font-mono text-3xl font-semibold tracking-tight break-all text-slate-900 tabular-nums dark:text-white">
              {{ value }}
            </p>
            <p v-else-if="components.length && !absentReason" class="text-lg text-slate-700 dark:text-slate-200">
              Recorded in {{ components.length }} {{ components.length === 1 ? 'component' : 'components' }}, listed below
            </p>
            <p v-else class="text-muted text-lg">{{ absentReason ? `No value: ${absentReason}` : 'No value recorded' }}</p>
            <StatusBadge v-if="isAbnormal(o)" tone="danger">Abnormal</StatusBadge>
          </div>
          <dl class="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            <div>
              <dt class="term">Effective</dt>
              <dd class="mt-1">
                <RelativeTime v-if="o.effectiveDateTime" :value="o.effectiveDateTime" show-absolute />
                <span v-else class="text-muted">Not recorded</span>
              </dd>
            </div>
            <div>
              <dt class="term">Interpretation</dt>
              <dd class="mt-1">
                <template v-if="interpretations.length">{{ interpretations.join(', ') }}</template>
                <span v-else class="text-muted">None</span>
              </dd>
            </div>
            <div v-if="o.referenceRange?.length || !components.length">
              <dt class="term">Reference range</dt>
              <dd class="mt-1"><ReferenceRanges :ranges="o.referenceRange" /></dd>
            </div>
            <div>
              <dt class="term">Category</dt>
              <dd class="mt-1">
                <template v-if="categories.length">{{ categories.join(', ') }}</template>
                <span v-else class="text-muted">None</span>
              </dd>
            </div>
            <div v-if="o.issued">
              <dt class="term">Issued</dt>
              <dd class="mt-1">{{ formatDateTime(o.issued) }}</dd>
            </div>
          </dl>
        </div>
      </section>

      <section class="card" aria-labelledby="obs-code-title">
        <div class="card-header"><h2 id="obs-code-title" class="card-title">What was observed</h2></div>
        <div class="card-body space-y-4 text-sm">
          <p v-if="o.code.text">{{ o.code.text }}</p>
          <dl v-for="(c, i) in codings" :key="i" class="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-3">
            <div>
              <dt class="term">Code</dt>
              <dd class="mt-1 font-mono">{{ c.code || 'None' }}</dd>
            </div>
            <div>
              <dt class="term">Display name</dt>
              <dd class="mt-1">{{ c.display || 'None' }}</dd>
            </div>
            <div class="min-w-0">
              <dt class="term">Code system</dt>
              <dd class="mt-1 break-all">{{ c.system || 'None' }}</dd>
            </div>
          </dl>
          <p v-if="!o.code.text && codings.length === 0" class="text-muted">No code recorded.</p>
          <dl v-if="bodySite || method" class="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-3">
            <div v-if="bodySite">
              <dt class="term">Body site</dt>
              <dd class="mt-1">{{ bodySite }}</dd>
            </div>
            <div v-if="method">
              <dt class="term">Method</dt>
              <dd class="mt-1">{{ method }}</dd>
            </div>
          </dl>
        </div>
      </section>

      <section v-if="components.length" class="card" aria-labelledby="obs-components-title">
        <div class="card-header">
          <h2 id="obs-components-title" class="card-title">Components</h2>
          <span class="text-muted text-sm">{{ components.length }} {{ components.length === 1 ? 'part' : 'parts' }}</span>
        </div>
        <ObservationComponents :components="components" />
      </section>

      <section v-if="notes.length" class="card" aria-labelledby="obs-notes-title">
        <div class="card-header"><h2 id="obs-notes-title" class="card-title">{{ notes.length === 1 ? 'Note' : 'Notes' }}</h2></div>
        <ul class="card-body space-y-4 text-sm">
          <li v-for="(n, i) in notes" :key="i">
            <p class="whitespace-pre-line">{{ n.text }}</p>
            <p v-if="n.authorString || n.time" class="text-muted mt-1 text-xs">
              {{ [n.authorString, n.time ? formatDateTime(n.time) : ''].filter(Boolean).join(', ') }}
            </p>
          </li>
        </ul>
      </section>
    </div>

    <div class="space-y-6 self-start print:space-y-4">
      <section class="card" aria-labelledby="obs-patient-title">
        <div class="card-header"><h2 id="obs-patient-title" class="card-title">Patient</h2></div>
        <div class="card-body text-sm">
          <template v-if="patientId">
            <RouterLink v-if="canOpenPatient" :to="`/patients/${patientId}`" class="link">
              {{ patientName ?? `Patient ${shortId(patientId)}` }}
            </RouterLink>
            <p v-else>{{ patientName ?? `Patient ${shortId(patientId)}` }}</p>
            <p class="mt-1 flex items-center gap-1">
              <span class="text-muted min-w-0 font-mono text-xs break-words">{{ patientId }}</span>
              <CopyButton :value="patientId" label="Copy patient ID" />
            </p>
          </template>
          <p v-else class="text-muted">{{ o.subject.display || o.subject.reference || 'Not recorded' }}</p>
        </div>
      </section>

      <section class="card" aria-labelledby="obs-record-title">
        <div class="card-header"><h2 id="obs-record-title" class="card-title">Record</h2></div>
        <dl class="card-body space-y-4 text-sm">
          <div>
            <dt class="term">Observation ID</dt>
            <dd class="mt-1 flex items-center gap-1">
              <span class="min-w-0 font-mono text-xs break-words select-all">{{ o.id }}</span>
              <CopyButton :value="o.id" label="Copy observation ID" />
            </dd>
          </div>
          <div>
            <dt class="term">Recorded</dt>
            <dd class="mt-1">{{ formatDateTime(o.createdAt) }}</dd>
          </div>
          <div>
            <dt class="term">Last updated</dt>
            <dd class="mt-1"><RelativeTime :value="o.updatedAt" show-absolute /></dd>
          </div>
          <div v-if="otherElements.length">
            <dt class="term">Also recorded</dt>
            <dd class="mt-1">
              {{ otherElements.join(', ') }}
              <span class="text-muted block text-xs">Not shown on this page.</span>
            </dd>
          </div>
        </dl>
      </section>
    </div>
  </div>
</template>
