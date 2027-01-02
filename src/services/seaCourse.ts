import { getMyCourses, type MyCourse } from '@/api/study'

/**
 * N4 and N3 are studied from a map instead of a list of books: N4 crosses "Thiên Nam", whose stops are lessons of Minna no
 * Nihongo, and N3 sails "Loạn Tinh Hải", whose islands are the chapters of TRY! N3 (Region and CourseGate in nihongo-user).
 */
export type RegionId = 'THIEN_NAM' | 'LOAN_TINH_HAI'
export interface RegionWords {
  name: string; level: string; book: string
  /** What one place of it is called. */
  stop: string
  /** What is done after its last beast, and the name of that test. */
  close: string; closing: string
}
export const REGIONS: Record<RegionId, RegionWords> = {
  THIEN_NAM: { name: 'Thiên Nam', level: 'N4', book: 'Minna N4', stop: 'chặng', close: 'khởi động truyền tống trận', closing: 'Khởi động truyền tống trận' },
  LOAN_TINH_HAI: { name: 'Loạn Tinh Hải', level: 'N3', book: 'TRY! N3', stop: 'đảo', close: 'bế quan', closing: 'Bế quan' },
}
/** The beasts of Thiên Nam are numbered from 101, those of the islands from 1. */
export const regionOfBeast = (beast: number): RegionId => (beast > 100 ? 'THIEN_NAM' : 'LOAN_TINH_HAI')

/** The region a course is studied in, by its name; undefined for a course studied from its books. */
export function courseRegion(courseName: string): RegionId | undefined {
  const name = courseName.normalize('NFKC')
  return /\bN\s*3\b/i.test(name) ? 'LOAN_TINH_HAI' : /\bN\s*4\b/i.test(name) ? 'THIEN_NAM' : undefined
}
export const isSeaCourse = (courseName: string) => !!courseRegion(courseName)

export const seaCourseRoute = (courseId: number) => ({ name: 'course-star-sea', params: { courseId: String(courseId) } })

/** Where a course opens: on its map, or else at the book and lesson read last, or the list of books. */
export function courseEntry(course: Pick<MyCourse, 'courseId' | 'courseName' | 'lastBookId' | 'lastLessonId'>) {
  if (isSeaCourse(course.courseName)) return seaCourseRoute(course.courseId)
  return course.lastBookId
    ? { name: 'CourseBookDetail', params: { bookId: course.lastBookId }, query: { courseId: String(course.courseId), ...(course.lastLessonId ? { lessonId: String(course.lastLessonId) } : {}) } }
    : { name: 'CourseBooks', params: { courseId: course.courseId } }
}

/** Whether the learner's course is studied from the map; false when that cannot be known now. */
export async function findSeaCourse(courseId: number): Promise<boolean> {
  try {
    const course = (await getMyCourses()).find((c) => c.courseId === courseId)
    return !!course && isSeaCourse(course.courseName)
  } catch {
    return false
  }
}
