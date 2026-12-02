import { createApp, h, nextTick, type Component, type VNodeChild } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, type RouteRecordRaw } from 'vue-router'

// A minimal mount for component tests: a fresh Pinia store, a memory router
// (so RouterLink works) and the component rendered into the document. Pass a
// reactive object as props to change them after mounting.

const Blank = { render: () => null }

export interface Mounted {
  el: HTMLElement
  router: ReturnType<typeof createRouter>
  unmount: () => void
}

export async function mount(
  component: Component,
  props: Record<string, unknown> = {},
  slots: Record<string, (...args: never[]) => VNodeChild> = {},
  routes: RouteRecordRaw[] = [{ path: '/:rest(.*)*', component: Blank }],
): Promise<Mounted> {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({ history: createMemoryHistory(), routes })
  const app = createApp({ render: () => h(component, props, slots) })
  app.use(pinia).use(router)
  await router.push('/')
  await router.isReady()
  app.mount(el)
  await flush()
  return {
    el,
    router,
    unmount: () => {
      app.unmount()
      el.remove()
    },
  }
}

/** Lets pending promises and Vue updates settle. */
export async function flush(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await Promise.resolve()
    await nextTick()
  }
}

export function byText<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string, text: string): T | undefined {
  return [...root.querySelectorAll<T>(selector)].find((e) => e.textContent?.trim().includes(text))
}
