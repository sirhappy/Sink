import { escape } from 'es-toolkit/string'
import { defineMiddleware } from 'nitro'
import { createError, getRequestHost, setHeader } from 'nitro/h3'

import { getRuntimeConfig } from '../config/runtime'

// A share host serves short links and nothing else. With SINK_ADMIN_HOST set,
// every other host the Worker answers on is a share host: the dashboard, the
// API and the API docs answer 404 there, and `/` is a plain page saying what
// the host is and where to report a link (SINK_ABUSE_CONTACT), in place of
// the product's own home page. Unset: every host serves everything, as before.
const ADMIN_ONLY = /^\/(?:dashboard|api|_docs)(?:\/|$)/

function hostOf(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[/:].*$/, '')
}

function shareHomeHtml(host: string, contact: string): string {
  const title = escape(host)
  const description = `${title} is a link service. Every link here leads straight to one page on the web, with no page in between.`
  const mail = contact.includes('@') && !contact.includes(':') ? `mailto:${contact}` : contact
  const report = contact
    ? `<p>To report a link, write to <a href="${escape(mail)}">${escape(contact)}</a> with the link. Reported links are checked and taken down when they break the rules.</p>`
    : ''
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="https://${title}/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${title}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="https://${title}/">
<style>body{font:16px/1.6 system-ui,sans-serif;max-width:34rem;margin:18vh auto;padding:0 1.25rem;color:#1c1c1c;background:#fff}h1{font-size:1.4rem}a{color:inherit}@media(prefers-color-scheme:dark){body{color:#e8e8e8;background:#141414}}</style>
</head>
<body>
<h1>${title}</h1>
<p>${description}</p>
<p>Links are made by the publishers who use this service, for their own articles and stories. There is nothing to sign up for here.</p>
${report}
</body>
</html>`
}

export default defineMiddleware((event) => {
  const { adminHost, abuseContact } = getRuntimeConfig(event)
  const admin = hostOf(adminHost)
  if (!admin) return
  const host = hostOf(getRequestHost(event, { xForwardedHost: false }))
  if (!host || host === admin) return

  const pathname = event.url.pathname
  if (ADMIN_ONLY.test(pathname)) throw createError({ status: 404, statusText: 'Not found' })
  if (pathname === '/') {
    setHeader(event, 'Content-Type', 'text/html; charset=utf-8')
    setHeader(event, 'Cache-Control', 'public, max-age=3600')
    return shareHomeHtml(host, abuseContact.trim())
  }
})
