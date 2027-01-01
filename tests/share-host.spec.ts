import { env, exports } from 'cloudflare:workers'

import { links } from '../server/database/schema'
import { db, deleteStoredLinks, setLinkStoreD1Mode } from './utils'

const createdSlugs: string[] = []
const worker = exports.default as unknown as { fetch: (request: Request) => Promise<Response> }
const on = (host: string, path: string, init?: RequestInit) =>
  worker.fetch(new Request(`https://${host}${path}`, { redirect: 'manual', ...init }))

beforeAll(async () => {
  await setLinkStoreD1Mode()
})

beforeEach(() => {
  Object.assign(env, { SINK_ADMIN_HOST: '', SINK_ABUSE_CONTACT: '' })
})

afterEach(async () => {
  Object.assign(env, { SINK_ADMIN_HOST: '', SINK_ABUSE_CONTACT: '' })
  await deleteStoredLinks(createdSlugs.splice(0))
})

describe('share hosts', () => {
  it('serves everything on every host while no admin host is set', async () => {
    const res = await on('go.example.com', '/api/config')
    expect(res.status).toBe(200)
  })

  it('answers 404 for the dashboard, the API and the docs on a share host', async () => {
    Object.assign(env, { SINK_ADMIN_HOST: 'admin.example.com' })
    const paths = [
      '/dashboard',
      '/dashboard/links',
      '/api/config',
      '/api/link/list',
      '/_docs/scalar',
    ]
    const got = await Promise.all(
      paths.map(async (path) => (await on('go.example.com', path)).status),
    )
    // `/dashboard` is a route rule's redirect to `/dashboard/links`, which is not there either.
    expect(got).toEqual([307, 404, 404, 404, 404])
    expect((await on('admin.example.com', '/api/config')).status).toBe(200)
    expect((await on('ADMIN.example.com', '/api/config')).status).toBe(200)
  })

  it('shows a page of its own at the root of a share host, with the report contact', async () => {
    Object.assign(env, {
      SINK_ADMIN_HOST: 'https://admin.example.com/',
      SINK_ABUSE_CONTACT: 'abuse@example.com',
    })
    const res = await on('go.example.com', '/')
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('<title>go.example.com</title>')
    expect(html).toContain('property="og:url" content="https://go.example.com/"')
    expect(html).toContain('mailto:abuse@example.com')
    expect(html).not.toContain('Sink')
    Object.assign(env, { SINK_ABUSE_CONTACT: 'support@{host}' })
    expect(await (await on('go.example.com', '/')).text()).toContain(
      'mailto:support@go.example.com',
    )
    // The admin host keeps the product's own home page.
    const admin = await on('admin.example.com', '/')
    expect(await admin.text()).not.toContain('<title>admin.example.com</title>')
  })

  it('still redirects short links on a share host', async () => {
    const slug = `share-${crypto.randomUUID()}`
    createdSlugs.push(slug)
    const now = Math.floor(Date.now() / 1000)
    await db.insert(links).values({
      slug,
      id: crypto.randomUUID(),
      url: 'https://example.com/landing',
      createdAt: now,
      updatedAt: now,
      normalizedUrl: 'https://example.com/landing',
      effectiveExpiresAt: null,
      comment: null,
    })
    Object.assign(env, { SINK_ADMIN_HOST: 'admin.example.com' })
    const res = await on('go.example.com', `/${slug}`)
    expect([301, 302, 307, 308]).toContain(res.status)
    expect(res.headers.get('location')).toBe('https://example.com/landing')
  })
})
