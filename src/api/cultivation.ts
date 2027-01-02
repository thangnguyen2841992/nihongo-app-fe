import { gatewayUrl } from '@/api/authApi'

/**
 * Cultivation realms ("cảnh giới"), one per JLPT level: studying the level fills it, a test opens each of its stages, a
 * tribulation ("thiên kiếp") opens the next realm, and the dungeon ("phó bản Luyện Khí") opens Trúc Cơ to newcomers with a
 * higher course. The server asks, times and grades every test; a failed one can be taken again at once.
 */

const base = '/api/nihongo-user/game'

export interface RealmView {
  index: number
  name: string
  /** "Luyện Khí tầng 13 · viên mãn" */
  fullName: string
  /** "Luyện Khí 13", "Trúc Cơ sơ" */
  shortName: string
  /** Enough of the level studied for the next realm, which a tribulation has yet to open. */
  perfected: boolean
  /** Layer or stage, from 1. */
  stage: number
  /** How much of the level is studied, 0–100. */
  percent: number
  /** Percent points gained inside the stage, out of `nextLevelXp`. */
  levelXp: number
  nextLevelXp: number
}
/** VOID_PALACE: the weekend's climb of "Loạn Tinh Hải"; it opens no realm. SECLUSION: "bế quan", after its last N3 island. TELEPORT: the array at the end of "Thiên Nam" (N4). ISLAND: the beast of an island or stop. */
export type TrialType = 'DUNGEON' | 'TRIBULATION' | 'STAGE_MIDDLE' | 'STAGE_LATE' | 'VOID_PALACE' | 'SECLUSION' | 'TELEPORT' | 'ISLAND'
export interface TrialView { id: string; type: TrialType; position: number; total: number; wrong: number; target: string | null }
/** One kind of study that fills the realm. */
export interface StudyPart { code: string; title: string; unit: string; weight: number; done: number; total: number }
/** `pass`: how many of the `questions` must be right; `minutes`: the longest it takes. */
export interface TestRules { questions: number; pass: number; minutes: number }
/** The test into the next stage of the realm, about `lessons`; `ready` from `percent` studied. */
export interface StageTest extends TestRules { type: TrialType; target: string; lessons: string; percent: number; ready: boolean }
/** "Phó bản Luyện Khí": questions of `level`, whatever is studied, open `target`. */
export interface Dungeon extends TestRules { target: string; level: string }
export interface CultivationState {
  realm: RealmView
  realms: string[]
  nextRealm: string | null
  /** JLPT level of the realm: "N5" … "N1". */
  level: string
  study: 'READY' | 'NO_COURSE' | 'FEW_LESSONS' | 'UNKNOWN'
  parts: StudyPart[]
  tribulationReady: boolean
  stage: StageTest | null
  /** Null above the first realm and without a course of a higher level. */
  dungeon: Dungeon | null
  active: TrialView | null
}
export interface TrialQuestion {
  /** HEARD: a sentence to hear, then to type or say again; its prompt and options are empty. */
  kind: 'CHOICE' | 'HEARD'
  index: number; total: number; prompt: string; question: string; promptLang: string; optionLang: string
  options: string[]; limitMs: number; remainingMs: number
}
export interface TrialMistake { prompt: string; question: string; choice: string; expected: string; note: string; timedOut?: boolean }
export interface TrialResult {
  type: TrialType; passed: boolean; correct: number; total: number; realm: RealmView
  levels: { level: string; correct: number; total: number; oral: number; oralTotal: number }[]; mistakes: TrialMistake[]
}
/** `correct` is null except in a tribulation, the dungeon, the palace and a battle; `timedOut`: wrong because it came too late; `result`: with the last answer. */
export interface TrialAnswer { index: number; correct: boolean | null; timedOut?: boolean; wrong: number; result: TrialResult | null }

export const getCultivation = async () => (await gatewayUrl.get<CultivationState>(`${base}/cultivation`)).data
/** `beast`: the number of the one to fight, in an ISLAND battle. */
export const startTrial = async (type: TrialType, beast?: number) =>
  (await gatewayUrl.post<TrialView>(`${base}/trials`, beast ? { type, beast } : { type })).data
export const nextTrialQuestion = async (id: string) => (await gatewayUrl.post<TrialQuestion>(`${base}/trials/${id}/next`)).data
/** WAV audio of the heard question on screen, or its text as JSON while the voice engine is unavailable. */
export const trialSpeechPath = (id: string, index: number) => `${base}/trials/${id}/speech?index=${index}`
export const speechSamplePath = `${base}/speech-sample`

/** Route parameter of the test page for each kind of test. */
export const TRIAL_ROUTES = { TRIBULATION: 'tribulation', DUNGEON: 'dungeon', STAGE_MIDDLE: 'middle', STAGE_LATE: 'late', VOID_PALACE: 'palace', SECLUSION: 'seclusion', TELEPORT: 'teleport', ISLAND: 'island' } as const
/** `spoken`: the browser wrote `choice` down from the learner's voice. */
export const answerTrial = async (id: string, index: number, choice: string, spoken = false) =>
  (await gatewayUrl.post<TrialAnswer>(`${base}/trials/${id}/answers`, spoken ? { index, choice, spoken } : { index, choice })).data

/** Short name of the realm; "Lv 5" while the server does not send realms yet. */
export function realmLabel(status: { level: number; realm?: RealmView | null }) {
  return status.realm?.shortName ?? `Lv ${status.level}`
}

/** What the learner needs next, under the progress bar. */
export function realmHint(status: { levelXp: number; nextLevelXp: number; realm?: RealmView | null; tribulationReady?: boolean; stageReady?: boolean }) {
  if (!status.realm) return `${status.levelXp}/${status.nextLevelXp} XP để lên cấp`
  if (status.realm.perfected) return status.tribulationReady ? 'Viên mãn · sẵn sàng độ kiếp' : 'Viên mãn'
  if (status.realm.levelXp >= status.realm.nextLevelXp) return `${status.realm.percent}% tu vi · ${status.stageReady ? 'làm bài kiểm tra để lên tiếp' : 'chờ kiểm tra để lên tiếp'}`
  return `${status.realm.percent}% tu vi · còn ${status.realm.nextLevelXp - status.realm.levelXp}% để lên tiếp`
}
