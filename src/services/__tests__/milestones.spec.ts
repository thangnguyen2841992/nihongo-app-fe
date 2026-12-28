import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import type { StudyPlan } from '@/api/study'

const mocks = vi.hoisted(() => ({ get: vi.fn(), route: { name: 'home' } }))
vi.mock('@/api/authApi', () => ({ gatewayUrl: { get: mocks.get } }))
vi.mock('@/services/authState', () => ({ useAuthState: () => ({ userEmail: ref('a@example.test') }) }))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route }))

import MilestoneCelebration from '@/components/game/MilestoneCelebration.vue'
import { todayPlan } from '../studyPlan'
import { checkExercises, checkUnit, closeMilestone, milestones, noteDailyGoal, noteLesson, notePlan, setMilestoneOwner } from '../milestones'

const lesson = { lessonId: 5, courseId: 2, unit: 26, name: 'Bài 26' }
const plan = (finished: number, total = 2, over: Partial<StudyPlan> = {}): StudyPlan => ({
  date: '2026-12-28', deadline: '21:00', deadlineAt: 0, remindAt: 0, remindMinutes: 60, status: finished === total ? 'DONE' : 'ACTIVE', finished, total, lessons: [], ...over,
})
const shown = () => milestones.value.map(({ kind, text }) => `${kind}: ${text}`)
/** What the server says about every lesson. */
function server(completed: boolean, done: boolean) {
  mocks.get.mockImplementation((url: string) => Promise.resolve({ status: 200, data: url.endsWith('/completion') ? { completed, unit: 26 } : url.endsWith('/exercise-progress') ? { exercises: 10, answered: done ? 10 : 3, done } : '' }))
}
let wrapper: ReturnType<typeof mount> | undefined
beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); mocks.route.name = 'home'; todayPlan.value = null; setMilestoneOwner(''); setMilestoneOwner('a@example.test') })
afterEach(() => { wrapper?.unmount(); wrapper = undefined })

describe('milestones', () => {
  it('celebrates a lesson once, and only when it was seen unfinished', () => {
    noteLesson(lesson, true) // finished long ago
    expect(shown()).toEqual([])
    noteLesson(lesson, false)
    noteLesson({ lessonId: 5, courseId: 2 }, true) // the name is remembered
    noteLesson(lesson, true)
    expect(shown()).toEqual(['lesson: Bài 26'])
  })

  it('keeps learners of the same browser apart', () => {
    noteLesson(lesson, false)
    setMilestoneOwner('b@example.test')
    noteLesson(lesson, true)
    expect(shown()).toEqual([])
  })

  it('looks at the lesson again after its last quiz or exercises', async () => {
    noteLesson(lesson, false)
    server(true, false)
    await checkUnit(2, 26)
    expect(shown()).toEqual([])
    await checkUnit(2, 27)
    expect(mocks.get).toHaveBeenCalledTimes(2) // another lesson's quiz reads nothing
    server(true, true)
    await checkExercises({ lessonId: 5, courseId: 2 })
    expect(shown()).toEqual(['lesson: Bài 26'])
  })

  it('stays quiet when the lesson cannot be read', async () => {
    noteLesson(lesson, false)
    mocks.get.mockRejectedValue(new Error('offline'))
    await checkUnit(2, 26)
    expect(shown()).toEqual([])
  })

  it('celebrates the goal of the day after its last lesson', () => {
    notePlan(plan(2))
    expect(shown()).toEqual([])
    notePlan(plan(1, 2, { lessons: [{ lessonId: 5, courseId: 2, bookId: null, name: 'Bài 26', marked: true, exercises: 3, exercisesDone: false, finished: false }] }))
    notePlan(plan(2, 2, { lessons: [{ lessonId: 5, courseId: 2, bookId: null, name: 'Bài 26', marked: true, exercises: 3, exercisesDone: true, finished: true }] }))
    notePlan(plan(2))
    expect(shown()).toEqual(['lesson: Bài 26', 'goal: Bạn đã học xong 2/2 bài của hôm nay.'])
  })

  it('does not celebrate a goal made smaller', () => {
    notePlan(plan(1))
    notePlan(plan(1, 1))
    noteDailyGoal('2026-12-28', false, 4)
    noteDailyGoal('2026-12-28', true, 4)
    expect(shown()).toEqual([])
    noteDailyGoal('2026-12-28', false, 4)
    noteDailyGoal('2026-12-28', true, 5)
    expect(milestones.value).toHaveLength(1)
  })

  it('shows them one after the other, never over a cultivation test', async () => {
    const title = () => document.querySelector('.breakthrough h2')?.textContent
    wrapper = mount(MilestoneCelebration)
    noteLesson(lesson, false)
    noteLesson(lesson, true)
    todayPlan.value = plan(1)
    await flushPromises()
    todayPlan.value = plan(2)
    await flushPromises()
    expect(title()).toBe('Hoàn thành bài học')
    expect(document.querySelector('.breakthrough .continue')!.textContent).toBe('Tiếp tục')
    document.querySelector<HTMLButtonElement>('.breakthrough .continue')!.click()
    await flushPromises()
    expect(title()).toBe('Hoàn thành mục tiêu')
    expect(document.querySelector('.breakthrough')!.classList).toContain('gold')
    document.querySelector<HTMLButtonElement>('.breakthrough .continue')!.click()
    await flushPromises()
    expect(title()).toBeUndefined()
    wrapper.unmount()

    mocks.route.name = 'trial'
    wrapper = mount(MilestoneCelebration)
    noteLesson(lesson, false)
    noteLesson(lesson, true)
    await flushPromises()
    expect(title()).toBeUndefined()
    closeMilestone()
  })
})
