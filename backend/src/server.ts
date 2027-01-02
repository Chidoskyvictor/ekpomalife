import { houseRoutes } from './routes/houses.js'
import { carRoutes } from './routes/cars.js'
import { giftsRoutes } from './routes/gifts.js'
import { streetTipRoutes } from './routes/street-tip.js'
import { radioRoutes } from './routes/radio.js'
import { nearbyRoutes } from './routes/nearby.js'
import { callRoutes } from './routes/calls.js'
import { familyRoutes } from './routes/family.js'
import { forbesRoutes } from './routes/forbes.js'
import { gigsRoutes } from './routes/gigs.js'
import { musicRoutes } from './routes/music.js'
import { sweepGigs } from './game/gigs.js'
import { sweepPhotos } from './game/chat.js'
import { reconcilePendingTopups } from './game/wallet-topup.js'
import { interactionRoutes } from './routes/interactions.js'
import { hubRoutes } from './routes/hub.js'
import { rentalsRoutes } from './routes/rentals.js'
import { schoolRoutes } from './routes/school.js'
import { skillRoutes } from './routes/skills.js'
import { missionRoutes } from './routes/missions.js'
import { dailyRoutes } from './routes/daily.js'
import { coachRoutes } from './routes/coach.js'
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import websocket from '@fastify/websocket'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import { env } from './env.js'
import { pool } from './db.js'
import { runMigrations } from './migrations.js'
import { ictRoutes } from './routes/ict.js'
import { registerRateLimit } from './rate-limit.js'
import { renewedSessions } from './auth/current-user.js'
import { SESSION_COOKIE, setSessionCookie } from './auth/session.js'
import { characterRoutes } from './routes/character.js'
import { economyRoutes } from './routes/economy.js'
import { homeBuyRoutes } from './routes/home-buy.js'
import { roomRoutes } from './routes/room.js'
import { phoneRoutes } from './routes/phone.js'
import { travelRoutes } from './routes/travel.js'
import { forgotRoutes } from './routes/forgot.js'
import { gameRoutes } from './routes/game.js'
import { loginRoutes } from './routes/login.js'
import { meRoutes } from './routes/me.js'
import { signupRoutes } from './routes/signup.js'
import { statsRoutes } from './routes/stats.js'
import { hostelRoutes } from './routes/hostels.js'
import { investRoutes } from './routes/invest.js'
import { etaRoutes } from './routes/eta.js'
import { cryptoRoutes } from './routes/crypto.js'
import { playersRoutes } from './routes/players.js'
import { venueRoutes } from './routes/venues.js'
import { gamesRoutes } from './routes/games.js'
import { resumeChessMatches } from './game/chess-match.js'
import { whotRoutes } from './routes/whot.js'
import { adminRoutes } from './routes/admin.js'
import { spacesRoutes } from './routes/spaces.js'
import { anonymousRoutes } from './routes/anonymous.js'
import { walletRoutes } from './routes/wallet.js'

const app = Fastify({
  logger: true,
  bodyLimit: 4096,
  // Render / Railway terminate TLS — trust X-Forwarded-* for HTTPS + client IP.
  trustProxy: true,
})

await app.register(helmet, { global: true })
const allowedOrigins = [
  ...new Set([
    ...env.FRONTEND_ORIGIN.split(',').map((value) => value.trim()).filter(Boolean),
    'http://localhost:3000',
    'https://ekpomalife.app',
    'https://www.ekpomalife.app',
    'https://ekpomalife.vercel.app',
  ]),
]

await app.register(cors, {
  origin(origin, callback) {
    // Same-origin tooling, curl, and health checks may omit Origin.
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true)
      return
    }
    callback(null, false)
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'OPTIONS'],
})
await app.register(cookie)
// Rolling login: when a request pushed the session's expiry out, send the cookie again with the new
// date (unless this reply is logging out or setting a new session itself).
app.addHook('onSend', async (request, reply, payload) => {
  const renewed = renewedSessions.get(request)
  if (!renewed) return payload
  const already = reply.getHeader('set-cookie')
  const list = Array.isArray(already) ? already : already ? [String(already)] : []
  if (!list.some((c) => String(c).startsWith(`${SESSION_COOKIE}=`))) setSessionCookie(reply, renewed.token, renewed.expiresAt)
  return payload
})
await app.register(websocket)
await registerRateLimit(app)

// Route map is a dev convenience only — production doesn't advertise its endpoints.
const ROUTE_MAP = {
  health: '/health',
  signup: 'POST /auth/signup',
  login: 'POST /auth/login',
  me: 'GET /auth/me',
  stats: 'GET /stats',
  forgot: 'POST /auth/forgot',
  reset: 'POST /auth/reset',
  character: 'GET /character',
  look: 'POST /character/look',
  traits: 'POST /character/traits',
  dream: 'POST /character/dream',
  dreamCheck: 'POST /character/dream/check',
  startingMoney: 'POST /character/starting-money',
  setup: 'POST /character/setup',
  gameState: 'GET /game/state',
  gameAction: 'POST /game/action',
  jobs: 'GET /jobs',
  jobsApply: 'POST /jobs/apply',
  jobsShift: 'POST /jobs/shift',
  shop: 'GET /shop',
  shopBuy: 'POST /shop/buy',
  inventory: 'GET /inventory',
  inventoryUse: 'POST /inventory/use',
  rent: 'GET /rent',
  rentPay: 'POST /rent/pay',
  hustles: 'GET /hustles',
  hustlesRun: 'POST /hustles/run',
  ledger: 'GET /ledger',
  room: 'GET /room',
  roomVisit: 'GET /room/:username',
  roomBuy: 'POST /room/buy',
  roomLayout: 'PUT /room/layout',
  roomStyle: 'PUT /room/style',
  roomSell: 'POST /room/sell',
  phone: 'GET /phone',
  phoneDataBuy: 'POST /phone/data/buy',
  phoneCharge: 'POST /phone/charge',
  phoneOpen: 'POST /phone/open',
  phoneSettings: 'PATCH /phone/settings',
  phoneNotifications: 'GET /phone/notifications',
  rideQuote: 'GET /ride/quote',
  ride: 'POST /ride',
  playerProfileMe: 'GET /players/me/profile',
  playerProfilePatch: 'PATCH /players/me/profile',
  playerProfile: 'GET /players/:id/profile',
  hostelSearch: 'GET /hostels/search?q=',
  hostelMe: 'GET /hostels/me',
  hostelCreate: 'POST /hostels',
  hostelJoin: 'POST /hostels/:id/join',
  hostelLeave: 'POST /hostels/leave',
  hostelMembers: 'GET /hostels/:id/members',
  chats: 'GET /chats',
  chatUnread: 'GET /chats/unread',
  chatMessages: 'GET|POST /chats/:id/messages',
  chatRead: 'POST /chats/:id/read',
  chatTyping: 'POST /chats/:id/typing',
  chatClear: 'POST /chats/:id/clear',
  chatPin: 'POST /chats/:id/pin',
  chatDelete: 'POST /chats/messages/:seq/delete',
  chatReport: 'POST /chats/messages/:seq/report',
  playerSearch: 'GET /players/search?q=',
  chatDirect: 'POST /chats/direct',
  spaces: 'GET /spaces?tab=live|upcoming|mine|here&place_id=',
  spaceCreate: 'POST /spaces',
  spaceJoin: 'POST /spaces/:id/join',
  spaceJoinCode: 'POST /spaces/join-code/:code',
  anonymousFeed: 'GET /anonymous/feed?sort=new|trending&category=&wall=',
  anonymousPost: 'POST /anonymous/posts',
  anonymousWalls: 'GET|POST /anonymous/walls',
  ictExam: 'POST /ict/exams',
  ictSubmit: 'POST /ict/exams/:id/submit',
  ictShare: 'POST /ict/exams/:id/share',
  ictChallenge: 'GET /ict/c/:code',
  ictBoard: 'GET /ict/board',
  ictSave: 'POST /ict/save',
  walletPacks: 'GET /wallet/packs',
  walletTopupInit: 'POST /wallet/topup/init',
  walletTopupVerify: 'GET /wallet/topup/verify/:reference',
}
app.get('/', async () =>
  env.NODE_ENV === 'production' ? { ok: true, name: 'Ekpoma Life API' } : { ok: true, name: 'Ekpoma Life API', ...ROUTE_MAP },
)

// Never rate limited — uptime monitors must not see 429s.
app.get('/health', { config: { rateLimit: false } }, async (request, reply) => {
  try {
    await pool.query('SELECT 1')
    return { ok: true, db: true }
  } catch (error) {
    request.log.error(error)
    return reply.code(503).send({ ok: false, db: false, error: 'Database unavailable' })
  }
})

await app.register(statsRoutes)
await app.register(signupRoutes)
await app.register(loginRoutes)
await app.register(meRoutes)
await app.register(forgotRoutes)
await app.register(characterRoutes)
await app.register(gameRoutes)
await app.register(economyRoutes)
await app.register(roomRoutes)
await app.register(homeBuyRoutes)
await app.register(phoneRoutes)
await app.register(familyRoutes)
await app.register(forbesRoutes)
await app.register(gigsRoutes)
await app.register(musicRoutes)
await app.register(travelRoutes)
await app.register(playersRoutes)
await app.register(hostelRoutes)
await app.register(investRoutes)
await app.register(etaRoutes)
await app.register(cryptoRoutes)
await app.register(venueRoutes)
await app.register(gamesRoutes)
await app.register(whotRoutes)
await app.register(spacesRoutes)
await app.register(anonymousRoutes)
await app.register(adminRoutes)
await app.register(hubRoutes)
await app.register(rentalsRoutes)
await app.register(walletRoutes)
await app.register(houseRoutes)
await app.register(carRoutes)
await app.register(nearbyRoutes)
await app.register(callRoutes)
await app.register(giftsRoutes)
await app.register(streetTipRoutes)
await app.register(radioRoutes)
await app.register(interactionRoutes)
await app.register(schoolRoutes)
await app.register(skillRoutes)
await app.register(missionRoutes)
await app.register(dailyRoutes)
await app.register(coachRoutes)
await app.register(ictRoutes)

const shutdown = async () => {
  await app.close()
  await pool.end()
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

await runMigrations()
await app.listen({ port: env.PORT, host: '0.0.0.0' })
// Gigs: pay out jobs nobody answered after 24h, refund no-shows (also runs before every Gigs list)
setInterval(() => void sweepPhotos().catch((e) => console.error('photo sweep', e?.message)), 60 * 60_000).unref()
setInterval(() => void sweepGigs().catch((e) => console.error('gig sweep', e?.message)), 5 * 60_000).unref()
// Top-ups the Paystack webhook missed: ask Paystack and credit them (never twice), close long-abandoned ones
setInterval(() => void reconcilePendingTopups().catch((e) => console.error('topup reconcile', e?.message)), 5 * 60_000).unref()
// Chess matches that were running when the server last stopped keep their clocks going
void resumeChessMatches().catch((error) => app.log.error(error, 'resume chess matches'))
