import { useAuthState } from './authState'

const { userEmail } = useAuthState()

/** An attempt in progress on a lesson's exercises. */
export interface ExerciseDraft {
  answers: Record<number, string>
  deadline: number | null
  timed: boolean
  /** The part that was open. */
  part?: number | null
}

// Kept on this device until the attempt is submitted or restarted, apart for each account: a lesson can have more than
// 60 questions, too many for one sitting, and the computer may be shared.
const key = (lessonId: number) => `exercise-draft:${userEmail.value}:${lessonId}`

export function saveExerciseDraft(lessonId: number, draft: ExerciseDraft) {
  try { localStorage.setItem(key(lessonId), JSON.stringify(draft)) } catch { /* private mode: kept only while the page is open */ }
}
export function clearExerciseDraft(lessonId: number) {
  try { localStorage.removeItem(key(lessonId)) } catch { /* nothing was kept */ }
}
export function readExerciseDraft(lessonId: number): ExerciseDraft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(key(lessonId)) || 'null') as ExerciseDraft | null
    return draft && draft.answers && typeof draft.answers === 'object' ? draft : null
  } catch { return null }
}
