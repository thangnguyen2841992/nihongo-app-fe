import { describe, expect, it } from 'vitest'
import type { StudyPlan } from '@/api/study'
import { firstUnfinished, lessonLink, missing, reminderVisible, tickerText, timeLeft } from '../studyPlan'

const deadlineAt = Date.parse('2026-12-03T14:00:00Z') // 21:00 in Vietnam
const plan = (over: Partial<StudyPlan> = {}): StudyPlan => ({
  date: '2026-12-03', deadline: '21:00', deadlineAt, remindAt: deadlineAt - 60 * 60000, remindMinutes: 60,
  status: 'ACTIVE', finished: 1, total: 3,
  lessons: [
    { lessonId: 27, courseId: 42, bookId: 9, name: 'Bài 27', marked: true, exercises: 10, exercisesDone: true, finished: true },
    { lessonId: 28, courseId: 42, bookId: 9, name: 'Bài 28', marked: true, exercises: 10, exercisesDone: false, finished: false },
    { lessonId: 29, courseId: 42, bookId: null, name: 'Bài 29', marked: false, exercises: 0, exercisesDone: true, finished: false },
  ],
  ...over,
})

describe('studyPlan', () => {
  it('shows the ticker only from the reminder time until the deadline while lessons are left', () => {
    expect(reminderVisible(plan(), deadlineAt - 61 * 60000)).toBe(false)
    expect(reminderVisible(plan(), deadlineAt - 30 * 60000)).toBe(true)
    expect(reminderVisible(plan(), deadlineAt)).toBe(false)
    expect(reminderVisible(plan({ status: 'DONE', finished: 3 }), deadlineAt - 1000)).toBe(false)
    expect(reminderVisible(plan(), deadlineAt - 1000, deadlineAt)).toBe(false) // snoozed
    expect(reminderVisible(null, deadlineAt - 1000)).toBe(false)
  })

  it('says how long is left and what each unfinished lesson still needs', () => {
    expect(timeLeft(plan(), deadlineAt - 42 * 60000)).toBe('42 phút')
    expect(timeLeft(plan(), deadlineAt - 65 * 60000)).toBe('1 giờ 5 phút')
    expect(timeLeft(plan(), deadlineAt - 120 * 60000)).toBe('2 giờ')
    expect(tickerText(plan(), deadlineAt - 42 * 60000))
      .toBe('⏰ Còn 42 phút đến 21:00 để hoàn thành mục tiêu hôm nay — còn lại: Bài 28 (chưa làm hết bài tập), Bài 29 (chưa làm đủ kiểm tra từ vựng/ngữ pháp)')
    expect(missing({ ...plan().lessons[1]!, marked: false, exercisesDone: false })).toBe('chưa học')
  })

  it('links to the first unfinished lesson in its book', () => {
    expect(firstUnfinished(plan())?.lessonId).toBe(28)
    expect(lessonLink(plan().lessons[1]!)).toEqual({ name: 'CourseBookDetail', params: { bookId: 9 }, query: { courseId: '42', lessonId: '28' } })
    expect(lessonLink(plan().lessons[2]!)).toEqual({ name: 'CourseBooks', params: { courseId: 42 } })
  })
})
