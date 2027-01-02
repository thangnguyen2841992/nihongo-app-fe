<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { gatewayUrl } from '@/api/authApi'
import { findSeaCourse, seaCourseRoute } from '@/services/seaCourse'
import './studyPages.css'

interface BookImage { imageId: number; imgUrl: string }
interface Book { bookId: number; bookName: string; description: string | null; imageUrls: BookImage[]; typeName: string; levelName: string }

const route = useRoute()
const router = useRouter()
const books = ref<Book[]>([])
const loading = ref(true)
const error = ref('')
const courseId = computed(() => Number(route.params.courseId))
// Courses whose textbook has a vocabulary deck: Mimi Kara Oboeru (N3), Minna no Nihongo II (N4).
const deckLevel = computed(() => ['N3', 'N4'].find(level => books.value.some(book => book.levelName.toUpperCase() === level)))

async function loadBooks() {
  loading.value = true
  error.value = ''
  const id = courseId.value
  const [sea, list] = await Promise.allSettled([findSeaCourse(id), gatewayUrl.get(`/api/nihongo-user/getBooksByLevel/${id}`)])
  // Links "back to the course" all lead here.
  if (sea.status === 'fulfilled' && sea.value) return void router.replace(seaCourseRoute(id))
  if (list.status === 'fulfilled') books.value = list.value.data
  else error.value = 'Không tải được danh sách giáo trình. Vui lòng thử lại.'
  loading.value = false
}

function openBook(bookId: number) {
  void router.push({ name: 'CourseBookDetail', params: { bookId }, query: { courseId: String(courseId.value) } })
}

onMounted(loadBooks)
</script>

<template>
  <div class="study-page">
    <header class="study-hero books-hero character-art art-han-lap">
      <div><p class="study-eyebrow">Khóa học</p><h1>Giáo trình của bạn</h1><p>Chọn giáo trình để xem danh sách bài học và tiếp tục tiến độ gần nhất.</p></div>
      <span v-if="books.length" class="book-total"><strong>{{ books.length }}</strong> giáo trình</span>
    </header>

    <nav class="course-tools" aria-label="Công cụ khóa học">
      <RouterLink v-if="deckLevel" :to="`/course/${courseId}/vocabulary-flashcards`"><i class="bi bi-card-text" aria-hidden="true"></i><span><strong>Flashcard từ vựng {{ deckLevel }}</strong><small>{{ deckLevel === 'N4' ? 'Minna no Nihongo bài 26–50' : 'Ôn từ theo giáo trình' }}</small></span></RouterLink>
      <RouterLink v-if="deckLevel" :to="`/course/${courseId}/vocabulary-quiz`"><i class="bi bi-ui-checks" aria-hidden="true"></i><span><strong>Kiểm tra từ vựng {{ deckLevel }}</strong><small>Trắc nghiệm theo từng bài, có lưu điểm</small></span></RouterLink>
      <RouterLink v-if="deckLevel" :to="`/course/${courseId}/grammar-quiz`"><i class="bi bi-spellcheck" aria-hidden="true"></i><span><strong>Kiểm tra ngữ pháp {{ deckLevel }}</strong><small>Cách dùng và chia dạng, {{ deckLevel === 'N4' ? 'Minna bài 26–50' : 'TRY! N3, 21 bài' }}</small></span></RouterLink>
      <RouterLink :to="`/course/${courseId}/conversation-listening`"><i class="bi bi-headphones" aria-hidden="true"></i><span><strong>Luyện nghe hội thoại</strong><small>Dành cho gói VIP còn hạn</small></span></RouterLink>
    </nav>

    <p v-if="error" class="study-error" role="alert"><i class="bi bi-exclamation-circle" aria-hidden="true"></i>{{ error }} <button type="button" @click="loadBooks">Thử lại</button></p>
    <div v-if="loading" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span><span>Đang tải giáo trình...</span></div>
    <section v-else-if="!books.length && !error" class="study-empty books-empty"><span><i class="bi bi-journal-x" aria-hidden="true"></i></span><h2>Chưa có giáo trình</h2><p>Nội dung của khóa học này đang được chuẩn bị.</p><RouterLink class="study-button secondary" to="/user/my-courses">Về khóa học của tôi</RouterLink></section>

    <section v-else class="book-list" aria-label="Danh sách giáo trình">
      <article v-for="book in books" :key="book.bookId" class="book-row">
        <div class="book-cover-wrap">
          <img v-if="book.imageUrls[0]?.imgUrl" :src="book.imageUrls[0].imgUrl" class="book-cover" :alt="`Bìa ${book.bookName}`" loading="lazy" decoding="async">
          <span v-else class="book-cover-placeholder"><i class="bi bi-book" aria-hidden="true"></i></span>
        </div>
        <div class="book-info">
          <div class="book-badges"><span class="study-badge">{{ book.levelName }}</span><span class="study-badge muted">{{ book.typeName }}</span></div>
          <h2>{{ book.bookName }}</h2>
          <p>{{ book.description || 'Mở giáo trình để xem nội dung và danh sách bài học.' }}</p>
        </div>
        <button class="study-button" @click="openBook(book.bookId)"><i class="bi bi-play-circle" aria-hidden="true"></i>Học ngay</button>
      </article>
    </section>
  </div>
</template>

<style scoped>
.books-hero { display: flex; align-items: center; justify-content: space-between; gap: 24px; }.book-total { position: relative; z-index: 1; display: flex; align-items: baseline; gap: 6px; flex-shrink: 0; padding: 10px 14px; border: 1px solid var(--line-strong); border-radius: 12px; background: rgb(var(--surface-rgb) / 66%); color: var(--text-soft); font-size: var(--learn-text-xs); }.book-total strong { color: var(--jade); font-size: 19px; }
.course-tools { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 12px; margin-top: 18px; }.course-tools a { display: flex; align-items: center; gap: 12px; min-width: 0; padding: 14px 16px; border: 1px solid var(--line); border-radius: 14px; background: rgb(var(--surface-rgb) / 91%); color: var(--text-soft); }.course-tools a:hover { background: var(--surface-2); border-color: var(--line-strong); }.course-tools i { display: grid; place-items: center; width: 37px; height: 37px; flex-shrink: 0; border-radius: 11px; background: var(--jade-wash); color: var(--jade); }.course-tools span { display: grid; gap: 2px; min-width: 0; }.course-tools strong { font-size: 12px; }.course-tools small { color: var(--text-soft); font-size: var(--learn-text-xs); }
.book-list { display: grid; gap: 14px; margin-top: 20px; }.book-row { display: grid; grid-template-columns: 96px minmax(0,1fr) auto; align-items: center; gap: 20px; min-width: 0; padding: 18px; border: 1px solid var(--line); border-radius: 18px; background: rgb(var(--surface-rgb) / 94%); box-shadow: 0 7px 22px rgb(0 0 0 / 13%); }.book-cover-wrap { width: 96px; height: 126px; overflow: hidden; border-radius: 11px; background: var(--surface-3); }.book-cover { display: block; width: 100%; height: 100%; object-fit: cover; }.book-cover-placeholder { display: grid; place-items: center; width: 100%; height: 100%; color: var(--text-soft); font-size: 26px; }.book-info { min-width: 0; }.book-badges { display: flex; flex-wrap: wrap; gap: 6px; }.book-badges .muted { background: var(--surface-3); color: var(--text-soft); }.book-info h2 { margin: 10px 0 7px; color: var(--text-body); font-size: 19px; overflow-wrap: anywhere; }.book-info p { display: -webkit-box; margin: 0; overflow: hidden; color: var(--text-soft); font-size: 12px; line-height: 1.7; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }.book-row > .study-button { min-width: 118px; }
.books-empty { display: grid; justify-items: center; gap: 9px; margin-top: 20px; }.books-empty > span { display: grid; place-items: center; width: 52px; height: 52px; border-radius: 16px; background: var(--jade-wash); color: var(--jade); font-size: 22px; }.books-empty h2,.books-empty p { margin: 0; }
@media(max-width:700px) { .course-tools { grid-template-columns: minmax(0,1fr); }.book-row { grid-template-columns: 78px minmax(0,1fr); gap: 14px; }.book-cover-wrap { width: 78px; height: 104px; }.book-row > .study-button { grid-column: 1 / -1; width: 100%; }.book-info h2 { font-size: 16px; } }
@media(max-width:500px) { .books-hero { align-items: flex-start; flex-direction: column; }.book-row { align-items: start; padding: 15px; }.book-info p { -webkit-line-clamp: 3; } }
</style>
