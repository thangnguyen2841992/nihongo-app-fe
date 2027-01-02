import { expect, it } from 'vitest'
import { lessonOfRoute, lessonSteps, stepRoute } from '../lessonStudy'

const state = { completed: false, automatic: true, unit: 26, vocabularyRequired: true, vocabularyDone: true, grammarRequired: true,
  conversationRequired: true, writingRequired: true }

it('lists what the lesson asks for with what is done', () => {
  const steps = lessonSteps(state, { exercises: 10, answered: 4, done: false })
  expect(steps.map(step => [step.id, step.done])).toEqual([['vocabulary', true], ['grammar', false], ['conversation', false], ['writing', false], ['exercises', false]])
  expect(lessonSteps({ completed: false, unit: 1, grammarRequired: true }, { exercises: 0, answered: 0, done: true }).map(step => step.id)).toEqual(['grammar'])
})

it('finds the lesson from the lesson, its exercises and the practices, and nowhere else', () => {
  const place = { courseId: 42, lessonId: 7, bookId: 3 }
  expect(lessonOfRoute({ params: { bookId: '3' }, query: { courseId: '42', lessonId: '7' } })).toEqual(place)
  expect(lessonOfRoute({ params: { lessonId: '7' }, query: { courseId: '42', bookId: '3' } })).toEqual(place)
  const quiz = stepRoute('grammar', place, 26) as { path: string; query: Record<string, string> }
  expect(quiz).toEqual({ path: '/course/42/grammar-quiz', query: { unit: '26', lesson: '7', book: '3' } })
  expect(lessonOfRoute({ params: { courseId: '42' }, query: quiz.query })).toEqual(place)
  expect(lessonOfRoute({ params: { courseId: '42' }, query: {} })).toBeNull()
  expect(lessonOfRoute({ params: { lessonId: '7' }, query: {} })).toBeNull()
})
