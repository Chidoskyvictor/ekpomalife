import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { getSessionUser } from '../auth/current-user.js'
import { signupSchema } from '../auth/schema.js'
import { createSession, setSessionCookie } from '../auth/session.js'
import { claimGuestPapers, departmentRanking, myChallenges, readChallenge, readResult, shareExam, startExam, submitExam, trackIct, type Sitter } from '../game/ict-exams.js'
import { confirmEmail, finishAccount, myIctAccount, saveGuest, sendEmailCode } from '../game/ict-rewards.js'
import { ICT_COUNT, ICT_REWARD, isChallengeCode } from '../game/ict-rules.js'
import { PROFILE_DEPARTMENTS } from '../game/profile-constants.js'
import { authIdentityRateLimit, authStrictIpRateLimit } from '../rate-limit.js'

/** The random id a browser keeps: it's how a guest's papers stay theirs, so it must be long enough not to guess. */
const device = z.string().regex(/^[A-Za-z0-9-]{20,64}$/)
const code = z.string().refine(isChallengeCode)
const startSchema = z.object({ device, course: z.string().max(12).optional(), code: code.optional(), ambassador: z.string().regex(/^[A-Za-z0-9_-]{2,24}$/).optional().catch(undefined) })
const submitSchema = z.object({ device, answers: z.array(z.number().int().min(-1).max(3)).max(ICT_COUNT) })
const eventSchema = z.object({ device, name: z.enum(['share_tapped', 'link_opened']), code: code.optional(), via: z.enum(['share', 'whatsapp', 'copy', 'save']).optional() })
const saveSchema = signupSchema
  .pick({ name: true, email: true, password: true, isAdult: true })
  .extend({ device, department: z.string().refine((d) => PROFILE_DEPARTMENTS.includes(d) && d !== 'Undeclared', 'Pick your department.') })
const finishSchema = z.object({
  username: signupSchema.shape.username.optional(),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((d) => d > '1920' && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d), 'Enter your date of birth.')
    .refine((d) => d <= eighteenYearsAgo(), 'Ekpoma Life is for people 18 and older. Check the date.')
    .optional(),
})

function eighteenYearsAgo() {
  const d = new Date()
  d.setUTCFullYear(d.getUTCFullYear() - 18)
  return d.toISOString().slice(0, 10)
}

const rate = (max: number) => ({ config: { rateLimit: { max, timeWindow: '1 minute' } } })
type Result = { ok: true } | { ok: false; status: number; code?: string; error: string }
const send = (reply: FastifyReply, r: Result) => (r.ok ? reply.send(r) : reply.code(r.status).send({ ok: false, code: r.code, error: r.error }))
const bad = (reply: FastifyReply, error?: z.ZodError) => reply.code(400).send({ ok: false, error: error?.issues[0]?.message ?? 'Check it and try again.' })

/** Who is sitting: a player if logged in, else the phone. */
async function sitter(request: FastifyRequest, deviceId: string): Promise<Sitter> {
  const user = await getSessionUser(request)
  return { userId: user?.id ?? null, device: deviceId }
}

async function needUser(request: FastifyRequest, reply: FastifyReply) {
  const user = await getSessionUser(request)
  if (!user) void reply.code(401).send({ ok: false, error: 'Log in to play.' })
  return user
}

/** ICT exams, the challenges made from them, and saving a guest's score (game/ict-exams.ts, game/ict-rewards.ts). */
export async function ictRoutes(app: FastifyInstance) {
  app.post('/ict/exams', rate(30), async (request, reply) => {
    const body = startSchema.safeParse(request.body)
    if (!body.success) return bad(reply)
    return send(reply, await startExam(await sitter(request, body.data.device), body.data))
  })

  app.post<{ Params: { id: string } }>('/ict/exams/:id/submit', rate(60), async (request, reply) => {
    const body = submitSchema.safeParse(request.body)
    if (!body.success) return bad(reply)
    return send(reply, await submitExam(await sitter(request, body.data.device), request.params.id, body.data.answers))
  })

  app.get<{ Params: { id: string }; Querystring: { device?: string } }>('/ict/exams/:id', rate(60), async (request, reply) => {
    const d = device.safeParse(request.query.device)
    if (!d.success) return bad(reply)
    return send(reply, await readResult(await sitter(request, d.data), request.params.id))
  })

  app.post<{ Params: { id: string } }>('/ict/exams/:id/share', rate(30), async (request, reply) => {
    const body = z.object({ device }).safeParse(request.body)
    if (!body.success) return bad(reply)
    const who = await sitter(request, body.data.device)
    const [shared, stats] = [await shareExam(who, request.params.id), await myChallenges(who)]
    return shared.ok ? reply.send({ ...shared, stats, reward: ICT_REWARD }) : send(reply, shared)
  })

  // No device (the link preview, made by our own site): the public part only
  app.get<{ Params: { code: string }; Querystring: { device?: string } }>('/ict/c/:code', rate(120), async (request, reply) => {
    if (!isChallengeCode(request.params.code)) return reply.code(404).send({ ok: false, code: 'NO_CHALLENGE', error: 'This challenge is no longer here. Ask your friend for a new link.' })
    const d = device.safeParse(request.query.device)
    const who = d.success ? await sitter(request, d.data) : { userId: null, device: '' }
    if (who.userId) await claimGuestPapers(who.userId, who.device)
    return send(reply, await readChallenge(request.params.code, who))
  })

  app.get<{ Querystring: { device?: string } }>('/ict/board', rate(60), async (request, reply) => {
    const d = device.safeParse(request.query.device)
    if (!d.success) return bad(reply)
    const who = await sitter(request, d.data)
    const [ranking, links] = await Promise.all([departmentRanking(who.userId), myChallenges(who)])
    return reply.send({ ...ranking, links })
  })

  app.post('/ict/events', rate(60), async (request, reply) => {
    const body = eventSchema.safeParse(request.body)
    if (!body.success) return bad(reply)
    trackIct(body.data.name, { ...(await sitter(request, body.data.device)), code: body.data.code, detail: body.data.via })
    return reply.send({ ok: true })
  })

  app.post('/ict/save', { config: { rateLimit: authStrictIpRateLimit }, preHandler: authIdentityRateLimit(app, 'email') }, async (request, reply) => {
    const body = saveSchema.safeParse(request.body)
    if (!body.success) return bad(reply, body.error)
    if (await getSessionUser(request)) return reply.code(409).send({ ok: false, error: 'You are already logged in.' })
    const saved = await saveGuest(body.data, request.ip)
    if (!saved.ok) return send(reply, saved)
    const session = await createSession(saved.user.id)
    setSessionCookie(reply, session.token, session.expiresAt)
    // The account is made either way; a code that didn't go out can be asked for again
    const mailed = await sendEmailCode(saved.user.id)
    return reply.code(201).send({ ok: true, username: saved.user.username, reward: saved.reward, mailed: mailed.ok })
  })

  app.get('/ict/account', rate(60), async (request, reply) => {
    const user = await needUser(request, reply)
    if (user) return send(reply, await myIctAccount(user.id))
  })

  app.post('/ict/email/code', rate(5), async (request, reply) => {
    const user = await needUser(request, reply)
    if (user) return send(reply, await sendEmailCode(user.id))
  })

  app.post('/ict/email/confirm', rate(10), async (request, reply) => {
    const user = await needUser(request, reply)
    if (!user) return
    const body = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Type the 6 numbers from the email.') }).safeParse(request.body)
    if (!body.success) return bad(reply, body.error)
    return send(reply, await confirmEmail(user.id, body.data.code))
  })

  app.post('/ict/account', rate(10), async (request, reply) => {
    const user = await needUser(request, reply)
    if (!user) return
    const body = finishSchema.safeParse(request.body)
    if (!body.success) return bad(reply, body.error)
    return send(reply, await finishAccount(user.id, body.data))
  })
}
