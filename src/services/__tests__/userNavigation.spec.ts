import { expect, it } from 'vitest'
import { navigationItemActive, userNavigationGroups } from '../userNavigation'

const myCourses = userNavigationGroups.flatMap((group) => group.items).find((item) => item.to === '/user/my-courses')!

/** Otherwise the whole branch is closed after reloading a page opened from a course's own menu. */
it.each(['/course/3', '/course/3/books', '/course/3/star-sea', '/course/3/ai-conversation', '/course/3/kanji-writing/', '/course/3/conversation-listening', '/course/book/6'])(
  'keeps "Khóa học của tôi" open on %s', (path) => expect(navigationItemActive(myCourses, path)).toBe(true))
it.each(['/courses', '/course/lesson/5/exercises', '/user/star-sea'])('is not where %s belongs', (path) => expect(navigationItemActive(myCourses, path)).toBe(false))
