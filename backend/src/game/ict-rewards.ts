import { createHash, timingSafeEqual } from 'node:crypto'
import type { PoolClient } from 'pg'
import { hashPassword } from '../auth/password.js'
import { createResetCode, hashResetCode } from '../auth/reset-code.js'
import { pool } from '../db.js'
import { env } from '../env.js'
import { createId } from '../ids.js'
import { sendMail } from '../mail/send.js'
import { applyCash } from './game-state.js'
import { trackIct } from './ict-exams.js'
import { ICT_FRIENDS_A_DAY, ICT_REWARD, holdReason, usernameFrom } from './ict-rules.js'
import { ensurePlayerProfile } from './player-profile.js'

/* Saving a guest's score as an account, and the ₦ both friends get. The money is never in anyone's balance until the
   new player's email is confirmed, so it can't be spent or sent before then. */

type Fail = { ok: false; status: number; code?: string; error: string }
const fail = (status: number, error: string, code?: string): Fail => ({ ok: false, status, error, code })

const CODE_MINUTES = 30
const CODE_TRIES = 6
const RESEND_SECONDS = 60
/** For this long after saving, the made-up username can be changed. */
const RENAME_DAYS = 7
/** Same words as signup's: never says an email already has an account. */
const SAVE_FAILED = 'Could not save with these details. Check them, or log in if you already have an account.'

const LAGOS_TODAY = `(date_trunc('day', NOW() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos')`

const networkHash = (ip: string) => createHash('sha256').update(`${env.RESET_CODE_PEPPER}:ict:${ip}`).digest('hex').slice(0, 32)
const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`

async function inTransaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const out = await run(client)
    await client.query('COMMIT')
    return out
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}

async function freeUsername(client: PoolClient, name: string) {
  const base = usernameFrom(name)
  for (let tries = 0; tries < 8; tries++) {
    const username = tries === 0 ? base : `${base}${Math.floor(10 ** Math.min(4, tries + 1) * (0.1 + Math.random() * 0.9))}`
    const taken = await client.query(`SELECT 1 FROM users WHERE LOWER(username) = $1`, [username])
    if (!taken.rowCount) return username
  }
  return `student_${createId().replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 10)}`
}

const uniqueClash = (error: unknown) => typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505'

/** A guest who finished an exam becomes a player, scores and all. Their ₦ waits for the email. */
export async function saveGuest(
  input: { name: string; department: string; email: string; password: string; device: string },
  ip: string,
): Promise<Fail | { ok: true; user: { id: string; name: string; username: string }; reward: number }> {
  const passwordHash = await hashPassword(input.password)
  const email = input.email.trim().toLowerCase()
  try {
    const saved = await inTransaction(async (client) => {
      // One save per phone at a time, so two taps can't make two accounts out of one exam
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`ict-save:${input.device}`])
      const papers = await client.query<{ challenge_code: string | null }>(
        `SELECT challenge_code FROM ict_attempts WHERE device = $1 AND user_id IS NULL AND counted ORDER BY (challenge_code IS NULL), finished_at LIMIT 1`,
        [input.device],
      )
      if (!papers.rows[0]) return fail(409, 'Finish an exam first, then save your score.', 'NO_EXAM')
      const used = await client.query(`SELECT 1 FROM users WHERE LOWER(email) = $1`, [email])
      if (used.rowCount) return fail(409, SAVE_FAILED)

      const user = { id: createId(), name: input.name, username: await freeUsername(client, input.name) }
      await client.query(`INSERT INTO users (id, name, username, password_hash, email) VALUES ($1, $2, $3, $4, $5)`, [user.id, user.name, user.username, passwordHash, email])
      await ensurePlayerProfile(client, { ...user, created_at: new Date() })
      await client.query(`UPDATE player_profiles SET department = $2 WHERE user_id = $1`, [user.id, input.department])
      await client.query(`UPDATE ict_attempts SET user_id = $1 WHERE device = $2 AND user_id IS NULL`, [user.id, input.device])
      const code = papers.rows[0].challenge_code
      if (code) {
        await client.query(
          `INSERT INTO ict_rewards (id, friend_id, role, user_id, challenge_code, amount, status, device, network) VALUES ($1, $2, 'friend', $2, $3, $4, 'waiting', $5, $6)`,
          [createId(), user.id, code, ICT_REWARD, input.device, networkHash(ip)],
        )
      }
      return { ok: true as const, user, reward: code ? ICT_REWARD : 0, code }
    })
    if (!saved.ok) return saved
    trackIct('guest_saved', { userId: saved.user.id, device: input.device, code: saved.code })
    return { ok: true, user: saved.user, reward: saved.reward }
  } catch (error) {
    // Someone took the email, username or display name in the same moment
    if (uniqueClash(error)) return fail(409, SAVE_FAILED)
    throw error
  }
}

/** Email the 6-digit code (at most once a minute). */
export async function sendEmailCode(userId: string): Promise<Fail | { ok: true }> {
  const found = await pool.query<{ email: string | null; email_confirmed_at: Date | null }>(`SELECT email, email_confirmed_at FROM users WHERE id = $1`, [userId])
  const user = found.rows[0]
  if (!user?.email) return fail(409, 'Your account has no email.')
  if (user.email_confirmed_at) return fail(409, 'Your email is already confirmed.', 'CONFIRMED')
  const code = createResetCode()
  const saved = await pool.query(
    `INSERT INTO email_codes (user_id, code_hash, expires_at) VALUES ($1, $2, NOW() + make_interval(mins => $3))
     ON CONFLICT (user_id) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, tries = 0, sent_at = NOW()
      WHERE email_codes.sent_at < NOW() - make_interval(secs => $4)`,
    [userId, hashResetCode(code, userId), CODE_MINUTES, RESEND_SECONDS],
  )
  if (!saved.rowCount) return fail(429, 'We just sent one. Wait a minute, then try again.', 'TOO_SOON')
  try {
    await sendMail({
      to: user.email,
      subject: `${code} is your Ekpoma Life code`,
      text: `Your code is ${code}. Type it in Ekpoma Life to confirm your email and unlock your reward. It works for ${CODE_MINUTES} minutes.\n\nIf you didn't ask for this, you can ignore it.`,
    })
  } catch (error) {
    console.error('[ict] confirm email not sent', error)
    await pool.query(`DELETE FROM email_codes WHERE user_id = $1`, [userId])
    return fail(502, 'We couldn’t send the email. Try again.')
  }
  return { ok: true }
}

/** The right code unlocks the ₦ for both friends. */
export async function confirmEmail(userId: string, code: string): Promise<Fail | { ok: true; reward: 'paid' | 'soon' | 'checking' | 'none' }> {
  // Counted before it's compared, in one step: many guesses at once still only get CODE_TRIES
  const tried = await pool.query<{ code_hash: string; tries: number; live: boolean }>(
    `UPDATE email_codes SET tries = LEAST(tries + 1, 100) WHERE user_id = $1 RETURNING code_hash, tries, expires_at > NOW() AS live`,
    [userId],
  )
  const row = tried.rows[0]
  if (!row || !row.live || row.tries > CODE_TRIES) return fail(410, 'That code has expired. Ask for a new one.', 'EXPIRED')
  if (!timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(hashResetCode(code, userId)))) return fail(400, 'That code isn’t right. Check it and try again.', 'WRONG_CODE')

  const sharer = await inTransaction(async (client) => {
    await client.query(`DELETE FROM email_codes WHERE user_id = $1`, [userId])
    const first = await client.query(`UPDATE users SET email_confirmed_at = NOW() WHERE id = $1 AND email_confirmed_at IS NULL`, [userId])
    return first.rowCount ? releaseRewards(client, userId) : null
  })
  await settleIctRewards(userId)
  if (sharer) await settleIctRewards(sharer)
  const mine = await pool.query<{ status: string }>(`SELECT status FROM ict_rewards WHERE friend_id = $1 AND role = 'friend'`, [userId])
  const status = mine.rows[0]?.status
  return { ok: true, reward: status === 'paid' ? 'paid' : status === 'ready' ? 'soon' : status === 'held' ? 'checking' : 'none' }
}

/** Decide the waiting reward: pay both, or hold both for the owner. Returns the sharer. */
async function releaseRewards(client: PoolClient, friendId: string): Promise<string | null> {
  const { rows } = await client.query<{ id: string; challenge_code: string; device: string; network: string; sharer: string | null; sharer_device: string | null }>(
    `SELECT r.id, r.challenge_code, r.device, r.network, a.user_id AS sharer, a.device AS sharer_device
       FROM ict_rewards r
       LEFT JOIN ict_challenges c ON c.code = r.challenge_code
       LEFT JOIN ict_attempts a ON a.id = c.attempt_id
      WHERE r.friend_id = $1 AND r.role = 'friend' AND r.status = 'waiting'
      FOR UPDATE OF r`,
    [friendId],
  )
  const r = rows[0]
  if (!r) return null
  const seen = await client.query<{ on_device: number; on_network: number }>(
    `SELECT COUNT(*) FILTER (WHERE device = $1)::int AS on_device,
            COUNT(*) FILTER (WHERE network = $2 AND created_at > NOW() - INTERVAL '1 day')::int AS on_network
       FROM ict_rewards WHERE role = 'friend'`,
    [r.device, r.network],
  )
  const reason = holdReason({ accountsOnDevice: seen.rows[0]!.on_device, accountsOnNetwork: seen.rows[0]!.on_network, sharerDevice: r.sharer_device === r.device })
  const status = reason ? 'held' : 'ready'
  await client.query(`UPDATE ict_rewards SET status = $2, reason = $3, decided_at = NOW() WHERE id = $1`, [r.id, status, reason])
  if (!r.sharer || r.sharer === friendId) return null

  // Friends confirming at the same moment queue here, so the day's limit holds
  await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`ict-sharer:${r.sharer}`])
  const today = await client.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM ict_rewards WHERE user_id = $1 AND role = 'sharer' AND status IN ('ready', 'paid', 'held') AND created_at >= ${LAGOS_TODAY}`,
    [r.sharer],
  )
  const capped = today.rows[0]!.n >= ICT_FRIENDS_A_DAY
  await client.query(
    `INSERT INTO ict_rewards (id, friend_id, role, user_id, challenge_code, amount, status, reason, decided_at)
     VALUES ($1, $2, 'sharer', $3, $4, $5, $6, $7, NOW()) ON CONFLICT (friend_id, role) DO NOTHING`,
    [createId(), friendId, r.sharer, r.challenge_code, ICT_REWARD, capped ? 'capped' : status, capped ? `More than ${ICT_FRIENDS_A_DAY} friends today` : reason],
  )
  return r.sharer
}

/** Put any ready ₦ in the player's bank and leave them the "you got ₦" card. Waits quietly until they have a game. */
export async function settleIctRewards(userId: string) {
  const paid = await inTransaction(async (client) => {
    const { rows } = await client.query<{ id: string; role: 'friend' | 'sharer'; amount: string; challenge_code: string; character_id: string; friend: string }>(
      `SELECT r.id, r.role, r.amount, r.challenge_code, c.id AS character_id, f.username AS friend
         FROM ict_rewards r
         JOIN characters c ON c.user_id = r.user_id
         JOIN game_state g ON g.character_id = c.id
         JOIN users f ON f.id = r.friend_id
        WHERE r.user_id = $1 AND r.status = 'ready'
        ORDER BY r.created_at
        FOR UPDATE OF r SKIP LOCKED`,
      [userId],
    )
    for (const r of rows) {
      const amount = Number(r.amount)
      const wrote = await applyCash(client, r.character_id, amount, r.role === 'friend' ? 'ICT challenge: welcome reward' : `ICT challenge: @${r.friend} joined`, 'gift')
      if (!wrote.ok) throw new Error(wrote.error)
      await client.query(`UPDATE ict_rewards SET status = 'paid', decided_at = NOW() WHERE id = $1`, [r.id])
      await client.query(
        `INSERT INTO player_gifts (gift_id, character_id, amount, title, message) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
        [
          `ict-${r.id}`,
          r.character_id,
          amount,
          r.role === 'friend' ? 'Welcome to Ekpoma Life' : `@${r.friend} joined from your link`,
          r.role === 'friend' ? `You finished your first exam. ${naira(amount)} is in your bank.` : `Your ICT challenge brought a friend in. ${naira(amount)} is in your bank.`,
        ],
      )
    }
    return rows
  })
  for (const r of paid) trackIct('reward_paid', { userId, code: r.challenge_code, detail: r.role })
  return paid.length
}

/** Opening the game: pay what's ready, and note friends who came back a day or a week later. */
export async function onIctPlayerBack(userId: string) {
  await settleIctRewards(userId)
  const { rows } = await pool.query<{ days: number }>(
    `SELECT ((NOW() AT TIME ZONE 'Africa/Lagos')::date - (created_at AT TIME ZONE 'Africa/Lagos')::date)::int AS days
       FROM ict_rewards WHERE friend_id = $1 AND role = 'friend'`,
    [userId],
  )
  const days = rows[0]?.days
  if (days === 1 || days === 7) trackIct(`returned_day_${days}`, { userId })
}

/** What the game shows you about your own ICT account: is ₦ waiting on your email, and what's left to fill in. */
export async function myIctAccount(userId: string) {
  const { rows } = await pool.query<{ email: string | null; confirmed: boolean; no_birthday: boolean; username: string; waiting: string | null; rename: boolean }>(
    `SELECT u.email, u.email_confirmed_at IS NOT NULL AS confirmed, u.date_of_birth IS NULL AS no_birthday, u.username,
            (SELECT amount FROM ict_rewards WHERE friend_id = u.id AND role = 'friend' AND status = 'waiting') AS waiting,
            EXISTS (SELECT 1 FROM ict_events e WHERE e.user_id = u.id AND e.name = 'guest_saved' AND e.at > NOW() - make_interval(days => $2)) AS rename
       FROM users u WHERE u.id = $1`,
    [userId, RENAME_DAYS],
  )
  const r = rows[0]!
  return { ok: true as const, email: r.email, confirmed: r.confirmed, waiting: Number(r.waiting ?? 0), username: r.username, canRename: r.rename, needsBirthday: r.rename && r.no_birthday }
}

/** The rest of the sign-up, once they've saved: a username they like, and their birthday. */
export async function finishAccount(userId: string, input: { username?: string; dateOfBirth?: string }): Promise<Fail | { ok: true }> {
  const account = await myIctAccount(userId)
  if (!account.canRename) return fail(409, 'This can’t be changed here any more.')
  try {
    await pool.query(`UPDATE users SET username = COALESCE($2, username), date_of_birth = COALESCE(date_of_birth, $3::date) WHERE id = $1`, [
      userId,
      input.username ?? null,
      input.dateOfBirth ?? null,
    ])
  } catch (error) {
    if (uniqueClash(error)) return fail(409, 'That username is taken.')
    throw error
  }
  return { ok: true }
}

// —— The owner's page ——

export async function ictOverview() {
  const [events, held, totals] = await Promise.all([
    pool.query<{ name: string; week: number; total: number }>(
      `SELECT name, COUNT(*) FILTER (WHERE at > NOW() - INTERVAL '7 days')::int AS week, COUNT(*)::int AS total FROM ict_events GROUP BY name`,
    ),
    pool.query<{ friendId: string; friend: string; sharer: string | null; reason: string | null; amount: string; at: Date }>(
      `SELECT r.friend_id AS "friendId", f.username AS friend, s.username AS sharer, r.reason, r.amount, r.created_at AS at
         FROM ict_rewards r JOIN users f ON f.id = r.friend_id
         LEFT JOIN ict_rewards o ON o.friend_id = r.friend_id AND o.role = 'sharer' AND o.status = 'held'
         LEFT JOIN users s ON s.id = o.user_id
        WHERE r.role = 'friend' AND r.status = 'held' ORDER BY r.created_at LIMIT 100`,
    ),
    pool.query<{ paid: string | null }>(`SELECT SUM(amount) AS paid FROM ict_rewards WHERE status = 'paid'`),
  ])
  return { ok: true as const, events: events.rows, held: held.rows.map((h) => ({ ...h, amount: Number(h.amount) })), paid: Number(totals.rows[0]?.paid ?? 0) }
}

/** The owner looked at a held payout: pay both friends, or neither. */
export async function decideHeld(friendId: string, pay: boolean): Promise<Fail | { ok: true }> {
  const { rows } = await pool.query<{ user_id: string }>(
    `UPDATE ict_rewards SET status = $2, decided_at = NOW() WHERE friend_id = $1 AND status = 'held' RETURNING user_id`,
    [friendId, pay ? 'ready' : 'refused'],
  )
  if (!rows.length) return fail(404, 'Already decided.')
  if (pay) for (const r of rows) await settleIctRewards(r.user_id)
  return { ok: true }
}

