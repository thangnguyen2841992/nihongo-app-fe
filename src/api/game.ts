import { ref } from 'vue'
import { gatewayUrl } from '@/api/authApi'
import type { RealmView } from '@/api/cultivation'

/**
 * Game layer of the learner app (nihongo-user `gamification`): XP and level, daily quests, streak freezes, badges,
 * the weekly boss, leagues, the journey map, duels and shadowing. The server decides every reward; these helpers
 * only call it and format what it returns.
 */

const base = '/api/nihongo-user/game'

export interface QuestView { code: string; title: string; icon: string; progress: number; target: number; done: boolean; xp: number }
export interface BadgeView { code: string; title: string; description: string; icon: string; earned: boolean; earnedAt: string | null }
export interface GameToday {
  day: string
  totalXp: number
  level: number
  levelXp: number
  nextLevelXp: number
  xpToday: number
  streak: number
  longestStreak: number
  activeToday: boolean
  freezes: number
  maxFreezes: number
  freezesUsed: number
  freezeEarned: boolean
  quests: QuestView[]
  allQuestsDone: boolean
  newBadges: BadgeView[]
  coins: number
  /** Worn avatar frame code (FRAME_…) and title text, or null. */
  frame: string | null
  title: string | null
  event: SeasonEvent | null
  /** Missing while the server is older than realms. */
  realm?: RealmView | null
  tribulationReady?: boolean
  /** The test into the next stage can be taken now. */
  stageReady?: boolean
}
/** A seasonal event running today (active) or the next one. */
export interface SeasonEvent {
  code: string; title: string; icon: string; description: string; start: string; end: string
  active: boolean; multiplier: number; xp: number; goal: number; badgeEarned: boolean
}
export interface GameProfile {
  totalXp: number; level: number; levelXp: number; nextLevelXp: number
  streak: number; longestStreak: number; freezes: number; badges: BadgeView[]
}

export const getToday = async () => (await gatewayUrl.post<GameToday>(`${base}/today`)).data
export const getGameProfile = async () => (await gatewayUrl.get<GameProfile>(`${base}/profile`)).data
export const markBadgesSeen = async () => { await gatewayUrl.post(`${base}/badges/seen`) }

/** Shared "today" status, so the navbar chip and the game hub show the same numbers. */
export const gameToday = ref<GameToday | null>(null)
let inFlight: Promise<GameToday> | null = null
let loadedAt = 0

/** Reloads today's status (at most every {@code maxAgeMs}); rewards that became due are granted by the server. */
export async function refreshToday(maxAgeMs = 0) {
  if (inFlight) return inFlight
  if (gameToday.value && Date.now() - loadedAt < maxAgeMs) return gameToday.value
  inFlight = getToday()
    .then((today) => {
      gameToday.value = today
      loadedAt = Date.now()
      return today
    })
    .finally(() => { inFlight = null })
  return inFlight
}

/** Share of the way to the next level, 0–100. */
export function levelPercent(status: Pick<GameToday, 'levelXp' | 'nextLevelXp'>) {
  if (status.nextLevelXp <= 0) return 100
  return Math.max(0, Math.min(100, Math.round((status.levelXp / status.nextLevelXp) * 100)))
}

/** "12 ngày" / "Chưa có chuỗi". */
export function streakLabel(streak: number) {
  return streak > 0 ? `${streak} ngày` : 'Chưa có chuỗi'
}

// ------------------------------------------------------------------ weekly boss

/** The sea beasts of "Loạn Tinh Hải"; the other bosses come from servers older than the sea. */
export type BeastKind = 'turtle' | 'dragon' | 'octopus' | 'eel'
export interface BossBattle { maxHp: number; damage: number; hp: number; status: 'ACTIVE' | 'DEFEATED'; defeatedAt: string | null }
export interface BossState {
  weekStart: string; weekEnd: string; bossName: string; bossKind: 'oni' | 'kappa' | 'tengu' | 'yuki' | BeastKind
  wrongAnswers: number; minWrongAnswers: number; canStart: boolean; battle: BossBattle | null
  defeatedTotal: number; defeatXp: number
}
export const getBoss = async () => (await gatewayUrl.get<BossState>(`${base}/boss`)).data
export const summonBoss = async () => (await gatewayUrl.post<BossState>(`${base}/boss`)).data

// ------------------------------------------------------------------ league

export type LeagueZone = 'PROMOTE' | 'STAY' | 'DEMOTE'
export interface LeagueEntry { rank: number; displayName: string; xp: number; me: boolean; zone: LeagueZone; title: string | null; frame: string | null }
export interface LeagueBoard {
  weekStart: string; weekEnd: string; daysLeft: number; tier: number; tierName: string; tierIcon: string
  tiers: string[]; previousOutcome: 'NEW' | 'PROMOTED' | 'STAYED' | 'DEMOTED'; entries: LeagueEntry[]
  me: LeagueEntry | null; promote: number; demote: number
}
export const getLeague = async () => (await gatewayUrl.get<LeagueBoard>(`${base}/league`)).data

export function outcomeMessage(board: Pick<LeagueBoard, 'previousOutcome' | 'tierName'>) {
  switch (board.previousOutcome) {
    case 'PROMOTED': return `Chúc mừng! Tuần trước bạn đã được thăng lên hạng ${board.tierName}.`
    case 'DEMOTED': return `Tuần trước bạn bị xuống hạng ${board.tierName}. Cố lên để lấy lại nhé!`
    case 'STAYED': return `Bạn giữ hạng ${board.tierName} sau tuần trước.`
    default: return `Chào mừng đến giải đấu! Bạn bắt đầu ở hạng ${board.tierName}.`
  }
}

// ------------------------------------------------------------------ journey

export interface JourneyStop { index: number; lessonId: number; name: string; bookId: number | null; cityId: string; done: boolean; current: boolean }
export interface ScenarioLink { id: string; title: string; icon: string; quest: boolean }
export interface JourneyCity {
  id: string; name: string; japanese: string; icon: string; fact: string; x: number; y: number
  reached: boolean; firstStop: number; stops: number; done: number; scenarios: ScenarioLink[]
}
export interface Journey {
  courseId: number; courseName: string; totalStops: number; doneStops: number; percent: number
  currentStop: number | null; cities: JourneyCity[]; stops: JourneyStop[]; xpEarned: number; newBadges: BadgeView[]
}
export const getJourney = async (courseId: number | string) =>
  (await gatewayUrl.get<Journey>(`${base}/journey/${courseId}`)).data

/**
 * Board positions for the journey map: the cities wind like a sugoroku board, {@code perRow} per row, left to right
 * then right to left. Returns positions in a 100-wide view box and the box height.
 */
export function boardLayout(count: number, perRow = 4) {
  const rows = Math.max(1, Math.ceil(count / perRow))
  const positions = Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / perRow)
    const column = i % perRow
    const slot = row % 2 === 0 ? column : perRow - 1 - column
    return { x: Math.round((14 + slot * (72 / Math.max(1, perRow - 1))) * 100) / 100, y: 14 + row * 24 }
  })
  return { positions, height: 14 * 2 + (rows - 1) * 24 }
}

/** Smooth SVG path through points in order (Catmull-Rom turned into cubic Bézier curves), numbers rounded to 0.01. */
export function routePath(points: { x: number; y: number }[]) {
  if (!points.length) return ''
  const r = (n: number) => Math.round(n * 100) / 100
  let path = `M ${r(points[0]!.x)} ${r(points[0]!.y)}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]!, p1 = points[i]!, p2 = points[i + 1]!, p3 = points[Math.min(points.length - 1, i + 2)]!
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }
    path += ` C ${r(c1.x)} ${r(c1.y)} ${r(c2.x)} ${r(c2.y)} ${r(p2.x)} ${r(p2.y)}`
  }
  return path
}

// ------------------------------------------------------------------ duels

export interface DuelPlayer { displayName: string; position: number; score: number; correct: number; done: boolean }
export interface DuelView {
  id: string; code: string | null; courseId: number; mode: 'VOCABULARY' | 'KANJI' | 'GRAMMAR'
  status: 'WAITING' | 'PLAYING' | 'FINISHED' | 'EXPIRED'; total: number; limitMs: number
  startsAt: number | null; serverNow: number; me: DuelPlayer; opponent: DuelPlayer | null
  result: 'WIN' | 'LOSE' | 'DRAW' | null; creator: boolean
}
export interface DuelQuestion {
  index: number; total: number; prompt: string; question: string; promptLang: 'ja' | 'vi'; optionLang: 'ja' | 'vi'
  options: string[]; limitMs: number; remainingMs: number
}
export interface DuelAnswer { index: number; correct: boolean; timedOut: boolean; expected: string; note: string; points: number; duel: DuelView }

const duelBase = (courseId: number | string) => `/api/nihongo-user/courses/${courseId}/duels`
export const listDuels = async (courseId: number | string) => (await gatewayUrl.get<DuelView[]>(duelBase(courseId))).data
export const createDuel = async (courseId: number | string, mode: DuelView['mode'], friendId?: number) =>
  (await gatewayUrl.post<DuelView>(duelBase(courseId), { mode, friendId: friendId ?? null })).data
export const joinDuel = async (courseId: number | string, code: string) =>
  (await gatewayUrl.post<DuelView>(`${duelBase(courseId)}/join`, { code })).data
export const getDuel = async (courseId: number | string, id: string) =>
  (await gatewayUrl.get<DuelView>(`${duelBase(courseId)}/${id}`)).data
export const nextDuelQuestion = async (courseId: number | string, id: string) =>
  (await gatewayUrl.post<DuelQuestion>(`${duelBase(courseId)}/${id}/next`)).data
export const answerDuel = async (courseId: number | string, id: string, index: number, choice: string) =>
  (await gatewayUrl.post<DuelAnswer>(`${duelBase(courseId)}/${id}/answers`, { index, choice })).data

/** A join code as typed by a learner: upper case, without spaces or dashes. */
export function normalizeCode(code: string) {
  return code.toUpperCase().replace(/[\s-]/g, '').slice(0, 8)
}

/** Milliseconds until the duel starts, by the server's clock (0 when started). */
export function countdownMs(duel: Pick<DuelView, 'startsAt' | 'serverNow'>, receivedAt: number, now: number) {
  if (duel.startsAt == null) return 0
  return Math.max(0, duel.startsAt - (duel.serverNow + (now - receivedAt)))
}

// ------------------------------------------------------------------ shadowing

export interface ShadowLine { ref: string; unit: number; japanese: string; vietnamese: string; hint: string }
export interface ShadowLines { level: string; units: number[]; lines: ShadowLine[] }
export interface ShadowGrade {
  ref: string; score: number; passed: boolean; expectedKana: string; heardKana: string; xp: number
  linesToday: number; dailyLimit: number
}
const shadowBase = (courseId: number | string) => `/api/nihongo-user/courses/${courseId}/shadowing`
export const getShadowLines = async (courseId: number | string) =>
  (await gatewayUrl.get<ShadowLines>(`${shadowBase(courseId)}/lines`)).data
export const shadowSpeechPath = (courseId: number | string, ref: string) =>
  `${shadowBase(courseId)}/lines/${encodeURIComponent(ref)}/speech`
export const gradeShadow = async (courseId: number | string, ref: string, transcript: string) =>
  (await gatewayUrl.post<ShadowGrade>(`${shadowBase(courseId)}/attempts`, { ref, transcript })).data

/**
 * Karaoke timing: how many characters of the sentence are lit after {@code elapsedMs} of audio lasting
 * {@code durationMs}. Punctuation and spaces take no time, so the highlight follows the spoken characters.
 */
export function litCharacters(text: string, elapsedMs: number, durationMs: number) {
  const chars = [...text]
  const spoken = chars.filter((c) => !/[\s、。，．！？!?「」『』（）()・…〜~]/.test(c)).length
  if (durationMs <= 0 || spoken === 0) return elapsedMs > 0 ? chars.length : 0
  const target = Math.min(spoken, Math.floor((Math.max(0, elapsedMs) / durationMs) * spoken + 0.0001))
  let seen = 0
  for (let i = 0; i < chars.length; i++) {
    if (!/[\s、。，．！？!?「」『』（）()・…〜~]/.test(chars[i]!)) seen++
    if (seen > target) return i
  }
  return chars.length
}

/** Verdict of a shadowing score, for the learner. */
export function shadowVerdict(score: number) {
  if (score >= 90) return 'Tuyệt vời! Phát âm rất giống.'
  if (score >= 75) return 'Tốt lắm! Chỉ lệch vài âm.'
  if (score >= 60) return 'Đạt! Nghe lại và nói trơn hơn nhé.'
  if (score >= 30) return 'Gần được rồi — nghe lại từng cụm rồi thử lần nữa.'
  return 'Chưa nhận ra câu này. Nói chậm, rõ và gần micro hơn nhé.'
}

/** The expected kana split into runs the learner said (ok) or missed, by longest common subsequence. */
export function kanaDiff(expected: string, heard: string): { text: string; ok: boolean }[] {
  const a = [...expected], b = [...heard]
  const table: number[][] = Array.from({ length: a.length + 1 }, () => Array.from({ length: b.length + 1 }, () => 0))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      table[i]![j] = a[i] === b[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!)
  const runs: { text: string; ok: boolean }[] = []
  const push = (char: string, ok: boolean) => {
    const last = runs[runs.length - 1]
    if (last && last.ok === ok) last.text += char
    else runs.push({ text: char, ok })
  }
  let i = 0, j = 0
  while (i < a.length) {
    if (j < b.length && a[i] === b[j]) { push(a[i]!, true); i++; j++ }
    else if (j < b.length && table[i]![j + 1]! >= table[i + 1]![j]!) j++
    else { push(a[i]!, false); i++ }
  }
  return runs
}

// ------------------------------------------------------------------ dictation

export interface DictationResult {
  ref: string; score: number; passed: boolean; japanese: string; expectedKana: string; typedKana: string; xp: number
  linesToday: number; dailyLimit: number
}
export const gradeDictation = async (courseId: number | string, ref: string, text: string) =>
  (await gatewayUrl.post<DictationResult>(`${shadowBase(courseId)}/dictations`, { ref, text })).data

// ------------------------------------------------------------------ seasonal events

/** "25/03 – 10/04" from ISO dates. */
export function dateRange(start: string, end: string) {
  const short = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
  return `${short(start)} – ${short(end)}`
}

/** Whole days from {@code today} until an ISO date (0 when it is today or past). */
export function daysUntil(today: string, iso: string) {
  return Math.max(0, Math.round((Date.parse(iso) - Date.parse(today)) / 86_400_000))
}

// ------------------------------------------------------------------ shop

export interface ShopItem { code: string; type: 'FRAME' | 'TITLE'; title: string; description: string; price: number; owned: boolean; equipped: boolean }
export interface Shop { coins: number; frame: string | null; title: string | null; items: ShopItem[] }
export const getShop = async () => (await gatewayUrl.get<Shop>(`${base}/shop`)).data
export const buyItem = async (code: string) => (await gatewayUrl.post<Shop>(`${base}/shop/${code}/buy`)).data
export const equipItem = async (code: string) => (await gatewayUrl.post<Shop>(`${base}/shop/${code}/equip`)).data
export const unequip = async (type: 'FRAME' | 'TITLE') => (await gatewayUrl.post<Shop>(`${base}/shop/unequip/${type}`)).data

/** CSS class of an avatar frame code ("FRAME_SAKURA" → "frame-sakura"), or '' for none. */
export function frameClass(frame: string | null | undefined) {
  return frame && /^FRAME_[A-Z]+$/.test(frame) ? `frame-${frame.slice(6).toLowerCase()}` : ''
}

/** The realm whose frame an avatar shows, or null: a frame bought in the shop is worn instead. */
export function frameRealm(learner: { frame: string | null; realm?: RealmView | null } | null | undefined) {
  return learner && !frameClass(learner.frame) ? learner.realm ?? null : null
}

// ------------------------------------------------------------------ friends

export interface FriendView { id: number; name: string; title: string | null; frame: string | null; level: number; weekXp: number; lastActive: string | null; activeToday: boolean; realm?: RealmView | null }
export interface FriendRequest { id: number; name: string; title: string | null; createdAt: string }
export interface DuelInvite { duelId: string; courseId: number; code: string; mode: string; from: string }
export interface Friends { myCode: string; friends: FriendView[]; incoming: FriendRequest[]; outgoing: FriendRequest[]; invites: DuelInvite[] }
export const getFriends = async () => (await gatewayUrl.get<Friends>(`${base}/friends`)).data
export const addFriend = async (code: string) => (await gatewayUrl.post<Friends>(`${base}/friends`, { code })).data
export const acceptFriend = async (id: number) => (await gatewayUrl.post<Friends>(`${base}/friends/${id}/accept`)).data
export const removeFriend = async (id: number) => (await gatewayUrl.delete<Friends>(`${base}/friends/${id}`)).data

/** "Hôm nay" / "Hôm qua" / "3 ngày trước" / "Chưa học". */
export function lastActiveLabel(today: string, day: string | null) {
  if (!day) return 'Chưa học'
  const days = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000)
  if (days <= 0) return 'Hôm nay'
  if (days === 1) return 'Hôm qua'
  return `${days} ngày trước`
}

// ------------------------------------------------------------------ kanji handwriting

export interface KanjiReward { xp: number; today: number; dailyLimit: number }
export const rewardKanji = async (character: string, mistakes: number) =>
  (await gatewayUrl.post<KanjiReward>(`${base}/practice/kanji`, { character, mistakes })).data
