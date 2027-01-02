import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { getSessionUser, type SessionUser } from '../auth/current-user.js'
import { env } from '../env.js'
import { AD_ACTIONS, adClickReport, logAdClick } from '../game/ad-clicks.js'
import { deleteSong, listAllSongs, saveSong } from '../game/promoted-songs.js'
import { listGameChatReports } from '../game/game-chat.js'
import { listDisputes, resolveDispute, setGigHidden } from '../game/gigs.js'
import { adminAnonAction, listAnonReports } from '../game/anonymous.js'
import { adminBanHost, adminEndSpace, listSpaceReports, type SpacesFail } from '../game/spaces.js'
import { decideHeld, ictOverview } from '../game/ict-rewards.js'
import {
  adminDeletePost,
  adminHide,
  adminPost,
  adminReject,
  adminReward,
  adminStats,
  adminSubmissions,
  adminTopups,
} from '../game/hub.js'

const admins = () =>
  new Set(
    env.ADMIN_USERNAMES.split(',')
      .map((name) => name.trim().toLowerCase())
      .filter(Boolean),
  )

/** Logged-in player whose username is in ADMIN_USERNAMES; otherwise replies 401/403 and returns null. */
async function requireAdmin(request: FastifyRequest, reply: FastifyReply): Promise<SessionUser | null> {
  const user = await getSessionUser(request)
  if (!user) {
    void reply.code(401).send({ ok: false, error: 'Log in first.' })
    return null
  }
  if (!admins().has(user.username.toLowerCase())) {
    void reply.code(403).send({ ok: false, code: 'NOT_ADMIN', error: 'Admins only.' })
    return null
  }
  return user
}

const idParam = z.object({ id: z.string().min(1).max(64) })
const rate = (max: number) => ({ config: { rateLimit: { max, timeWindow: '1 minute' } } })

function send(reply: FastifyReply, result: SpacesFail | { ok: true }) {
  if (result.ok === false) return reply.code(result.status).send({ ok: false, code: result.code, error: result.error })
  return reply.send(result)
}

const songSchema = z.object({
  title: z.string().max(200),
  artist: z.string().max(200),
  linkUrl: z.string().max(600),
  coverUrl: z.string().max(600).nullish(),
  active: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  weight: z.number().int().optional(),
  startsAt: z.string().max(40).nullish(),
  endsAt: z.string().max(40).nullish(),
})

const adClickSchema = z.object({
  board: z.number().int().min(1).max(999),
  adId: z.string().min(1).max(64).regex(/^[a-z0-9-]+$/),
  action: z.enum(AD_ACTIONS),
})

export async function adminRoutes(app: FastifyInstance) {
  // Billboard tracking: any player (or guest) logs an ad open / button tap; admins read the report.
  app.post('/ads/click', rate(40), async (request, reply) => {
    const parsed = adClickSchema.safeParse(request.body)
    if (!parsed.success) return reply.code(400).send({ ok: false, error: 'Bad click.' })
    const user = await getSessionUser(request)
    await logAdClick(parsed.data.board, parsed.data.adId, parsed.data.action, user?.id ?? null)
    return reply.send({ ok: true })
  })

  app.get('/admin/ad-clicks', rate(60), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    return reply.send({ ok: true, ...(await adClickReport()) })
  })

  // Promoted songs shown on the club LED screen. Admin-only: players cannot submit songs.
  app.get('/admin/songs', rate(60), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    return reply.send({ ok: true, songs: await listAllSongs() })
  })

  app.post('/admin/songs', rate(30), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const parsed = songSchema.safeParse(request.body)
    if (!parsed.success) return reply.code(400).send({ ok: false, error: 'Check the song details.' })
    const res = await saveSong(parsed.data)
    return res.ok ? reply.send(res) : reply.code(400).send(res)
  })

  app.put('/admin/songs/:id', rate(30), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const { id } = idParam.parse(request.params)
    const parsed = songSchema.safeParse(request.body)
    if (!parsed.success) return reply.code(400).send({ ok: false, error: 'Check the song details.' })
    const res = await saveSong(parsed.data, id)
    return res.ok ? reply.send(res) : reply.code(res.error === 'No such song.' ? 404 : 400).send(res)
  })

  app.delete('/admin/songs/:id', rate(30), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const { id } = idParam.parse(request.params)
    return (await deleteSong(id)) ? reply.send({ ok: true }) : reply.code(404).send({ ok: false, error: 'No such song.' })
  })

  app.get('/admin/space-reports', rate(60), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    return reply.send(await listSpaceReports())
  })

  app.get('/admin/game-chat/reports', rate(60), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    return reply.send({ ok: true, reports: await listGameChatReports() })
  })

  app.get('/admin/anonymous/reports', rate(60), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    return reply.send(await listAnonReports())
  })

  // dismiss | remove | warn | ban on a reported Anonymous post or comment
  app.post('/admin/anonymous/:type/:id/:action', rate(60), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const p = z
      .object({
        type: z.enum(['post', 'comment']),
        id: z.string().min(1).max(64),
        action: z.enum(['dismiss', 'remove', 'warn', 'ban']),
      })
      .safeParse(request.params)
    if (!p.success) return reply.code(400).send({ ok: false, code: 'BAD_INPUT', error: 'Bad request.' })
    const result = await adminAnonAction(p.data.type, p.data.id, p.data.action)
    if (result.ok === false) return reply.code(result.status).send({ ok: false, code: result.code, error: result.error })
    return reply.send(result)
  })

  app.post('/admin/spaces/:id/end', rate(30), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const id = idParam.safeParse(request.params)
    if (!id.success) return reply.code(400).send({ ok: false, code: 'BAD_ID', error: 'Bad Space.' })
    return send(reply, await adminEndSpace(id.data.id))
  })

  app.post('/admin/spaces/:id/ban-host', rate(30), async (request, reply) => {
    const admin = await requireAdmin(request, reply)
    if (!admin) return
    const id = idParam.safeParse(request.params)
    if (!id.success) return reply.code(400).send({ ok: false, code: 'BAD_ID', error: 'Bad Space.' })
    return send(reply, await adminBanHost(admin.id, id.data.id))
  })

  // —— Admin dashboard (/admin): who you are, stats, revenue, Innovation Hub review ——
  app.get('/admin/me', rate(60), async (request, reply) => {
    const admin = await requireAdmin(request, reply)
    if (!admin) return
    return reply.send({ ok: true, username: admin.username })
  })

  app.get('/admin/stats', rate(60), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    return reply.send(await adminStats())
  })

  app.get('/admin/topups', rate(60), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const q = z.object({ status: z.enum(['success', 'pending', 'failed']).default('success') }).safeParse(request.query)
    return reply.send(await adminTopups(q.success ? q.data.status : 'success'))
  })

  app.get('/admin/hub/submissions', rate(60), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const q = z.object({ status: z.enum(['new', 'rewarded', 'rejected', 'all']).default('new') }).safeParse(request.query)
    return reply.send(await adminSubmissions(q.success ? q.data.status : 'new'))
  })

  app.post('/admin/hub/submissions/:id/reward', rate(30), async (request, reply) => {
    const admin = await requireAdmin(request, reply)
    if (!admin) return
    const id = idParam.safeParse(request.params)
    const body = z.object({ amount: z.number().int() }).safeParse(request.body)
    if (!id.success || !body.success) return reply.code(400).send({ ok: false, error: 'Choose an amount.' })
    return hubSend(reply, await adminReward(admin.username, id.data.id, body.data.amount))
  })

  app.post('/admin/hub/submissions/:id/reject', rate(30), async (request, reply) => {
    const admin = await requireAdmin(request, reply)
    if (!admin) return
    const id = idParam.safeParse(request.params)
    if (!id.success) return reply.code(400).send({ ok: false, error: 'Bad id.' })
    return hubSend(reply, await adminReject(admin.username, id.data.id))
  })

  app.post('/admin/hub/submissions/:id/hide', rate(30), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const id = idParam.safeParse(request.params)
    const body = z.object({ hidden: z.boolean() }).safeParse(request.body)
    if (!id.success || !body.success) return reply.code(400).send({ ok: false, error: 'Bad request.' })
    return hubSend(reply, await adminHide(id.data.id, body.data.hidden))
  })

  app.post('/admin/hub/posts', rate(20), async (request, reply) => {
    const admin = await requireAdmin(request, reply)
    if (!admin) return
    const body = z.object({ body: z.string().min(1).max(4000) }).safeParse(request.body)
    if (!body.success) return reply.code(400).send({ ok: false, error: 'Write the update first.' })
    return hubSend(reply, await adminPost(admin.username, body.data.body))
  })

  app.post('/admin/hub/posts/:id/delete', rate(20), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const id = idParam.safeParse(request.params)
    if (!id.success) return reply.code(400).send({ ok: false, error: 'Bad id.' })
    return hubSend(reply, await adminDeletePost(id.data.id))
  })

  // Gigs: disputed jobs (money stays held until an admin decides) and player reports
  // ICT challenges: the numbers, and payouts waiting for a look
  app.get('/admin/ict', rate(60), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    return reply.send(await ictOverview())
  })

  app.post('/admin/ict/rewards/:id/:decision', rate(30), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const params = idParam.extend({ decision: z.enum(['pay', 'refuse']) }).safeParse(request.params)
    if (!params.success) return reply.code(400).send({ ok: false, error: 'Bad request.' })
    const result = await decideHeld(params.data.id, params.data.decision === 'pay')
    return result.ok ? reply.send(result) : reply.code(result.status).send({ ok: false, error: result.error })
  })

  app.get('/admin/gigs/disputes', rate(30), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    return reply.send(await listDisputes())
  })

  app.post('/admin/gigs/:id/hide', rate(30), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const id = idParam.safeParse(request.params)
    const body = z.object({ hidden: z.boolean() }).safeParse(request.body)
    if (!id.success || !body.success) return reply.code(400).send({ ok: false, error: 'Bad request.' })
    const res = await setGigHidden(id.data.id, body.data.hidden)
    return res.ok ? reply.send(res) : reply.code(res.code).send({ ok: false, error: res.error })
  })

  app.post('/admin/gigs/:id/resolve', rate(20), async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const id = idParam.safeParse(request.params)
    const body = z.object({ to: z.enum(['worker', 'owner']) }).safeParse(request.body)
    if (!id.success || !body.success) return reply.code(400).send({ ok: false, error: 'Pick worker or owner.' })
    const res = await resolveDispute(id.data.id, body.data.to)
    return res.ok ? reply.send(res) : reply.code(res.code).send({ ok: false, error: res.error })
  })
}

function hubSend(reply: FastifyReply, result: { ok: false; error: string; code: number } | ({ ok: true } & Record<string, unknown>)) {
  if (result.ok === false) return reply.code(result.code).send({ ok: false, error: result.error })
  return reply.send(result)
}
