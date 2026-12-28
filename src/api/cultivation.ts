import { gatewayUrl } from '@/api/authApi'

/**
 * Cultivation realms ("cảnh giới"), one per JLPT level: studying the level fills it, a test opens each of its stages, a
 * tribulation ("thiên kiếp") opens the next realm, and the entrance test ("thi vượt cấp") opens a higher one. The server asks, times and grades every test.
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
export type TrialType = 'PLACEMENT' | 'TRIBULATION' | 'STAGE_MIDDLE' | 'STAGE_LATE'
export interface TrialView { id: string; type: TrialType; position: number; total: number; wrong: number; target: string | null }
/** One kind of study that fills the realm. */
export interface StudyPart { code: string; title: string; unit: string; weight: number; done: number; total: number }
/** Of the questions, `oral` (in each level) are listening, dictation and shadowing, of which `oralPass` must be right; `minutes`: the longest it takes. */
interface OralRules { oral: number; oralPass: number; minutes: number }
/** The test into the next stage of the realm, about `lessons`; `ready` from `percent` studied, once a day. */
export interface StageTest extends OralRules { type: TrialType; target: string; lessons: string; percent: number; questions: number; pass: number; ready: boolean; triedToday: boolean }
/** The test into `target` (`realm` is its index), open again on `nextDay` (null: open now): questions of `levels`, `pass` right in all and `levelPass` of `perLevel` in each. */
export interface Entrance extends OralRules { realm: number; nextDay: string | null; target: string; levels: string[]; questions: number; pass: number; perLevel: number; levelPass: number }
export interface CultivationState {
  realm: RealmView
  realms: string[]
  nextRealm: string | null
  /** JLPT level of the realm: "N5" … "N1". */
  level: string
  study: 'READY' | 'NO_COURSE' | 'FEW_LESSONS' | 'UNKNOWN'
  parts: StudyPart[]
  tribulationReady: boolean
  triedToday: boolean
  stage: StageTest | null
  /** Entrance tests the learner may choose from, lowest first. */
  entrances: Entrance[]
  active: TrialView | null
}
export interface TrialQuestion {
  /** LISTENING, DICTATION and SHADOWING are heard: their prompt is empty. */
  kind: 'CHOICE' | 'LISTENING' | 'DICTATION' | 'SHADOWING'
  index: number; total: number; prompt: string; question: string; promptLang: string; optionLang: string
  options: string[]; limitMs: number; remainingMs: number
}
export interface TrialMistake { prompt: string; question: string; choice: string; expected: string; note: string; timedOut?: boolean }
export interface TrialResult {
  type: TrialType; passed: boolean; correct: number; total: number; placed: string | null; realm: RealmView
  levels: { level: string; correct: number; total: number; oral: number; oralTotal: number }[]; mistakes: TrialMistake[]
}
/** `correct` is null except in a tribulation; `timedOut`: wrong because it came too late; `result`: with the last answer. */
export interface TrialAnswer { index: number; correct: boolean | null; timedOut?: boolean; wrong: number; result: TrialResult | null }

export const getCultivation = async () => (await gatewayUrl.get<CultivationState>(`${base}/cultivation`)).data
export const startTrial = async (type: TrialType, target?: number) => (await gatewayUrl.post<TrialView>(`${base}/trials`, { type, target })).data
export const nextTrialQuestion = async (id: string) => (await gatewayUrl.post<TrialQuestion>(`${base}/trials/${id}/next`)).data
/** WAV audio of the oral question on screen, or its text as JSON while the voice engine is unavailable. */
export const trialSpeechPath = (id: string, index: number) => `${base}/trials/${id}/speech?index=${index}`
export const speechSamplePath = `${base}/speech-sample`

/** Route parameter of the test page for each kind of test. */
export const TRIAL_ROUTES = { TRIBULATION: 'tribulation', PLACEMENT: 'placement', STAGE_MIDDLE: 'middle', STAGE_LATE: 'late' } as const
export const answerTrial = async (id: string, index: number, choice: string) =>
  (await gatewayUrl.post<TrialAnswer>(`${base}/trials/${id}/answers`, { index, choice })).data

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
