import { env } from '../env.js'
import { pool } from '../db.js'
import { createId } from '../ids.js'
import { ICT_GRACE_SECONDS, ICT_SECONDS, isIctCourse, markAnswers, newChallengeCode, pickPaper, rightAnswers, shuffle, whoWon } from './ict-rules.js'

/* Exams at the ICT: the server hands out the questions, holds the clock and marks the paper, so a shared score is a
   real one. A player is their user id; a guest is the random device id their browser keeps. */

export type Sitter = { userId: string | null; device: string }
type Fail = { ok: false; status: number; code?: string; error: string }
const fail = (status: number, error: string, code?: string): Fail => ({ ok: false, status, error, code })

/** One line for the owner's numbers. Never holds anything up. */
export function trackIct(name: string, e: { userId?: string | null; device?: string | null; code?: string | null; detail?: string | null } = {}) {
  void pool
    .query(
      `INSERT INTO ict_events (name, user_id, device, challenge_code, detail) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
      [name, e.userId ?? null, e.device ?? null, e.code ?? null, e.detail ?? null],
    )
    .catch((error) => console.error('[ict] event not saved', name, error))
}

/** Exam season (CHALLENGE_WEEK_UNTIL=2027-02-14, Lagos time, last day included): links say "Challenge week". */
export function challengeWeek(now = new Date(), until = env.CHALLENGE_WEEK_UNTIL) {
  return Boolean(until) && now.toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' }) <= until!
}

type AttemptRow = {
  id: string
  user_id: string | null
  device: string
  course: string
  question_ids: number[]
  challenge_code: string | null
  ambassador: string | null
  seconds: number | null
  score: number | null
  counted: boolean
  finished_at: Date | null
  /** Seconds since it started, by the database's clock. */
  elapsed: number
}
const ATTEMPT = `id, user_id, device, course, question_ids, challenge_code, ambassador, seconds, score, counted, finished_at,
  EXTRACT(EPOCH FROM NOW() - started_at)::float8 AS elapsed`

/** $1 = user id (or null), $2 = device: a guest's sitting belongs to their phone until they save. */
const MINE = `(user_id = $1 OR (user_id IS NULL AND device = $2))`

/** Their name in the game. Someone whose name was taken is "Player <username>" there: a card says their real name. */
const SHOWN_NAME = `COALESCE(NULLIF(p.display_name, LEFT('Player ' || u.username, 20)), u.name)`

type ChallengeRow = { code: string; attempt_id: string; course: string; question_ids: number[]; score: number; seconds: number; user_id: string | null; device: string; name: string | null; look: unknown; department: string | null }

async function findChallenge(code: string) {
  const { rows } = await pool.query<ChallengeRow>(
    `SELECT c.code, c.attempt_id, a.course, a.question_ids, a.score, a.seconds, a.user_id, a.device,
            ${SHOWN_NAME} AS name, ch.appearance AS look, NULLIF(p.department, 'Undeclared') AS department
       FROM ict_challenges c
       JOIN ict_attempts a ON a.id = c.attempt_id
       LEFT JOIN users u ON u.id = a.user_id
       LEFT JOIN player_profiles p ON p.user_id = a.user_id
       LEFT JOIN characters ch ON ch.user_id = a.user_id
      WHERE c.code = $1`,
    [code],
  )
  return rows[0] ?? null
}

const isOwn = (c: ChallengeRow, who: Sitter) => (c.user_id ? c.user_id === who.userId : c.device === who.device)

/** Your finished go at someone's challenge (only the first one counts). */
async function myGo(code: string, who: Sitter) {
  const { rows } = await pool.query<AttemptRow>(
    `SELECT ${ATTEMPT} FROM ict_attempts WHERE ${MINE} AND challenge_code = $3 AND finished_at IS NOT NULL ORDER BY finished_at LIMIT 1`,
    [who.userId, who.device, code],
  )
  return rows[0] ?? null
}

const gone = () => fail(404, 'This challenge is no longer here. Ask your friend for a new link.', 'NO_CHALLENGE')

/** What the link shows before the exam: never the questions or anyone's answers. */
export async function readChallenge(code: string, who: Sitter) {
  const c = await findChallenge(code)
  if (!c) return gone()
  const mine = await myGo(code, who)
  return {
    ok: true as const,
    challenge: {
      code,
      course: c.course,
      name: c.name,
      look: c.look ?? null,
      department: c.department,
      score: c.score,
      total: c.question_ids.length,
      seconds: c.seconds,
      place: c.user_id ? await departmentPlace(c.user_id) : null,
      week: challengeWeek(),
      own: isOwn(c, who),
      guest: !who.userId,
      mine: mine ? { id: mine.id, score: mine.score!, seconds: mine.seconds! } : null,
    },
  }
}

/** Hand out a paper. From a challenge it's the same questions in another order; opening it again carries on the same sitting. */
export async function startExam(who: Sitter, input: { course?: string; code?: string; ambassador?: string }) {
  let course = input.course ?? ''
  let ids: number[] = []
  if (input.code) {
    const c = await findChallenge(input.code)
    if (!c) return gone()
    if (isOwn(c, who)) return fail(409, 'This is your own challenge. Send it to a friend.', 'OWN_CHALLENGE')
    if (await myGo(input.code, who)) return fail(409, 'You already took this challenge.', 'ALREADY_TAKEN')
    const { rows } = await pool.query<AttemptRow>(
      `SELECT ${ATTEMPT} FROM ict_attempts
        WHERE ${MINE} AND challenge_code = $3 AND finished_at IS NULL AND started_at > NOW() - make_interval(secs => $4)
        ORDER BY started_at DESC LIMIT 1`,
      [who.userId, who.device, input.code, ICT_SECONDS],
    )
    const open = rows[0]
    if (open) return { ok: true as const, exam: { id: open.id, course: open.course, questions: open.question_ids, secondsLeft: ICT_SECONDS - open.elapsed } }
    course = c.course
    ids = shuffle(c.question_ids)
  } else {
    if (!isIctCourse(course)) return fail(400, 'That course isn’t here yet.')
    const { rows } = await pool.query<{ question_ids: number[] }>(
      `SELECT question_ids FROM ict_attempts WHERE ${MINE} AND course = $3 ORDER BY started_at DESC LIMIT 1`,
      [who.userId, who.device, course],
    )
    ids = pickPaper(course, rows[0]?.question_ids)
  }
  const id = createId()
  await pool.query(
    `INSERT INTO ict_attempts (id, user_id, device, course, question_ids, challenge_code, ambassador) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, who.userId, who.device, course, ids, input.code ?? null, input.ambassador ?? null],
  )
  if (input.code) trackIct('challenge_started', { ...who, code: input.code, detail: input.ambassador })
  return { ok: true as const, exam: { id, course, questions: ids, secondsLeft: ICT_SECONDS } }
}

/** Mark it. Sending the same paper twice (bad network) gives the same result back. */
export async function submitExam(who: Sitter, id: string, answers: number[]) {
  const { rows } = await pool.query<AttemptRow>(`SELECT ${ATTEMPT} FROM ict_attempts WHERE id = $3 AND ${MINE}`, [who.userId, who.device, id])
  const a = rows[0]
  if (!a) return fail(404, 'We can’t find this paper. Start a new one.', 'NO_EXAM')
  if (!a.finished_at) {
    const given = a.question_ids.map((_, i) => answers[i] ?? -1)
    const score = markAnswers(a.course, a.question_ids, given)
    const done = await pool.query(
      `UPDATE ict_attempts
          SET finished_at = NOW(), answers = $2, score = $3, seconds = $4, counted = $5, user_id = COALESCE(user_id, $6)
        WHERE id = $1 AND finished_at IS NULL`,
      [id, given, score, Math.min(ICT_SECONDS, Math.max(1, Math.round(a.elapsed))), a.elapsed <= ICT_SECONDS + ICT_GRACE_SECONDS, who.userId],
    )
    if (done.rowCount) {
      trackIct('exam_finished', { ...who, code: a.challenge_code, detail: `${a.course} ${score}/${a.question_ids.length}` })
      if (a.challenge_code) trackIct('challenge_finished', { ...who, code: a.challenge_code, detail: a.ambassador })
    }
  }
  return readResult(who, id)
}

/** A finished paper: the score, the right answers, your department's place, and the challenger's score beside yours. */
export async function readResult(who: Sitter, id: string) {
  const { rows } = await pool.query<AttemptRow & { answers: number[] }>(
    `SELECT ${ATTEMPT}, answers FROM ict_attempts WHERE id = $3 AND ${MINE} AND finished_at IS NOT NULL`,
    [who.userId, who.device, id],
  )
  const a = rows[0]
  if (!a) return fail(404, 'We can’t find this paper. Start a new one.', 'NO_EXAM')
  const [challenger, place] = await Promise.all([a.challenge_code ? findChallenge(a.challenge_code) : null, a.user_id ? departmentPlace(a.user_id) : null])
  const mine = { score: a.score!, seconds: a.seconds! }
  return {
    ok: true as const,
    result: {
      id,
      course: a.course,
      questions: a.question_ids,
      answers: a.answers,
      right: rightAnswers(a.course, a.question_ids),
      ...mine,
      total: a.question_ids.length,
      counted: a.counted,
      place,
      week: challengeWeek(),
      versus: challenger
        ? { code: challenger.code, name: challenger.name, score: challenger.score, seconds: challenger.seconds, winner: a.counted ? whoWon(mine, challenger) : null }
        : null,
    },
  }
}

/** The link for one of your finished papers (the same one every time). */
export async function shareExam(who: Sitter, id: string) {
  const { rows } = await pool.query<{ counted: boolean }>(`SELECT counted FROM ict_attempts WHERE id = $3 AND ${MINE} AND finished_at IS NOT NULL`, [who.userId, who.device, id])
  if (!rows[0]) return fail(404, 'We can’t find this paper. Start a new one.', 'NO_EXAM')
  if (!rows[0].counted) return fail(409, 'This paper came in after time, so it can’t be a challenge. Try another one.', 'NOT_COUNTED')
  for (let tries = 0; tries < 5; tries++) {
    await pool.query(`INSERT INTO ict_challenges (code, attempt_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [newChallengeCode(), id])
    const made = await pool.query<{ code: string }>(`SELECT code FROM ict_challenges WHERE attempt_id = $1`, [id])
    const c = made.rows[0] && (await findChallenge(made.rows[0].code))
    if (c) return { ok: true as const, code: c.code, name: c.name }
  }
  return fail(500, 'Could not make the link. Try again.')
}

/** How your links are doing: who tried, who joined, and who beat you. */
export async function myChallenges(who: Sitter) {
  const { rows } = await pool.query<{ tried: number; joined: number; beat: number; name: string | null; score: number | null; total: number | null }>(
    `WITH mine AS (
       SELECT c.code, a.score, a.seconds FROM ict_challenges c JOIN ict_attempts a ON a.id = c.attempt_id WHERE ${MINE}
     ), goes AS (
       SELECT DISTINCT ON (m.code, COALESCE(t.user_id, t.device)) t.user_id, t.score, t.seconds, CARDINALITY(t.question_ids) AS total,
              (t.score > m.score OR (t.score = m.score AND t.seconds < m.seconds)) AS beat
         FROM mine m JOIN ict_attempts t ON t.challenge_code = m.code AND t.counted
        ORDER BY m.code, COALESCE(t.user_id, t.device), t.finished_at
     ), best AS (
       SELECT g.score, g.total, ${SHOWN_NAME} AS name
         FROM goes g LEFT JOIN users u ON u.id = g.user_id LEFT JOIN player_profiles p ON p.user_id = g.user_id
        WHERE g.beat ORDER BY g.score DESC, g.seconds LIMIT 1
     )
     SELECT (SELECT COUNT(*) FROM goes)::int AS tried,
            (SELECT COUNT(DISTINCT r.friend_id) FROM ict_rewards r JOIN mine m ON m.code = r.challenge_code WHERE r.role = 'friend')::int AS joined,
            (SELECT COUNT(*) FROM goes WHERE beat)::int AS beat,
            best.name, best.score, best.total
       FROM (SELECT 1) one LEFT JOIN best ON TRUE`,
    [who.userId, who.device],
  )
  const r = rows[0]!
  return { ok: true as const, tried: r.tried, joined: r.joined, beat: r.beat, best: r.score === null ? null : { name: r.name, score: r.score, total: r.total! } }
}

/* Departments this week (Monday, Lagos time): each saved player's best score in each course, added up. Bringing
   friends in lifts your department, and one person can't do it alone by sitting the exam all night. */
const RANKING = `
  WITH best AS (
    SELECT user_id, course, MAX(score) AS score FROM ict_attempts
     WHERE counted AND user_id IS NOT NULL
       AND finished_at >= (date_trunc('week', NOW() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos')
     GROUP BY user_id, course
  )
  SELECT p.department, SUM(b.score)::int AS points, COUNT(DISTINCT b.user_id)::int AS players, (RANK() OVER (ORDER BY SUM(b.score) DESC))::int AS place
    FROM best b JOIN player_profiles p ON p.user_id = b.user_id
   WHERE p.department <> 'Undeclared'
   GROUP BY p.department`
type Place = { department: string; points: number; players: number; place: number }

export async function departmentRanking(userId: string | null) {
  const { rows } = await pool.query<Place>(`${RANKING} ORDER BY place, p.department`)
  return { ok: true as const, week: challengeWeek(), top: rows.slice(0, 5), mine: userId ? await departmentPlace(userId, rows) : null }
}

async function departmentPlace(userId: string, ranking?: Place[]) {
  const mine = await pool.query<{ department: string }>(`SELECT department FROM player_profiles WHERE user_id = $1`, [userId])
  const rows = ranking ?? (await pool.query<Place>(RANKING)).rows
  return rows.find((r) => r.department === mine.rows[0]?.department) ?? null
}

/** Logged in on a phone where you played as a guest: those papers are yours. */
export async function claimGuestPapers(userId: string, device: string) {
  await pool.query(`UPDATE ict_attempts SET user_id = $1 WHERE user_id IS NULL AND device = $2`, [userId, device])
}

