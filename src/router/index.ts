import {createRouter, createWebHistory, type RouteLocation} from 'vue-router'
import { authorizeRoute } from '@/services/routeAuthorization'
import { accountSections } from '@/services/accountSections'

const MainLayout = () => import("@/layouts/MainLayout.vue")
const Home = () => import("@/users/Home-User.vue")

const LoginView = () => import("@/components/auth/LoginView.vue")
const CheckEmailView = () => import("@/components/auth/CheckEmailView.vue")

// 🔥 thêm
const ActiveAccount = () => import("@/components/auth/ActiveAccount.vue")
const ResetPassword = () => import("@/components/auth/ResetPassword.vue")
const ActiveExpired = () => import("@/components/auth/ActiveExpired.vue")
const ActiveFailed = () => import("@/components/auth/ActiveFailed.vue")
const RegisterView = () => import("@/components/auth/RegisterView.vue")
const AdminHome = () => import("@/components/admin/AdminDashboard.vue")
const AdminLayout = () => import("@/components/admin/AdminLayout.vue")
const StaffLayout = () => import("@/components/staff/StaffLayout.vue")
const StaffHome = () => import("@/components/staff/StaffHome.vue")
const CourseView = () => import("@/users/CourseView.vue")
const MyCoursesView = () => import("@/users/MyCoursesView.vue")
const JapaneseAiResult = () => import("@/components/staff/JapaneseAiResult.vue")
const GoogleSetupPassword = () => import("@/components/auth/GoogleSetupPassword.vue")

const routes = [
  // 🔥 layout chính
  {
    path: '/',
    component: MainLayout,
    children: [
      {path: '', component: Home},
      {
        path: 'account', meta: { requiresAuth: true }, component: () => import('@/users/AccountLayout.vue'),
        children: [
          { path: '', redirect: '/account/profile' },
          ...accountSections.map(section => ({ path: section.id, name: `account-${section.id}`, component: () => import('@/users/AccountView.vue'), props: { section: section.id } }))
        ]
      },
      {path: 'user/assignments', meta: {requiresAuth: true}, component: () => import('@/users/AssignmentsView.vue')},
      {path: 'user/attempts/:id', meta: {requiresAuth: true}, component: () => import('@/users/OnlineAttemptView.vue')},
      {path: 'user/learning-plan', meta: {requiresAuth: true}, component: () => import('@/users/LearningPlanView.vue')},
      {path: 'user/game', name: 'game-hub', meta: {requiresAuth: true}, component: () => import('@/users/GameHubView.vue')},
      {path: 'user/cultivation', name: 'cultivation', meta: {requiresAuth: true}, component: () => import('@/users/CultivationView.vue')},
      {path: 'user/cultivation/trial/:type(tribulation|dungeon|middle|late|palace|seclusion|teleport|island)', name: 'trial', meta: {requiresAuth: true}, component: () => import('@/users/TrialView.vue')},
      {path: 'user/star-sea', name: 'star-sea', meta: {requiresAuth: true}, component: () => import('@/users/StarSeaView.vue')},
      {path: 'user/boss', name: 'weekly-boss', meta: {requiresAuth: true}, component: () => import('@/users/BossBattleView.vue')},
      {path: 'user/shop', name: 'game-shop', meta: {requiresAuth: true}, component: () => import('@/users/ShopView.vue')},
      {path: 'user/friends', name: 'game-friends', meta: {requiresAuth: true}, component: () => import('@/users/FriendsView.vue')},
      {path: 'user/english', name: 'english-self-study', meta: {requiresAuth: true}, component: () => import('@/users/EnglishSelfStudyView.vue')},
      {path: 'user/expenses', name: 'expenses', meta: {requiresAuth: true}, component: () => import('@/users/ExpensesView.vue')},
      {
        path: 'user/conversation-listening',
        name: 'conversation-listening',
        meta: { requiresAuth: true },
        component: () => import('@/users/ConversationListeningView.vue')
      },
      {
        path: '/course/:courseId/conversation-listening',
        name: 'course-conversation-listening',
        meta: { requiresAuth: true },
        component: () => import('@/users/ConversationListeningView.vue')
      },
      {
        path: '/course/:courseId/vocabulary-flashcards',
        name: 'course-vocabulary-flashcards',
        meta: { requiresAuth: true },
        component: () => import('@/users/VocabularyFlashcardsView.vue')
      },
      {
        path: '/course/:courseId/vocabulary-quiz',
        name: 'course-vocabulary-quiz',
        meta: { requiresAuth: true },
        component: () => import('@/users/VocabularyQuizView.vue')
      },
      {
        path: '/course/:courseId/word-game',
        name: 'course-word-game',
        meta: { requiresAuth: true },
        component: () => import('@/users/WordGameView.vue')
      },
      {
        path: '/course/:courseId/quiz-runner',
        name: 'course-quiz-runner',
        meta: { requiresAuth: true },
        component: () => import('@/users/QuizRunnerView.vue')
      },
      {
        path: '/course/:courseId/zombie-game',
        name: 'course-zombie-game',
        meta: { requiresAuth: true },
        component: () => import('@/users/ArcadeGameView.vue'),
        props: { game: 'zombie' }
      },
      {
        path: '/course/:courseId/racing-game',
        name: 'course-racing-game',
        meta: { requiresAuth: true },
        component: () => import('@/users/ArcadeGameView.vue'),
        props: { game: 'racing' }
      },
      {
        path: '/course/:courseId/climb-game',
        name: 'course-climb-game',
        meta: { requiresAuth: true },
        component: () => import('@/users/ArcadeGameView.vue'),
        props: { game: 'climb' }
      },
      {
        path: '/course/:courseId/ai-conversation',
        name: 'course-ai-conversation',
        meta: { requiresAuth: true },
        component: () => import('@/users/AiConversationView.vue')
      },
      {
        path: '/course/:courseId/journey',
        name: 'course-journey',
        meta: { requiresAuth: true },
        component: () => import('@/users/JourneyMapView.vue')
      },
      {
        path: '/course/:courseId/star-sea',
        name: 'course-star-sea',
        meta: { requiresAuth: true },
        component: () => import('@/users/StarSeaView.vue')
      },
      {
        path: '/course/:courseId/duel',
        name: 'course-duel',
        meta: { requiresAuth: true },
        component: () => import('@/users/DuelView.vue')
      },
      {
        path: '/course/:courseId/kanji-writing',
        name: 'course-kanji-writing',
        meta: { requiresAuth: true },
        component: () => import('@/users/KanjiWritingView.vue')
      },
      {
        path: '/course/:courseId/shadowing',
        name: 'course-shadowing',
        meta: { requiresAuth: true },
        component: () => import('@/users/ShadowingView.vue')
      },
      {
        path: '/course/:courseId/writing',
        name: 'course-writing',
        meta: { requiresAuth: true },
        component: () => import('@/users/WritingPracticeView.vue')
      },
      {
        path: '/course/:courseId/grammar-quiz',
        name: 'course-grammar-quiz',
        meta: { requiresAuth: true },
        component: () => import('@/users/GrammarQuizView.vue')
      },
      {
        path: '/courses',
        component: CourseView
      },
      {
        path: 'user/my-courses',
        meta: { requiresAuth: true },
        component: MyCoursesView
      },
      {
        path: 'user/review',
        meta: { requiresAuth: true },
        component: () => import('@/users/ReviewView.vue')
      },
      {
        path: 'user/notebook',
        meta: { requiresAuth: true },
        component: () => import('@/users/NotebookView.vue')
      },
      { path: 'user/content-reports', meta: { requiresAuth: true }, component: () => import('@/components/operations/MyContentReports.vue') },
      {
        path: '/course/:courseId',
        name: 'course-learning',
        meta: { requiresAuth: true },
        redirect: (to: RouteLocation) => ({ name: 'CourseBooks', params: { courseId: to.params.courseId }, query: to.query })
      },
      {
        path: "/course/:courseId/books",
        name: "CourseBooks",
        meta: { requiresAuth: true },
        component: () => import("@/users/CourseBooksView.vue")
      },
      {
        path: '/course/book/:bookId',
        name: "CourseBookDetail",
        meta: { requiresAuth: true },
        component: () =>
          import('@/users/CourseBookDetailView.vue')
      },

      {
        path: 'course/lesson/:lessonId/exercises',
        name: 'course-lesson-exercises',
        meta: { requiresAuth: true },
        component: () =>
          import('@/users/CourseLessonExerciseView.vue')
      },

      {
        path: 'users/exercises/history/:lessonId',
        name: 'user-exercise-history',
        meta: { requiresAuth: true },
        component: () =>
          import('@/users/HistoryExercise.vue')
      },
      {
        path: '/japanese-ai',
        name: 'JapaneseAi',
        meta: { requiresAuth: true },
        component: JapaneseAiResult
      },
      {
        path: '/wallet',
        name: 'Wallet',
        component: () => import('@/users/Wallet.vue'),
        meta: {
          requiresAuth: true
        }
      }
    ]
  },
  {
    path: '/login',
    component: LoginView
  },
  {path: '/forgot-password', component: () => import('@/components/auth/RecoveryView.vue')},
  {path: '/recover-password', component: () => import('@/components/auth/RecoveryView.vue')},
  {
    path: '/register',
    component: RegisterView
  },
  {
    path: '/check-email',
    component: CheckEmailView
  },

  // 🔥 activation flow
  {
    path: '/active',
    component: ActiveAccount
  },
  {
    path: '/reset-password',
    component: ResetPassword
  },

  // 🔥 trạng thái
  {
    path: '/active-expired',
    component: ActiveExpired
  },
  {
    path: '/active-failed',
    component: ActiveFailed
  },
  {
    path: '/google/setup-password',
    name: 'GoogleSetupPassword',
    component: GoogleSetupPassword
  },
  //admin
  {
    path: '/admin',
    meta: { requiresAuth: true, roles: ['ADMIN'] },
    component: AdminLayout,
    children: [
      { path: 'operations', component: () => import('@/components/operations/OperationsCenter.vue') },
      { path: 'refunds', component: () => import('@/components/operations/RefundManagement.vue') },
      { path: 'revenue', component: () => import('@/components/operations/RevenueReport.vue') },
      { path: 'catalog', component: () => import('@/components/operations/CatalogManagement.vue') },
      { path: 'promotions', component: () => import('@/components/operations/PromotionManagement.vue') },
      { path: 'reviews', component: () => import('@/components/operations/EditorialWorkspace.vue'), props: { initialTab: 'reviews' } },
      { path: 'notifications', component: () => import('@/components/admin/AdminBroadcasts.vue') },
      { path: 'audit', component: () => import('@/components/operations/AdminAuditLog.vue') },
      { path: 'support', component: () => import('@/components/support/SupportInboxView.vue') },
      {
        path: '',
        redirect: '/admin/dashboard'
      },
      {
        path: 'dashboard',
        name: 'AdminDashboard',
        component: AdminHome
      },
      {
        path: 'wallet-deposits',
        name: 'AdminWalletDeposits',
        component: () => import('@/components/admin/WalletDeposits.vue'),
        meta: { requiresAuth: true }
      },
      {
        path: 'users',
        name: 'AdminUsers',
        component: () => import('@/components/admin/AdminUsers.vue')
      }
    ]
  },
  // STAFF
  {
    path: '/staff',
    meta: { requiresAuth: true, roles: ['ADMIN', 'STAFF'] },
    component: StaffLayout,
    children: [
      { path: 'classrooms', component: () => import('@/components/operations/ClassroomsView.vue') },
      { path: 'insights', component: () => import('@/components/operations/LearningInsights.vue') },
      { path: 'editorial', component: () => import('@/components/operations/EditorialWorkspace.vue') },
      { path: 'question-bank', component: () => import('@/components/operations/QuestionBank.vue') },
      { path: 'revisions', component: () => import('@/components/operations/ContentRevisions.vue') },
      { path: 'support', component: () => import('@/components/support/SupportInboxView.vue') },
      { path: 'notifications', component: () => import('@/components/staff/StaffBroadcasts.vue') },
      {
        path: '',
        component: StaffHome
      },
      {
        path: 'create-book',
        redirect: '/staff?create=1'
      },
      {
        path: 'books/:bookId',
        component: () =>
          import('@/components/staff/BookDetailView.vue')
      },
      {
        path: 'imports/books',
        component: () => import('@/components/staff/BookImportView.vue')
      },
      {
        path: 'imports/try-n3/book',
        component: () => import('@/components/staff/TryN3BookImportView.vue')
      },
      {
        path: 'imports/try-n3',
        component: () => import('@/components/staff/TryN3ImportView.vue')
      },
      {
        path: 'lesson/:lessonId/exercises',
        name: 'lesson-exercises',
        component: () =>
          import('@/components/staff/LessonExerciseView.vue')
      },
      {
        path: 'monitoring',
        name: 'staff-monitoring',
        redirect: (to: RouteLocation) => ({ path: '/staff/monitoring/vps/performance', query: to.query })
      },

      // 🔥 Đăng ký VPS
      {
        path: 'monitoring/vps/schedules',
        name: 'monitor-vps-schedules',
        redirect: (to: RouteLocation) => ({ path: '/staff/monitoring/vps/performance', query: { ...to.query, schedules: '1' } })
      },
      {
        path: 'monitoring/vps/events/realtime',
        name: 'monitor-vps-events-realtime',
        component: () => import('@/components/staff/monitor/VpsEventViewer.vue'),
        props: { realtime: true }
      },
      {
        path: 'monitoring/vps/events/history',
        name: 'monitor-vps-events-history',
        component: () => import('@/components/staff/monitor/VpsEventViewer.vue'),
        props: { realtime: false }
      },
      {
        path: 'monitoring/vps/events',
        name: 'monitor-vps-events',
        component: () => import('@/components/staff/monitor/VpsEvents.vue')
      },
      {
        path: 'monitoring/vps/performance',
        name: 'monitor-vps-performance',
        component: () => import('@/components/staff/monitor/VpsPerformance.vue')
      },
      {
        path: 'monitoring/topology',
        name: 'monitor-topology',
        component: () => import('@/components/staff/monitor/MonitoringTopology.vue')
      },
      {
        path: 'monitoring/register',
        name: 'monitor-register',
        component: () => import('@/components/staff/monitor/MonitoringRegistration.vue')
      },
      {
        path: 'monitoring/mysql/register',
        name: 'monitor-mysql-register',
        redirect: (to: RouteLocation) => ({ path: '/staff/monitoring/register', query: { ...to.query, type: 'mysql' } })
      },
      {
        path: 'monitoring/kafka/register',
        name: 'monitor-kafka-register',
        redirect: (to: RouteLocation) => ({ path: '/staff/monitoring/register', query: { ...to.query, type: 'kafka' } })
      },
      {
        path: 'monitoring/vps/register',
        name: 'monitor-vps-register',
        redirect: (to: RouteLocation) => ({ path: '/staff/monitoring/register', query: { ...to.query, type: 'server' } })
      }
    ]
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

router.beforeEach(authorizeRoute)

export default router
