import { getMyCourses } from '@/api/study'

/**
 * N3 is studied from the map of "Loạn Tinh Hải" instead of a list of books: its islands are the chapters of TRY! N3.
 * The server keeps its lessons closed below Trúc Cơ (CourseGate in nihongo-user).
 */
export const isSeaCourse = (courseName: string) => /\bN\s*3\b/i.test(courseName.normalize('NFKC'))

export const seaCourseRoute = (courseId: number) => ({ name: 'course-star-sea', params: { courseId: String(courseId) } })

/** Whether the learner's course is studied from the map; false when that cannot be known now. */
export async function findSeaCourse(courseId: number): Promise<boolean> {
  try {
    const course = (await getMyCourses()).find((c) => c.courseId === courseId)
    return !!course && isSeaCourse(course.courseName)
  } catch {
    return false
  }
}
