import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rightAnswers } from './ict-rules.js'

/*
 * Runs against the real database, so it is OFF unless you opt in with ICT_DB_TESTS=1 on a
 * scratch/branch database that has migration 097 applied. It creates and removes its own users.
 */
const on = process.env.ICT_DB_TESTS === '1'
const run = on ? describe : describe.skip
const users: string[] = []
const devices: string[] = []
let pool: typeof import('../db.js').pool
let fixtures: typeof import('../test/db-fixtures.js')
let exams: typeof import('./ict-exams.js')
let rewards: typeof import('./ict-rewards.js')
let hash: typeof import('../auth/reset-code.js').hashResetCode
beforeAll(async () => {
  if (!on) return
  ;({ pool } = await import('../db.js'))
  fixtures = await import('../test/db-fixtures.js')
  exams = await import('./ict-exams.js')
  rewards = await import('./ict-rewards.js')
  hash = (await import('../auth/reset-code.js')).hashResetCode
})
afterAll(async () => {
  if (!on) return
  await pool.query(`DELETE FROM ict_events WHERE device = ANY($1) OR user_id = ANY($2)`, [devices, users])
  for (const id of users) await fixtures.cleanupTestUser(id)
  await pool.query(`DELETE FROM ict_attempts WHERE device = ANY($1)`, [devices])
  await pool.end()
})

const phone = () => {
  const d = randomUUID()
  devices.push(d)
  return d
}
async function player() {
  const u = await fixtures.createTestUser()
  users.push(u.userId)
  return { userId: u.userId, device: phone() }
}
const guest = () => ({ userId: null, device: phone() })
type Who = { userId: string | null; device: string }

/** Sit a paper and get exactly `score` right. */
async function sit(who: Who, score: number, from: { course?: string; code?: string } = { course: 'GST111' }) {
  const started = await exams.startExam(who, from)
  if (!started.ok) throw new Error(started.error)
  const { id, questions } = started.exam
  const answers = rightAnswers('GST111', questions).map((a, i) => (i < score ? a : (a + 1) % 4))
  const done = await exams.submitExam(who, id, answers)
  if (!done.ok) throw new Error(done.error)
  return { id, questions, result: done.result }
}
async function challengeFrom(who: Who, score = 14) {
  const { id, questions } = await sit(who, score)
  const shared = await exams.shareExam(who, id)
  if (!shared.ok) throw new Error(shared.error)
  return { code: shared.code, questions, id }
}
const cash = async (userId: string) => Number((await pool.query(`SELECT cash FROM game_state WHERE character_id = (SELECT id FROM characters WHERE user_id = $1)`, [userId])).rows[0]?.cash ?? 0)
const status = async (friendId: string) =>
  Object.fromEntries((await pool.query(`SELECT role, status FROM ict_rewards WHERE friend_id = $1`, [friendId])).rows.map((r) => [r.role, r.status]))

/** The friend's whole path: sit, save, confirm the email. */
async function join(code: string, opts: { device?: string; ip?: string; confirm?: boolean } = {}) {
  const who = { userId: null, device: opts.device ?? phone() }
  await sit(who, 10, { code })
  const saved = await rewards.saveGuest({ name: 'Ada Test', department: 'Microbiology', email: `${randomUUID()}@test.local`, password: 'test-pass-99', device: who.device }, opts.ip ?? randomUUID())
  if (!saved.ok) throw new Error(saved.error)
  users.push(saved.user.id)
  if (opts.confirm !== false) await confirm(saved.user.id)
  return saved.user
}
async function confirm(userId: string) {
  await pool.query(
    `INSERT INTO email_codes (user_id, code_hash, expires_at) VALUES ($1, $2, NOW() + INTERVAL '5 minutes') ON CONFLICT (user_id) DO UPDATE SET code_hash = EXCLUDED.code_hash, tries = 0`,
    [userId, hash('123456', userId)],
  )
  return rewards.confirmEmail(userId, '123456')
}

run('ICT challenges (database)', () => {
  it('the same questions go to the friend, marked here; the link keeps both scores', async () => {
    const sharer = await player()
    const { code, questions, id } = await challengeFrom(sharer, 14)
    expect(await exams.shareExam(sharer, id)).toMatchObject({ ok: true, code })
    const friend = guest()
    const open = await exams.startExam(friend, { code })
    const again = await exams.startExam(friend, { code })
    if (!open.ok || !again.ok) throw new Error('no exam')
    expect(again.exam.id).toBe(open.exam.id)
    expect([...open.exam.questions].sort()).toEqual([...questions].sort())
    const done = await exams.submitExam(friend, open.exam.id, rightAnswers('GST111', open.exam.questions))
    expect(done).toMatchObject({ ok: true, result: { score: 20, counted: true, versus: { score: 14, winner: 'me' } } })
    // A second go, a repeat submit, your own link, and someone else's paper
    expect(await exams.startExam(friend, { code })).toMatchObject({ ok: false, code: 'ALREADY_TAKEN' })
    expect(await exams.submitExam(friend, open.exam.id, [])).toMatchObject({ ok: true, result: { score: 20 } })
    expect(await exams.startExam(sharer, { code })).toMatchObject({ ok: false, code: 'OWN_CHALLENGE' })
    expect(await exams.submitExam(guest(), open.exam.id, [])).toMatchObject({ ok: false, status: 404 })
    expect(await exams.myChallenges(sharer)).toMatchObject({ tried: 1, joined: 0, beat: 1, best: { name: null, score: 20 } })
    expect(JSON.stringify(await exams.readChallenge(code, friend))).not.toMatch(/question|right|answers/)
  })

  it('a paper long past the bell is marked but never counts or gets a link', async () => {
    const who = guest()
    const started = await exams.startExam(who, { course: 'GST111' })
    if (!started.ok) throw new Error(started.error)
    await pool.query(`UPDATE ict_attempts SET started_at = NOW() - INTERVAL '30 minutes' WHERE id = $1`, [started.exam.id])
    expect(await exams.submitExam(who, started.exam.id, rightAnswers('GST111', started.exam.questions))).toMatchObject({ ok: true, result: { score: 20, seconds: 900, counted: false } })
    expect(await exams.shareExam(who, started.exam.id)).toMatchObject({ ok: false, code: 'NOT_COUNTED' })
  })

  it('pays both only once the email is confirmed, and only once', async () => {
    const sharer = await player()
    const before = await cash(sharer.userId)
    const { code } = await challengeFrom(sharer)
    const friend = await join(code, { confirm: false })
    expect(await status(friend.id)).toEqual({ friend: 'waiting' })
    expect(await rewards.settleIctRewards(friend.id)).toBe(0)
    expect(await cash(sharer.userId)).toBe(before)
    expect(await rewards.confirmEmail(friend.id, '000000')).toMatchObject({ ok: false })

    // No game yet (they still have to pick a look), so theirs is ready but not paid
    expect(await confirm(friend.id)).toMatchObject({ ok: true, reward: 'soon' })
    expect(await status(friend.id)).toEqual({ friend: 'ready', sharer: 'paid' })
    expect(await cash(sharer.userId)).toBe(before + 100_000)
    await confirm(friend.id)
    await rewards.settleIctRewards(sharer.userId)
    expect(await cash(sharer.userId)).toBe(before + 100_000)
    const gift = await pool.query(`SELECT amount FROM player_gifts g JOIN characters c ON c.id = g.character_id WHERE c.user_id = $1 AND gift_id LIKE 'ict-%'`, [sharer.userId])
    expect(gift.rows).toEqual([{ amount: '100000' }])
    expect((await exams.myChallenges(sharer)).joined).toBe(1)
  })

  it('guessing the code runs out', async () => {
    const { code } = await challengeFrom(await player())
    const friend = await join(code, { confirm: false })
    await rewards.sendEmailCode(friend.id)
    await pool.query(`UPDATE email_codes SET code_hash = $2 WHERE user_id = $1`, [friend.id, hash('123456', friend.id)])
    for (let i = 0; i < 6; i++) expect(await rewards.confirmEmail(friend.id, '111111')).toMatchObject({ code: 'WRONG_CODE' })
    expect(await rewards.confirmEmail(friend.id, '123456')).toMatchObject({ ok: false, code: 'EXPIRED' })
  })

  it('pays a sharer for 5 friends a day; the sixth friend still gets theirs', async () => {
    const sharer = await player()
    const before = await cash(sharer.userId)
    const { code } = await challengeFrom(sharer)
    const made = [] as string[]
    for (let i = 0; i < 6; i++) made.push((await join(code, { confirm: false })).id)
    await Promise.all(made.map((id) => confirm(id)))
    expect(await cash(sharer.userId)).toBe(before + 500_000)
    const all = await Promise.all(made.map(status))
    expect(all.map((s) => s.sharer).sort()).toEqual(['capped', 'paid', 'paid', 'paid', 'paid', 'paid'])
    expect(all.every((s) => s.friend === 'ready')).toBe(true)
  })

  it('holds a second account from one phone, and the owner decides', async () => {
    const sharer = await player()
    const before = await cash(sharer.userId)
    const { code } = await challengeFrom(sharer)
    const device = phone()
    await join(code, { device })
    const second = await join(code, { device })
    expect(await status(second.id)).toEqual({ friend: 'held', sharer: 'held' })
    expect(await cash(sharer.userId)).toBe(before + 100_000)
    expect((await rewards.ictOverview()).held.find((h) => h.friendId === second.id)?.reason).toMatch(/one phone/)
    expect(await rewards.decideHeld(second.id, true)).toEqual({ ok: true })
    expect(await cash(sharer.userId)).toBe(before + 200_000)
    expect(await rewards.decideHeld(second.id, false)).toMatchObject({ ok: false })

    const self = await join(code, { device: sharer.device })
    expect(await status(self.id)).toEqual({ friend: 'held', sharer: 'held' })
    await rewards.decideHeld(self.id, false)
    expect(await cash(sharer.userId)).toBe(before + 200_000)
  })

  it('nobody can save without an exam, or twice from one exam', async () => {
    const input = { name: 'Ada', department: 'Microbiology', email: `${randomUUID()}@test.local`, password: 'test-pass-99', device: phone() }
    expect(await rewards.saveGuest(input, 'x')).toMatchObject({ ok: false, code: 'NO_EXAM' })
    const { code } = await challengeFrom(await player())
    await sit({ userId: null, device: input.device }, 12, { code })
    const both = await Promise.all([rewards.saveGuest(input, 'x'), rewards.saveGuest({ ...input, email: `${randomUUID()}@test.local` }, 'x')])
    for (const b of both) if (b.ok) users.push(b.user.id)
    expect(both.filter((b) => b.ok)).toHaveLength(1)
  })

  it('ranks departments on saved players only, and lets a new player fix their username', async () => {
    const { code } = await challengeFrom(await player())
    const friend = await join(code)
    const other = await player()
    const board = await exams.departmentRanking(friend.id)
    expect(board.mine).toMatchObject({ department: 'Microbiology' })
    expect(board.mine!.points).toBeGreaterThanOrEqual(10)
    expect((await exams.departmentRanking(other.userId)).mine).toBeNull()
    const name = `t_${randomUUID().slice(0, 8)}`
    expect(await rewards.finishAccount(friend.id, { username: name, dateOfBirth: '2004-05-06' })).toEqual({ ok: true })
    expect(await rewards.myIctAccount(friend.id)).toMatchObject({ username: name, needsBirthday: false, confirmed: true })
    const taken = (await pool.query(`SELECT username FROM users WHERE id = $1`, [other.userId])).rows[0].username
    expect(await rewards.finishAccount(friend.id, { username: taken })).toMatchObject({ ok: false, error: 'That username is taken.' })
    expect(await rewards.finishAccount(other.userId, { username: 'nope_nope' })).toMatchObject({ ok: false })
  })
})
