import { gatewayUrl } from '@/api/authApi'

/**
 * Cultivation realms ("cảnh giới"): what the learner's level is called, the placement test ("trắc linh căn") and the
 * tribulations ("thiên kiếp") that open the next realm. The server asks, times and grades every trial.
 */

const base = '/api/nihongo-user/game'

export interface RealmView {
  index: number
  name: string
  /** "Luyện Khí tầng 13 · viên mãn" */
  fullName: string
  /** "Luyện Khí 13", "Trúc Cơ sơ" */
  shortName: string
  /** Enough cultivation for the next realm, which a tribulation has yet to open. */
  perfected: boolean
  level: number
  cultivation: number
  /** Progress to the next name (layer or stage); `nextLevelXp` is 0 in the last realm. */
  levelXp: number
  nextLevelXp: number
}
export type TrialType = 'PLACEMENT' | 'TRIBULATION'
export interface TrialView { id: string; type: TrialType; position: number; total: number; wrong: number; target: string | null }
export interface CultivationState {
  realm: RealmView
  realms: string[]
  nextRealm: string | null
  tribulationReady: boolean
  triedToday: boolean
  placementAvailable: boolean
  placementTaken: boolean
  placementNextDay: string | null
  active: TrialView | null
}
export interface TrialQuestion {
  index: number; total: number; prompt: string; question: string; promptLang: string; optionLang: string
  options: string[]; limitMs: number; remainingMs: number
}
export interface TrialMistake { prompt: string; question: string; choice: string; expected: string; note: string; timedOut?: boolean }
export interface TrialResult {
  type: TrialType; passed: boolean; correct: number; total: number; placed: string | null; realm: RealmView; mistakes: TrialMistake[]
}
/** `correct` is null during a placement test; `timedOut`: wrong because it came too late; `result`: with the last answer. */
export interface TrialAnswer { index: number; correct: boolean | null; timedOut?: boolean; wrong: number; secondRound: boolean; result: TrialResult | null }

export const getCultivation = async () => (await gatewayUrl.get<CultivationState>(`${base}/cultivation`)).data
export const startTrial = async (type: TrialType) => (await gatewayUrl.post<TrialView>(`${base}/trials`, { type })).data
export const nextTrialQuestion = async (id: string) => (await gatewayUrl.post<TrialQuestion>(`${base}/trials/${id}/next`)).data
export const answerTrial = async (id: string, index: number, choice: string) =>
  (await gatewayUrl.post<TrialAnswer>(`${base}/trials/${id}/answers`, { index, choice })).data

/** Short name of the realm; "Lv 5" while the server does not send realms yet. */
export function realmLabel(status: { level: number; realm?: RealmView | null }) {
  return status.realm?.shortName ?? `Lv ${status.level}`
}

/** What the learner needs next, under the progress bar. */
export function realmHint(status: { levelXp: number; nextLevelXp: number; realm?: RealmView | null; tribulationReady?: boolean }) {
  if (!status.realm) return `${status.levelXp}/${status.nextLevelXp} XP để lên cấp`
  if (status.realm.perfected) return status.tribulationReady ? 'Viên mãn · sẵn sàng độ kiếp' : 'Viên mãn · mai độ kiếp tiếp'
  if (!status.realm.nextLevelXp) return 'Cảnh giới cao nhất'
  return `${status.levelXp}/${status.nextLevelXp} tu vi để lên tiếp`
}
