import { defineMiddleware } from 'nitro'
import { createError } from 'nitro/h3'

import { getRuntimeConfig } from '../config/runtime'

// A share host serves short links and nothing else. With SINK_ADMIN_HOST set,
// every other host the Worker answers on is a share host: the dashboard, the
// API and the API docs answer 404 there. Its `/` is a plain page saying what
// the host is and where to report a link (SINK_ABUSE_CONTACT): that one is the
// Worker wrapper's (vite.config.ts), since `/` is prerendered and served as an
// asset before middleware runs. Unset: every host serves everything, as before.
const ADMIN_ONLY = /^\/(?:dashboard|api|_docs)(?:\/|$)/

function hostOf(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[/:].*$/, '')
}

export default defineMiddleware((event) => {
  const { adminHost } = getRuntimeConfig(event)
  const admin = hostOf(adminHost)
  if (!admin) return
  const host = event.url.hostname.toLowerCase()
  if (!host || host === admin) return

  if (ADMIN_ONLY.test(event.url.pathname))
    throw createError({ status: 404, statusText: 'Not found' })
})
