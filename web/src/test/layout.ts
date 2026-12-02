import { h, type Component } from 'vue'
import { RouterView } from 'vue-router'
import type { Page, UserInfo } from '@/api/types'
import AppLayout from '@/layouts/AppLayout.vue'
import { useAuthStore } from '@/stores/auth'
import { flush, mount, type Mounted } from './mount'

// Pages inside the app's real layout, for tests of what the layout does
// around them, such as moving focus to the heading after navigation.

export const admin: UserInfo = {
  id: 'a1',
  email: 'avery@example.com',
  firstName: 'Avery',
  lastName: 'Admin',
  roles: ['admin'],
  active: true,
  createdAt: '2026-09-01T00:00:00Z',
}

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function settle(): Promise<void> {
  await wait(0)
  await flush()
}

export function pageOf<T>(data: T[], total = data.length, page = 1, limit = 20): Page<T> {
  return { data, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
}

/**
 * Mounts the layout with a home page and the given pages as its children,
 * signs in as an administrator, opens path and waits past the layout's
 * heading focus.
 */
export async function openInLayout(path: string, pages: Record<string, Component>): Promise<Mounted> {
  const Shell = { render: () => h(RouterView) }
  const mounted = await mount(Shell, {}, {}, [
    { path: '/login', component: { render: () => null } },
    {
      path: '/',
      component: AppLayout,
      children: [
        { path: '', component: { render: () => h('h1', { id: 'page-title', tabindex: -1 }, 'Home') } },
        ...Object.entries(pages).map(([p, component]) => ({ path: p, component, props: p.includes(':') })),
      ],
    },
  ])
  useAuthStore().applySession({ token: 't', expiresAt: new Date(Date.now() + 3_600_000).toISOString(), user: admin })
  await mounted.router.push(path)
  await wait(250)
  await flush()
  return mounted
}
