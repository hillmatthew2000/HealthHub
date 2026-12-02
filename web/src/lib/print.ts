import { nextTick, onBeforeUnmount, onMounted, readonly, ref } from 'vue'
import { formatDateTime } from './format'

/**
 * Printing for a record page. printedAt is stamped however printing starts
 * (the page's Print button or the browser's own command), and printing is
 * true while the print layout is being made, for anything that should read
 * differently on paper.
 */
export function usePrint() {
  const printing = ref(false)
  const printedAt = ref('')

  function before(): void {
    printedAt.value = formatDateTime(new Date().toISOString())
    printing.value = true
  }
  function after(): void {
    printing.value = false
  }

  onMounted(() => {
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('beforeprint', before)
    window.removeEventListener('afterprint', after)
  })

  async function print(): Promise<void> {
    before()
    // Let the page update before the browser lays it out for paper.
    await nextTick()
    window.print()
  }

  return { printing: readonly(printing), printedAt: readonly(printedAt), print }
}
