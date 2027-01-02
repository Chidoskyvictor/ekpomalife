---
name: ekpoma-life-ui
description: Design and build Ekpoma Life's interface in Claude Code. Ekpoma Life is a low-poly 3D campus life-sim in the browser for students around Ekpoma, played mostly on low-end Android phones. Use for any Ekpoma Life screen, HUD, menu, bottom sheet, phone app, place card, shop, onboarding step, loading screen, quest card, notification ask, design token, UI audit, redesign prompt or in-game copy.
---

# Ekpoma Life UI

Ekpoma Life is a low-poly 3D web game (no app store) set on the AAU campus in Ekpoma. Most players are students on Tecno-class Android phones on paid mobile data, plus some iPhones in Safari. Most of them gather at the club at night; departments and classes, hostels, shops, the library, racing and the CBT/ICT exam hall are the other reasons to log in. Only a few dozen players are online at the busiest time, so **density beats size**: fewer, richer, busier places. One developer builds and maintains everything, so every screen must be cheap to build, cheap to run and easy to keep working.

The feeling to aim for: **a night out on campus with friends**. Warm, local, a bit playful, never slick or luxury. The UI should look like it belongs to the faceted low-poly world behind it.

## Non-negotiables

1. **The world is the pitch.** Players enter the live 3D world as a guest before any sign-up, in under 60 seconds.
2. **Thumbs only.** Everything a player taps lives in the bottom 40% of a portrait phone screen. The top edge is for reading.
3. **One interruption per visit, at most.** Never stack pop-ups. Every modal and random event has a way to dismiss it.
4. **Never advertise emptiness.** No "0 people here". A quiet place shows the next time it gets busy, the nearest busy place, or an invite button.
5. **Fixed, visible rewards and honest money.** Rewards are shown before the task. No spin wheels, chests, loot boxes, random packs, fake countdowns, pay-to-win, paid academic advantage, paid visibility or cash-out.
6. **Performance gates block shipping** (see Performance gates). A screen that breaks them doesn't ship.
7. **Trust bugs before new screens.** Blank shop names, wrong copy (like "club" text inside a classroom), an invisible avatar or an event that can't be dismissed get fixed before any new UI is built.
8. **Original only.** Borrow principles from other life-sims, never their assets, names, colours, layouts, wording or branding.

## Design tokens (one file, one source)

Define every token once in a single CSS file. Components use tokens only, never hard-coded colours.

### Light and dark

- **Light is the default. Navy is for dark mode only** (`:root[data-theme='dark']`, switched in Phone > Settings). Every screen must work in both; check both before finishing.
- In light mode, bars, sheets and cards are white with dark text. Yellow stays the accent in both modes.
- **Anything the player reads or answers is always light:** questions, exams, long text. Dark question screens were tried and rejected.
- The bar's colours are the `--nav-*` tokens in `app/globals.css` (`--nav-bg`, `--nav-line`, `--nav-edge`, `--nav-ink`, `--nav-muted`, `--nav-active`, `--nav-active-edge`, `--nav-on-active`). Reuse them for anything that sits with the bar.

### Colour: "Campus After Dark" (dark mode)

| Token | Hex | Use |
|---|---|---|
| `--bg` | `#13203A` | Page and sheet background (warm midnight blue) |
| `--surface` | `#1E3156` | Cards, pills, rows inside sheets |
| `--surface-2` | `#2A4170` | Pressed rows, selected chips, nested cards |
| `--ink` | `#F5F1E8` | Main text (14.4:1 on bg, 11.4:1 on surface) |
| `--muted` | `#A9B6CC` | Secondary text (7.9:1 on bg, 6.3:1 on surface) |
| `--accent` | `#FFC23A` | The one primary accent: primary buttons and live states. Text on it is `--bg` (10.1:1) |
| `--accent-edge` | `#C8921A` | 3px bottom edge under accent buttons |
| `--hot` | `#FF6B5E` | Club coral: "on now", Hang out tag. Large or bold text only on `--surface` (4.6:1) |
| `--ok` | `#3DDC97` | Money in, done, streak kept (campus green) |
| `--info` | `#5BC8F0` | Sky: Study tag, tips, links |
| `--gold` | `#FFC23A` | Money amounts (same hue as accent; always paired with ₦) |
| `--danger` | `#FF6B5E` | Errors and destructive actions, always with an icon and words |
| `--scrim` | `rgba(0,0,0,0.6)` | Behind sheets and modals |

If the game's existing splash or logo already has a brand colour (for example a sunset orange), use that hex for `--accent` instead of yellow, and check that `--bg` text on it is still at least 4.5:1. Keep the rest of the palette.

Category colours stay fixed everywhere: **Hang out = coral, Study = sky, Race = yellow.** Money in is `--ok` with a + sign, money out is `--muted` with a − sign. Never red for ordinary spending.

### Type

- System font stack for everything: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`.
- Optional: one heading font (for example Bricolage Grotesque 700), one woff2 file, Latin subset, 25 KB or less, `font-display: swap`. Nothing else.
- Scale (CSS px): 12 / 14 / 16 / 20 / 24 / 28. Body text 16 (readable in sunlight), never below 14 except tiny labels at 12.
- Wallet, timers and scores use `font-variant-numeric: tabular-nums`.

### Small and refined (the owner's rule)

Big buttons and heavy text look cheap. Inside apps, sheets and headers:

- **Small to look at, full size to tap.** Header and tool buttons are 32px circles with a 15 to 17px icon at `strokeWidth={1.75}`; inputs and the button beside them 38 to 40px; menu rows 40 to 42px; tags 28px. An invisible `::after` brings the tap area up to about 48px tall.
- **Quiet type.** Titles 17px, names 15px, both weight 600. Body 14 to 15px at 400. Actions and labels 500. Nothing at 700 or 800 except game numbers and big in-world buttons. Titles get a slightly tight letter-spacing (-0.015em).
- **One filled button per screen.** The rest are white with a hairline border, no thick edge.
- **Nothing sits on top of an icon.** A count goes beside its icon and the button widens (`.toolWide`), never a badge overlapping the drawing.
- **Use the full width.** Sheets run edge to edge. Leave out anything that repeats what the screen already says.
- Don't list an action in a menu when its button is already on screen.

### Shape, spacing, motion

- Radius 12px on buttons and cards, 20px on sheet tops, 999px on pills. Faceted, not pillowy.
- Signature detail: cut one top corner of badges, category tags and card headers at 45° (`clip-path`) so the UI echoes the low-poly world.
- Depth comes from a hard edge (`box-shadow: 0 3px 0` in the surface's own edge colour: `--accent-edge` under yellow, `--nav-edge` under the bar), never a soft blurred shadow. Pressed buttons sink 2px onto it.
- Spacing scale 4 / 8 / 12 / 16 / 24. The bottom bar is 44px plus the safe-area inset (see Bottom bar).
- Motion 150 to 250ms ease, `transform` and `opacity` only. Honour `prefers-reduced-motion` (fades of 100ms or less). No camera head-bob.

### Icons

- One inline SVG sprite for controls (places, phone, shop, me, close, back, share, settings, camera view), 20 KB or less.
- Emoji only for mood, chat, quest art and rewards, next to a text label. The one exception is the need sign on the avatar: emoji only, clear without words (🍲 😴 🎉 🤝 🧼 📚), with the words in its `aria-label`.
- Every icon-only button has an `aria-label`.

## Every component has every state

Default, pressed, disabled (with the reason in words), loading (a skeleton, not a spinner alone), empty (inviting, with the next action), error (plain English with Retry), and offline or weak network.

**Build once, reuse:** Button (primary, secondary, danger), Pill/Chip (live, countdown, price), BottomSheet, PlaceCard, PeopleHereRow, Avatar with NameTag (ring while speaking on voice), NeedChip, MoneyPill, EventCountdown, QuestCard, ShopItemCard, ConfirmSheet, Toast, EmptyState, Skeleton.

**Accessibility:** text contrast at least 4.5:1, visible focus, text scaling to 130% without overlap, and colour never the only signal (live, low and closed always have an icon and words).

## Layout on a phone browser

- Design at 360×640 portrait first. Landscape only for racing. Never rely on an orientation lock (Safari ignores it).
- On desktop, show the same mobile column centred. Never a stretched desktop layout.
- `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`, height `100dvh` with a `100vh` fallback.
- Pad every edge with `max(12px, env(safe-area-inset-*))`, left and right too.
- Tap targets at least 48×48 CSS px with 8px gaps. Primary buttons at least 52px tall, full width minus 32px. No hover-only actions.
- `touch-action: none` on the canvas, `manipulation` on UI, `overscroll-behavior: none` on the page so pull-to-refresh can't end a session.
- All text, buttons and sheets are HTML/CSS over the canvas, not drawn in WebGL. The overlay root has `pointer-events: none`; each control sets `pointer-events: auto`.
- World labels (name tags, place pins) are projected DOM, at most 20 on screen; cull the rest. Name tags scale with distance.

## The HUD (always visible, minimal)

- **Top bar:** time, who is on, money (see Top bar). Nothing else: no mood word, no sunglasses, no label tag.
- **Under top left:** at most **one** pill for the current objective or the next event, e.g. "Club opens 8 PM · 12 going". Tap opens its sheet. Never stack event cards over the view.
- **Bottom bar, always:** avatar, tab pill, phone (see Bottom bar).
- **Context actions (bottom right, above the nav):** up to 3 for where the player is (Enter, Join voice, Start race), plus the camera view button.
- In a venue, **Join voice** is one big tap, with a who's-talking indicator, and mute, block and report one tap away.
- At most **8 controls** on the HUD at once and at most **one badge**, only for unread messages or an event starting. Never a dot as bait.
- Status pills are 32px tall, `--surface` at about 85% opacity, no blur.
- While a sheet covers 60% or more of the screen, drop the 3D render to 10 fps or pause it.

## Top bar (built: `components/hud/status-bar.tsx`, `top-bar.tsx` for guests, `top-bar.module.css`)

Same colours and hard edge as the bottom bar, but **phone and desktop are two different designs**:

- **Phone:** three small separate pills, 36px tall, over the map. Time (a low-poly sun or moon leans out of it), the middle piece, money with a yellow plus.
- **The middle piece** always shows a real number: online from 20 people up, visits below that. Its arrow opens the panel, and a small yellow dot means today's missions have not been looked at yet.
- **The panel** (`top-panel.tsx`) unrolls **down from under the bar**. The bar stays in view and the arrow closes it. Never open it over its own button. In it: the date, online and visits, today's missions with Go, the streak, and the controls as square tiles (yellow when on).
- **No settings button on the map.** New controls go in the panel as a tile.
- **Next mission** (`missions-pill.tsx`) stays on the map under the bar: a ring in one piece per mission (green when done), the title, reward and place, and a yellow Go. Tap the ring to fold it away.
- **Desktop:** one long joined bar, 48px tall, at most 620px: the same pieces plus the date, both counts and an arrow that drops the same control tiles.
- Anything hung under it on a phone starts at 114px, below the mission.

## Bottom bar (built: `components/hud/play-nav.tsx` and `me-card.tsx`)

One centred row, at most 440px wide, **the same on phone and desktop**. Three separate containers, 12px apart, all 44px tall with a solid 3px `--nav-edge` underneath:

1. **Avatar (left).** The ring is broken into one piece per need, each in its own colour and filled as far as that need is: hunger `#F97316`, energy `#EAB308`, fun `#EC4899`, social `#2F7DF0`, hygiene `#14B8A6`, study `#8B5CF6`. A piece below 25% turns red. When the lowest need is under 55%, its emoji sits on the avatar's lower right edge, ringed amber (red under 25%). One emoji only. Never a pill, label or percentage beside or above the avatar. Tap opens Needs when the emoji shows, otherwise Profile.
2. **Tab pill (middle).** Home · Buy · Map. Tabs are 36px tall. Only the current tab shows its name, on a yellow tile; the others are icons.
3. **Phone (right).** Its own round container, never a tab. A low-poly handset leans out of it. It carries the bar's only count badge (unread messages).

- Small to look at, 48px tall to tap (an invisible `::after` adds the rest).
- Sheets and cards above the bar use `--nav-space`, never a fixed number, so the bar's height is changed in one place.

## Immersion first

- **Do it in the world before you open a page.** If the player uses a thing (a computer, a board, a till), show the task on that thing in the 3D room. A full page is an extra the player chooses with a **Full view** button, never the default. Built example: the ICT computers (`components/ict/cbt-exam.tsx`, `lib/game/ict-desk.ts`).
- The camera looks at the screen dead straight, never slanted, so real text and buttons can lie exactly on the glass. Big buttons go on the desk below, under the thumbs.
- **The player has arms, not a body.** Seated at something, they see their own hands on it, in their own skin colour, each arm one piece with its sleeve in their top's colour (`components/ict/desk-hands.tsx`, modelled in `scripts/blender/desk-hands.py`). Never stick plain tubes on. When they turn away the arms slide back and sink out of view. Never draw the torso: the camera ends up inside it. Never let an arm's end show.
- **Stillness.** Hands move only when the player does something; no idle fidgeting, no breathing bob. People sitting an exam hold completely still and click when they pick an answer. Nobody nods.
- **They can turn their head.** Drag right to look right, the same way round as first person, one tap to face forward again (`lib/game/desk-view.ts`). No joystick while seated. Real players sit next to each other first.
- **Nothing floats over the thing they're reading.** Buttons that belong to an object are fixed to it in the world and hide when they turn away; the ones that stay (mic, "My screen") drop to the bottom.
- **Neighbours are real.** What another player has on screen is what you see on their screen (`lib/game/exam-share.ts`). Send ids, never text.
- **Voice:** two small buttons at the side, mic and hearing, both off until tapped. Hearing off means nobody, so they can focus. Whoever speaks gets a small pill: face, name, moving bars (`components/ict/desk-voice.tsx`). Voices fade with distance (`lib/game/voice-range.ts`).
- While the player is at it, the HUD steps aside. One button to leave, one for full view.
- Screens in the world look switched on: self-lit, sharp, a soft glow, and not all the same picture.
- The raised camera fills a phone's width with the room (`phoneFit` in the room's layout). Name tags keep one readable size there.

## Needs (3 at most)

- Only **Energy, Hunger and Vibe**, and only because they send players to places and people (eat at a restaurant, rest at the hostel, lift Vibe by hanging out or talking on voice).
- The HUD shows needs only on the avatar: the broken ring, plus one emoji for the need that wants attention. The full bars live in the Me panel.
- The game still runs six needs; the ring draws one piece for each need it has. Getting to three is a game change, not a UI one.
- No bladder or hygiene chores, no draining while the player is away, no punishment spiral.

## Bottom sheets

- Two heights only: **half** (about 50%) for a place, a quick choice or a confirm; **tall** (about 90%) for Me, Quests, Places list and Shop.
- 36×4px grab handle, a title row (icon, name, one line of context) and a close button.
- Close by dragging down, tapping the scrim or tapping close. Open and close with `transform: translateY`, 200ms.
- Tabs inside a tall sheet are horizontal chips, 36px tall, scrollable sideways.
- At most **two buttons** at the bottom: one primary and one secondary (2px `--ink` outline) or a text link.

## Screens

### Onboarding (guest first)

Follow the onboarding plan: Play now → one question → look → starter quest → reward → Day 1 streak → save progress → reminder ask.

1. **First screen:** the live scene (the club at night when it's evening in Nigeria) behind a bottom card with one short line and one **Play now**. A small "I have an account · Log in" text link. No form, no captcha.
2. **One question:** "What brings you to Ekpoma Life?" Three stacked 64px buttons in category colours with a one-line hint: Hang out · Study · Race. Optionally pick department or hostel here in one tap.
3. **Look:** 2 or 3 ready looks as large tiles, the avatar turning in the scene. Primary "This one".
4. **Starter quest (under 2 minutes):** one objective pill, one marker in the world, one instruction at a time, under 12 words. The HUD shows only the objective pill and the action button until it's done. The Hang out path ends at the club with people and voice, so the first session ends with the player owning something, knowing somewhere and having met someone.
5. **Reward:** a celebration under 1 second (CSS transforms, at most 30 particles, off in Saver mode), then a card showing exactly what they got.
6. **Day 1 streak:** a flame chip and "Come back tomorrow for Day 2", explained here for the first time.
7. **Save progress:** "Save your reward and your Day 1 streak". At most 3 steps in one mobile column with visible progress. Use a plain date input for birthday, not a spin wheel alone. If email or username can't be changed later, say so before they type it, or better, allow a change with verification. Captcha, if needed, only here, never first. "Later" is always there. Load sign-in code only when this screen opens.
8. **Reminder ask:** our own card first, matched to their answer ("Want a heads-up when the club fills up tonight?"), saying how often (once a day at most) and where to turn it off. Only "Yes" triggers the browser's permission prompt. On iPhone, show Add to Home Screen steps instead, because web push only works from there.

After the first session, a **First day** list in Quests holds up to 6 starter goals that pay in-game cash or clothing (for example: walk somewhere, open the phone, eat, attend a class, join voice, RSVP for the club tonight).

**Never in the first two minutes:** a sign-up wall, captcha, the browser's notification prompt, a top-up or shop ask, news or event pop-ups, or tutorial text longer than one line.

### Return visits

- At most one card on entry, only after the scene is playable: streak day, what happened since last time (friends online, race results, money in), one "Next" suggestion and one **Let's go**.
- Everything else (security tips, events, updates) waits in the Phone with a single badge.

### Places

- The Places sheet has search and category chips with counts (Departments · Hostels · Shops · Fun).
- **PlaceCard:** name, open or closed with hours, people there, a live voice dot, a preview of things to do, and **Go**.
- **Place detail:**
  1. Icon, name, "Campus · 2 min walk".
  2. One line in our own local voice about why you'd go.
  3. People here: avatar, department, voice state. If nobody is there, show when it usually gets busy or the nearest busy place, never "0".
  4. Things to do: each row shows action, price, duration and which need it changes.
  5. Closed? Say when it opens and how long that is ("Opens 8 PM · in 3h 10m. Come back tonight 🌙"). The primary button is disabled and names the reason ("Opens 8 PM"). It never silently does nothing.
  6. Sponsor card if any, labelled "Sponsored", at most one.
- **Travel sheet:** campus-true options (walk, bike, keke) as radio rows, each with time and price, free walking selected by default, total shown before Go.
- Map markers may show player-count bubbles for busy places only.
- Unreleased places (like the exam hall before launch) use the same sheet with "Coming soon" and no dead button.

### Venue interiors and homes

- Tap an object for a small action sheet (bed: rest, shelf: buy, desk: attend class, wardrobe: change outfit). Occupied seats and queues are visible.
- Home privacy: lock, knock, invite, remove guest and voice permissions, all reachable from the home's sheet.

### Me panel

Tall sheet with tabs: Profile · Needs · Goals · Skills · People · Settings (a career tab only if it's campus-relevant). Shows the 3 need bars, short feelings in Ekpoma's own voice with + or − effects, traits and goal progress.

### Phone (capped at 6 apps)

- **People, Messages, Classes, Wallet, Anonymous, Quests.** Home, Buy, Map and the avatar live in the bottom bar, not inside the phone.
- One page, no search until apps pass the cap. A new app replaces an old one rather than adding a page.
- Keep social in one place. In Anonymous, show named people first and offer a bridge to a profile without forcing exposure.
- Block and report in every chat and voice surface. Presence is coarse and opt-in, never precise live location by default. Teleporting to a friend needs their Allow.
- A realistic phone frame is optional and never costs tap size or load time. Build the phone's DOM only when it opens.

### Messages (built: `components/hud/phone/apps/messages-app.tsx`, `hold-menu.tsx`)

- **A small strip, then the sheet.** The strip sits on a tinted page (`--chat-page`): back, the person (32px face, name, online), then call, ₦ and the three dots, all 32px circles. Below it one sheet fills the screen edge to edge and down to the bottom, rounded (24px) **at the top only**. No gaps at the sides.
- **No faces beside messages.** They take the width the words need. Hostel chats show the sender's name above the bubble instead.
- Theirs is `--chat-theirs`, yours is yellow (`--chat-mine`). The message box is a 40px pill with the + inside it, a yellow edge while typing, and a 40px yellow button beside it.
- **Typing** is three dots where their message will land. Only there, never in the header too.
- **One search does both jobs:** "Your chats" first, then "People" you haven't messaged, each with a small "+ Message". The yellow plus opens that same search. No separate "new message" page.
- **Hold (or tap) a message** and it lifts off the page with reactions above and actions below, the rest dimmed: Reply, Copy, Report, Delete. Confirms and reasons open in the same place, never as a second pop-up. Holding never selects text.
- **Delete for me / for everyone:** everyone only for your own words, voice notes, stickers and photos, within 2 days. It leaves "message deleted" on both sides. Money, invites and game cards delete for you only.
- **Hold a person in the list:** Mark as read, Pin, View profile, Block, Report, Delete chat (your side only). Use the same `HoldMenu` for any other list that needs actions on a row.
- Reactions sit on the bubble's bottom corner, one pill per emoji with a count; yours is yellow.
- **It must feel alive, never still.** Every tap answers: buttons sink as you press, pages slide in from the side you're going to (and back out the other way), rows follow one after another, menus and sheets grow from the button you tapped, a sent message leaves the box and lands, the mic and send icons swap. 150 to 380ms, once each, `transform` and `opacity` only, nothing looping except a live sign. The pieces are in `chat-motion.tsx`; reuse them in other phone apps.

### Challenges and score cards (built: `app/c/[code]`, `components/ict/`, `lib/game/ict-card.ts`)

- **The picture explains it at a glance:** inside the hall, people at computers, a question on the screen. Three take turns (`public/ict/card-*.jpg`): rows of students, one student from behind, and first person with your own hands. Never the hall from above, never a character standing in front of it.
- Nothing covers the picture. The score is the biggest thing on the card, then the course, the time, the department's place, the yellow dare and an address short enough to type.
- A friend sees who dared them, the score to beat and **one** button. No sign-up before the exam; ask them to save only after they see both scores.
- Say the reward before the tap ("You both get ₦100,000") and what unlocks it (confirming the email).

### Quests (daily loop under 3 minutes)

- At most **3 daily quests**, one per category where possible (for example one class or past question, one social prompt, one place or event), plus **one free swap**.
- QuestCard: category tag (cut-corner chip in category colour), title, one line of what to do plus "about N min", a "How?" link, reward chips (₦ in gold, XP in sky) and a square 48px **Go**.
- A social quest shows avatars of players online now, with a tap to invite.
- Header shows the reset time and a 0/3 ring.
- A missed day pauses the streak. One free streak freeze a week. Never sell streak repairs, never use "you'll lose everything" copy.

### Shop and clothing

- Category chips with item counts, search and filters. Any list over about 20 items must have search, filters and chips with counts. Never an unfiltered scroll wall.
- Try-on on your own avatar. Tapping another player's outfit shows similar items. Bundles, wishlist, gifting, a respectable free wardrobe.
- ShopItemCard: name, size or footprint for room items, rating, colour or finish, effect, exact price, and one flavour line in our own words.
- Every spend opens a **ConfirmSheet**: item, price, balance before and after, one primary "Buy for ₦X" and Cancel.

### Wallet and top-up

- Default pack ₦500, with exactly what it buys shown.
- Keep the selected item through the payment provider (Paystack), resume an interrupted purchase, return to the item afterwards, then show a receipt and a support link.
- No cash-out, no pay-to-win, no paid academic advantage, no paid visibility boosts.

### Classes and past questions

- Search by course or code. Answers show immediately, with no score shaming. Not found leads to a pre-filled "Request this" message.

### Jobs (only if added)

- Cards with role, pay, shift, place, skill needed and a flavour line. Filters by pay, time and skill from day one.

### Help

- A light, high-contrast reading screen with a labelled HUD diagram, searchable, fast and usable on a weak connection.

### Sponsors and local ads

- Always labelled "Sponsored", relevant to campus and time of day, with a redeemable deal and WhatsApp or directions, frequency capped.
- Never inside voice, Anonymous or past-question solving. Success is RSVPs and redemptions, not impressions.

## Camera and UI

- Isometric view by default (reads density best and costs least). Third- and first-person sit behind the camera view button and a performance check.
- Hide the ceiling in isometric only. Hide your own name tag in first person. Offer look sensitivity and invert-Y in Settings.
- Fix avatar rendering before shipping new camera views.

## Loading, slow network and failure

- An inline HTML loader (15 KB or less, no framework) paints in under 1 second: the player's name and look if known, a progress bar and the real stage plus megabytes, because data costs money ("Loading the club · 6 of 11 MB").
- At 8 seconds add "Slow network? Go in with Saver mode". At 20 seconds show "Saver mode" and "Try again".
- If WebGL fails or the context is lost twice, fall back to 2D: places list, chat, quests and wallet still work. After backgrounding, show "Tap to resume".
- Losing connection shows a small "Reconnecting…" pill and queues actions. It never blanks the screen.

## Performance gates (no ship if broken)

- First playable: 5 MB compressed or less. JavaScript before the first playable frame: 150 KB gzipped or less. UI assets (icons, font, images): 50 KB or less.
- Stable 30 fps on a Tecno-class Android phone. Canvas pixel ratio capped at 1.5, dropping to 1 if fps stays under 30 for 3 seconds.
- 15 MB of data or less per 30-minute session, not counting voice. Voice uses low-bitrate Opus at 16 to 24 kbps.
- Cache versioned models and textures with a service worker so a return visit costs almost no data. Load the club first.
- No `backdrop-filter` over the live canvas, no box-shadow blur over 8px, no animated shadows, `will-change` on at most 3 elements.
- **Saver mode** (a toggle in Settings and on the loader): pixel ratio 1, no shadows or particles, optional assets deferred. Show honestly that it's on.
- Audio starts only after a tap.

## Copy

- Short, friendly and local, in our own words. Light Pidgin is welcome where it sounds natural, never mocking and never in errors or money messages.
- One truth everywhere: campus name, place names, hours and prices are identical on every screen.
- Say what happens, not what the system did: "Club opens 8 PM", not "Location unavailable".
- Numbers always carry their unit: ₦12,000, 50 XP, 3 min.
- Buttons are verb first, 1 to 3 words ("Play now", "Go", "Buy for ₦500"). One primary per screen.
- No guilt or fake urgency. Real schedules (club hours, quest reset) are fine.

## Claude Code workflow

1. **Audit first.** Start from a screenshot at 360px on a real phone. List the UX problems, ranked for a Nigerian student on a low-end Android on mobile data. Player priorities: meeting people, then stocked places you can enter, then clothing, then departments and classes, then home privacy.
2. **One prompt, one component or screen.** Order: tokens → components → screens → polish. Keep existing handlers and IDs. Tokens only, 360px, 48px targets, no new libraries, all states (loading, empty, error, offline), and a stated acceptance test. Show before and after, then code.
3. **Feature-flag new UI** and keep the old one until the new one passes a live test on a phone. Never a big-bang redesign.
4. **Test the live site on a phone** after each component: thumb reach, sunlight readability, 30 fps, no overlap at 360px, weak-network load, guest flow, voice join, spend confirm. Keep screenshots as evidence.
5. **Measure** with a few logged events: first quest done, guest to account, people-here taps, voice joins, club RSVP to attendance, try-on to buy, top-up completion, Day 2 and Day 7 return, fps and data on low-end phones.
6. Victory approves the design direction from screenshots and decides feature order. Report what changed, what was tested live and what's left.

## Do and don't

| Do | Don't |
|---|---|
| Open on the live club scene with one **Play now** | Open on a sign-up form, a captcha or a splash with no progress |
| One recap card on a return visit, the rest in the Phone | Stack pop-ups or event cards over the view on entry |
| Quiet place: "Busy from 8 PM" or the nearest busy place | "0 people here" |
| Closed place: disabled button that says "Opens 8 PM" | A button that does nothing, or hiding the place |
| 3 needs, lowest one on the avatar | Six draining needs with bladder and hygiene chores |
| 6 apps on one phone page | Pages of apps with social split across them |
| 3 daily quests with fixed ₦/XP shown up front | Spin wheels, chests, betting, lucky draws, paid streak repair |
| ConfirmSheet with balance before and after | One-tap spending |
| Search, filters and chips with counts on long lists | 70 options in an unfiltered scroll |
| Our own reminder card, browser prompt only after Yes | The browser's notification prompt on first load |
| Solid 60% scrim, hard 3px button edge | Frosted blur over the 3D world, soft drop shadows |
| SVG icons for controls, emoji with labels for mood | Icon-only meanings |
| Fewer, richer, stocked places | A big empty map, a city job ladder, cars and investing systems |

## Checklist before shipping a screen

- [ ] Works at 360×640 portrait with safe areas, on Android Chrome and iPhone Safari.
- [ ] Every tap target is 48px or more and in the bottom 40%, except read-only status.
- [ ] One primary button. At most two buttons on a sheet. Every modal can be dismissed.
- [ ] All states built: loading, empty (with a next action), error, offline.
- [ ] Contrast at least 4.5:1, text scales to 130%, colour isn't the only signal.
- [ ] Tokens only. No blur over the canvas, transform/opacity animation, reduced motion handled.
- [ ] Meets the performance gates and has a Saver mode path.
- [ ] Copy is short, local, consistent with other screens, has units and no fake urgency.
- [ ] Nothing shows emptiness. Spending always confirms.
- [ ] Behind a feature flag, tested live on a phone, with an event logged to see if players use it.
