<script setup lang="ts">
import { leavePromptOpen, resolveLeave } from '@/lib/unsavedChanges'
import ConfirmDialog from './ConfirmDialog.vue'

// The one leave confirmation for the app. Forms register through
// useUnsavedChanges; this answers their route guards.
</script>

<template>
  <ConfirmDialog
    :open="leavePromptOpen"
    title="Leave without saving?"
    confirm-label="Discard changes"
    cancel-label="Keep editing"
    danger
    @cancel="resolveLeave(false)"
    @confirm="resolveLeave(true)"
  >
    You have changes on this page that have not been saved. If you leave now, they will be lost.
  </ConfirmDialog>
</template>
