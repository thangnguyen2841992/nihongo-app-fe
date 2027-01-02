import { gatewayUrl } from '@/api/authApi'
import type { RealmView, TestRules, TrialView } from '@/api/cultivation'
import type { BeastKind, BossState } from '@/api/game'
import type { RegionId } from '@/services/seaCourse'

/**
 * "Loạn Tinh Hải": the lessons of a course as islands, the weekly boss as the beast of the sea, the cores of those
 * beaten, and "Hư Thiên Điện", a palace open at weekends. All of it is read from what the learner has done.
 */
export interface SeaLesson { lessonId: number; bookId: number | null; name: string; done: boolean }
/** The beasts of Thiên Nam live on land. */
export type GuardKind = BeastKind | 'wolf' | 'ape' | 'serpent' | 'eagle'
/**
 * The beast that guards an island of N3 or a stop of N4, beaten in a battle (`fought`) and in a conversation (`talked`), both about the
 * island's own lessons. `awake`: those are finished, and it can be faced now. `talk`: title of the conversation.
 */
export interface IslandBeast {
  number: number; name: string; kind: GuardKind; awake: boolean; fought: boolean; talked: boolean; beaten: boolean
  questions: number; pass: number; minutes: number; talk: string; talkLines: number; talkPatterns: number
}
export interface Island {
  name: string
  /** CURRENT: the first with a lesson or its beast left; VISITED: begun, further on; FOG: not reached. */
  state: 'CLEARED' | 'CURRENT' | 'VISITED' | 'FOG'
  lessons: number
  done: number
  first: string
  last: string
  /** The first lesson not finished; null when all are. */
  nextLessonId: number | null
  nextBookId: number | null
  /** Title of the textbook chapter the island stands for, if it is one. */
  chapter?: string | null
  /** The lessons, in a course studied from the map. */
  stops?: SeaLesson[]
  /** In such a course: its lessons not finished yet wait for every island before it, beast included. */
  locked?: boolean
  beast?: IslandBeast | null
}
/** `islands` is null while the lessons cannot be read; `gated`: the lessons stay closed until the learner may sail. */
export interface SeaChart { courseId: number; courseName: string; lessons: number; done: number; islands: Island[] | null; gated?: boolean }
export interface BeastCore { week: string; beast: string; kind: BeastKind; grade: 1 | 2 | 3 }
export interface Treasure { code: string; name: string; description: string; count: number }
/** `opens`: the first day of this weekend, or of the next; `floors`: the JLPT level of each. */
export interface Palace {
  open: boolean; opens: string; conquered: boolean; conquests: number; floors: string[]; perFloor: number
  shield: number; minutes: number; active: TrialView | null
}
/**
 * The test after the last beast: "bế quan" in N3, the teleport array in N4. `ready`: every lesson is finished and every beast beaten; `target`: the realm it opens, null for a
 * learner already there; `bonus`: percent it adds to the study of that realm.
 */
export interface Seclusion extends TestRules { ready: boolean; passed: boolean; target: string | null; bonus: number; active: TrialView | null }
/**
 * The region the course is studied in. `closed`: what opens its lessons, null when they are open; `teleportCourse`: the
 * learner's N4 course, when its teleport array is what opens them.
 */
export interface SeaRegion { id: RegionId; name: string; level: string; closed: 'DUNGEON' | 'TELEPORT' | null; teleportCourse: number | null; closing: 'SECLUSION' | 'TELEPORT' }
export interface StarSea {
  realm: RealmView
  /** The realm that may sail; `open`: the learner has it. */
  entry: string
  open: boolean
  chart: SeaChart | null
  beast: BossState
  cores: BeastCore[]
  palace: Palace
  treasures: Treasure[]
  /** Only in N4 and N3, once their lessons are open. */
  seclusion?: Seclusion | null
  /** Null in the other courses; missing from older servers. */
  region?: SeaRegion | null
}

export const getStarSea = async (courseId?: number) =>
  (await gatewayUrl.get<StarSea>('/api/nihongo-user/game/star-sea', { params: { courseId } })).data

export const CORE_GRADES = { 1: 'Hạ phẩm', 2: 'Trung phẩm', 3: 'Thượng phẩm' } as const

/** Places on the map in percent, winding to and fro from the top: `perRow` a row. */
export function seaRoute(count: number, perRow: number) {
  const rows = Math.max(1, Math.ceil(count / perRow))
  return {
    rows,
    places: Array.from({ length: count }, (_, i) => {
      const row = Math.floor(i / perRow), step = i % perRow
      const column = row % 2 ? perRow - 1 - step : step
      return { x: ((column + 0.5) / perRow) * 100, y: ((row + 0.46 + (step % 2 ? 0.08 : -0.08)) / rows) * 100 }
    }),
  }
}
/** A smooth line through the places, for an SVG of 100 × 100. */
export function seaPath(places: { x: number; y: number }[]) {
  return places.map((p, i) => {
    const before = places[i - 1]
    if (!before) return `M${p.x} ${p.y}`
    // Along a row the line leaves sideways; from row to row it swings out at the edge.
    const turn = Math.abs(p.x - before.x) < 1
    const out = p.x > 50 ? 8 : -8
    const middle = (before.x + p.x) / 2
    return turn ? `C${p.x + out} ${before.y} ${p.x + out} ${p.y} ${p.x} ${p.y}` : `C${middle} ${before.y} ${middle} ${p.y} ${p.x} ${p.y}`
  }).join('')
}
