<script setup lang="ts">
import {ref, nextTick, onMounted} from 'vue'
import {useRoute,useRouter} from 'vue-router'
import {gatewayUrl} from '@/api/authApi'
import {beginLogin, initAuth, setAuth, useAuthState} from '@/services/authState.ts'
import { apiErrorMessage, apiErrorResponse } from '@/services/apiError'
import { normalizeUsername, validUsername } from '@/services/usernamePolicy'

type LoginType = 'LOCAL' | 'GOOGLE' | null
const router = useRouter()
const route = useRoute()
const mfaRequired = ref(route.query.mfa === '1'), mfaCode = ref('')
const verifyMfa = async () => {
  if (loading.value) return
  loading.value = true; error.value = ''
  try { beginLogin(); await gatewayUrl.post('/api/auth/mfa/verify', { code: mfaCode.value }); mfaCode.value = ''; const session = await gatewayUrl.get('/api/auth/checkLogin'); await setAuth(); await redirectByRole(session.data.role) }
  catch (cause) { error.value = apiErrorMessage(cause, 'Mã xác thực không hợp lệ hoặc đã hết hạn.') }
  finally { loading.value = false }
}
const cancelMfa = async () => { try { await gatewayUrl.post('/api/auth/mfa/cancel'); mfaRequired.value = false; mfaCode.value = ''; await resetLogin() } catch { error.value = 'Chưa hủy được phiên xác minh.' } }
const email = ref('')
const password = ref('')
const loginType = ref<LoginType>(null)
const loading = ref(false)
const error = ref('')
const showPassword = ref(false)
const emailRef = ref<HTMLInputElement | null>(null)
const passwordRef = ref<HTMLInputElement | null>(null)


const getSessionId = (): string => {
  let sessionId = sessionStorage.getItem('sessionId')

  if (!sessionId) {
    sessionId = crypto.randomUUID()
    sessionStorage.setItem('sessionId', sessionId)
  }

  return sessionId
}

const resetLogin = async () => {
  password.value = ''
  loginType.value = null
  error.value = ''
  showPassword.value = false

  await nextTick()

  emailRef.value?.focus()
}

const resetError = () => {
  error.value = ''
}

const togglePassword = () => {
  showPassword.value = !showPassword.value
}

const checkEmail = async () => {
  if (loading.value) {
    return
  }

  resetError()

  const emailValue = email.value.trim()

  if (!emailValue) {
    error.value = 'Vui lòng nhập email hoặc tên đăng nhập'
    return
  }

  // Có '@' là email, không có là tên đăng nhập (tên đăng nhập không bao giờ chứa '@').
  if (emailValue.includes('@')) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue)) {
      error.value = 'Email không hợp lệ'
      return
    }
    email.value = emailValue
  } else {
    const username = normalizeUsername(emailValue)
    if (!validUsername(username)) {
      error.value = 'Tên đăng nhập không hợp lệ'
      return
    }
    email.value = username
  }
  loginType.value = 'LOCAL'
  await nextTick()
  passwordRef.value?.focus()
}

const login = async () => {
  if (loading.value) {
    return
  }
  resetError()
  const emailValue = email.value.trim()
  if (!emailValue) {
    error.value = 'Vui lòng nhập email hoặc tên đăng nhập'
    return
  }
  if (!password.value) {
    error.value = 'Vui lòng nhập mật khẩu'
    return
  }
  loading.value = true
  try {
    beginLogin()
    const sessionId = getSessionId()
    const loginResponse = await gatewayUrl.post(
      '/api/auth/login',
      {
        email: emailValue,
        password: password.value,
        sessionId: sessionId
      }
    )

    const tokenResponse = loginResponse.data
    if (tokenResponse?.mfaRequired) { mfaRequired.value = true; password.value = ''; return }

    if (!tokenResponse) {
      error.value = 'Không nhận được thông tin đăng nhập'
      return
    }

    const response =
      await gatewayUrl.get('/api/auth/checkLogin')

    if (!response.data?.isLoggedIn) {
      error.value = 'Không xác thực được tài khoản'
      return
    }
    await setAuth()
    await redirectByRole(
      response.data.role
    )

  } catch (e) {
    const fallback: Record<number, string> = {
      401: 'Sai tài khoản hoặc mật khẩu',
      403: 'Tài khoản chưa được phép đăng nhập',
      404: 'Tài khoản không tồn tại',
    }
    error.value = apiErrorMessage(e, fallback[apiErrorResponse(e)?.status ?? 0] ?? 'Đăng nhập thất bại')

  } finally {
    loading.value = false
  }
}


const loginGoogle = () => {

  if (loading.value) {
    return
  }
  resetError()
  window.location.href =
    `${gatewayUrl.defaults.baseURL}/api/auth/google`
}

// =========================
// REDIRECT
// =========================

const redirectByRole = async (
  role: string
) => {

  switch (role) {

    case 'ADMIN':

      await router.push('/admin')

      break

    case 'STAFF':

      await router.push('/staff')

      break

    case 'USER':

    default:

      await router.push('/user/my-courses')

      break
  }
}

// =========================
// FORM SUBMIT
// =========================

const handleSubmit = async () => {

  if (loading.value) {
    return
  }

  if (!loginType.value) {

    await checkEmail()

    return
  }

  if (loginType.value === 'LOCAL') {

    await login()

    return
  }

  if (loginType.value === 'GOOGLE') {

    loginGoogle()

    return
  }
}

// =========================
// INIT
// =========================

onMounted(async () => {
  // Already signed in (valid cookies): go to the app instead of signing in again over the live session.
  const { isAuthReady, isAuthenticated, userRole } = useAuthState()
  if (!isAuthReady.value) await initAuth()
  if (isAuthenticated.value && !mfaRequired.value) {
    await redirectByRole(userRole.value)
    return
  }

  await nextTick()

  emailRef.value?.focus()
})
</script>

<template>

  <div class="login-wrapper scene-auth character-art art-nam-cung-uyen art-frameless">

    <div class="login-card ornate-card">

      <!-- HEADER -->

      <div class="login-header">

        <h2>Đăng nhập</h2>

        <p>
          Đăng nhập để tiếp tục sử dụng hệ thống
        </p>

      </div>


      <!-- FORM -->

      <form
        v-if="!mfaRequired"
        @submit.prevent="handleSubmit"
        autocomplete="off"
      >

        <!-- EMAIL HOẶC TÊN ĐĂNG NHẬP -->

        <div class="input-group custom-input">

          <span class="input-group-text">

            <i class="bi bi-person"></i>

          </span>

          <input
            ref="emailRef"
            v-model="email"
            type="text"
            class="form-control"
            placeholder="Email hoặc tên đăng nhập"
            :disabled="!!loginType || loading"
            autocomplete="username"
            autocapitalize="none"
            spellcheck="false"
            required
            @input="resetError"
          />

        </div>


        <!-- NEXT -->

        <button
          v-if="!loginType"
          type="submit"
          class="btn btn-next w-100"
          :disabled="loading"
        >

          <span
            v-if="loading"
            class="spinner"
          ></span>

          <span v-else>

            Tiếp tục

            <i class="bi bi-arrow-right"></i>

          </span>

        </button>


        <!-- LOCAL LOGIN -->

        <div
          v-if="loginType === 'LOCAL'"
          class="login-step"
        >

          <!-- PASSWORD -->

          <div class="input-group custom-input">

            <span class="input-group-text">

              <i class="bi bi-lock"></i>

            </span>

            <input
              ref="passwordRef"
              v-model="password"
              :type="
                showPassword
                  ? 'text'
                  : 'password'
              "
              class="form-control"
              placeholder="Mật khẩu"
              autocomplete="current-password"
              required
              @input="resetError"
            />

            <button
              type="button"
              class="input-group-text eye-btn"
              @click="togglePassword"
            >

              <i
                :class="
                  showPassword
                    ? 'bi bi-eye-slash'
                    : 'bi bi-eye'
                "
              ></i>

            </button>

          </div>


          <!-- LOGIN -->

          <button
            type="submit"
            class="btn btn-login w-100"
            :disabled="loading"
          >

            <span
              v-if="loading"
              class="spinner spinner-white"
            ></span>

            <span v-else>

              <i
                class="bi bi-box-arrow-in-right"
              ></i>

              Đăng nhập

            </span>

          </button>


          <!-- BACK -->

          <button
            type="button"
            class="btn-back"
            :disabled="loading"
            @click="resetLogin"
          >

            <i class="bi bi-arrow-left"></i>

            Đổi tài khoản

          </button>

        </div>


        <!-- GOOGLE LOGIN -->

        <div
          v-if="loginType === 'GOOGLE'"
          class="google-step"
        >

          <button
            type="button"
            class="btn-google w-100"
            :disabled="loading"
            @click="loginGoogle"
          >

            <span
              v-if="loading"
              class="spinner"
            ></span>

            <template v-else>

              <svg
                width="20"
                height="20"
                viewBox="0 0 48 48"
              >

                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.7 1.22 9.2 3.6l6.85-6.85C35.9 2.4 30.4 0 24 0 14.6 0 6.4 5.4 2.6 13.3l8 6.2C12.4 13.3 17.7 9.5 24 9.5z"
                />

                <path
                  fill="#0197c4"
                  d="M46.1 24.5c0-1.6-.15-3.1-.4-4.5H24v9h12.5c-.54 2.9-2.2 5.4-4.7 7.1l7.3 5.7c4.3-4 7-9.9 7-17.3z"
                />

                <path
                  fill="#FBBC05"
                  d="M10.6 28.5c-1-2.9-1-6.1 0-9l-8-6.2C.9 17.2 0 20.5 0 24s.9 6.8 2.6 10.7l8-6.2z"
                />

                <path
                  fill="#34A853"
                  d="M24 48c6.4 0 11.9-2.1 15.9-5.7l-7.3-5.7c-2 1.4-4.6 2.2-8.6 2.2-6.3 0-11.6-3.8-13.4-9.2l-8 6.2C6.4 42.6 14.6 48 24 48z"
                />

              </svg>

            </template>

            <span>

              {{
                loading
                  ? 'Đang chuyển hướng...'
                  : 'Tiếp tục với Google'
              }}

            </span>

          </button>


          <!-- BACK -->

          <button
            type="button"
            class="btn-back"
            :disabled="loading"
            @click="resetLogin"
          >

            <i class="bi bi-arrow-left"></i>

            Đổi tài khoản

          </button>

        </div>

      </form>
      <form v-if="mfaRequired" @submit.prevent="verifyMfa"><p>Nhập mã 6 chữ số từ ứng dụng xác thực hoặc một mã dự phòng.</p><input v-model="mfaCode" class="form-control mb-3" autocomplete="one-time-code" maxlength="40" required aria-label="Mã xác thực hai bước"><button class="btn btn-next w-100" :disabled="loading">Xác minh và đăng nhập</button><button type="button" class="btn-back" :disabled="loading" @click="cancelMfa">Hủy xác minh</button></form>
      <p class="mt-3"><RouterLink to="/forgot-password">Quên mật khẩu?</RouterLink></p>


      <!-- DIVIDER -->

      <div class="divider">

        <span>hoặc</span>

      </div>


      <!-- REGISTER -->

      <router-link
        to="/register"
        class="btn-register w-100"
      >

        <i class="bi bi-person-plus"></i>

        Tạo tài khoản mới

      </router-link>


      <!-- ERROR -->

      <div
        v-if="error"
        class="error-message"
      >

        <i
          class="bi bi-exclamation-circle"
        ></i>

        {{ error }}

      </div>

    </div>

  </div>

</template>

<style scoped>

.login-wrapper {
  min-height: 100vh;

  display: flex;

  justify-content: center;

  align-items: center;

  padding: 20px;

}


.login-card {
  width: 420px;

  padding: 42px 40px;

  border-radius: 16px;

  text-align: center;

  box-shadow: 0 2px 4px rgb(0 0 0 / 18%), 0 24px 60px rgb(0 0 0 / 55%);
}


.login-header {
  margin-bottom: 28px;
}


.login-header h2 {
  margin: 0;

  font-size: 28px;

  font-weight: 700;

  color: var(--text-strong);
}


.login-header p {
  margin: 8px 0 0;

  font-size: 14px;

  color: var(--text-soft);
}


/* =========================
   INPUT
   ========================= */

.custom-input {
  height: 48px;

  margin-bottom: 15px;

  overflow: hidden;

  border: 1px solid var(--line);

  border-radius: 12px;

  background: var(--surface);
}


.custom-input:focus-within {
  border-color: var(--jade);

  box-shadow: 0 0 0 3px rgb(var(--jade-rgb) / 10%);
}


.custom-input .input-group-text {
  border: none;

  background: transparent;

  color: var(--text-soft);
}


.custom-input .form-control {
  border: none;

  box-shadow: none;
}


.custom-input .form-control:focus {
  box-shadow: none;
}


.eye-btn {
  cursor: pointer;
}


/* =========================
   BUTTON
   ========================= */

.btn-next,
.btn-login {
  height: 48px;

  border: none;

  border-radius: 10px;

  color: var(--on-jade);

  font-weight: 600;

  transition: 0.2s ease;
}


.btn-next {
  background: var(--jade-fill);
}


.btn-login {
  background: var(--jade-fill);
}


.btn-next:hover:not(:disabled),
.btn-login:hover:not(:disabled) {
  background: var(--jade-fill-hover);
}


.btn-next:disabled,
.btn-login:disabled,
.btn-google:disabled {
  opacity: 0.65;

  cursor: not-allowed;
}


.login-step,
.google-step {
  margin-top: 5px;
}


/* =========================
   GOOGLE
   ========================= */

.btn-google {
  height: 48px;

  display: flex;

  align-items: center;

  justify-content: center;

  gap: 10px;

  border: 1px solid var(--line);

  border-radius: 12px;

  background: var(--surface);

  color: var(--text-body);

  font-weight: 600;

  cursor: pointer;

  transition: 0.2s ease;
}


.btn-google:hover:not(:disabled) {
  background: var(--surface-2);

  transform: translateY(-1px);

  box-shadow: 0 6px 16px rgb(0 0 0 / 24%);
}


/* =========================
   BACK
   ========================= */

.btn-back {
  margin-top: 14px;

  border: none;

  background: transparent;

  color: var(--text-soft);

  font-size: 14px;

  cursor: pointer;
}


.btn-back:hover:not(:disabled) {
  color: var(--text-body);
}


/* =========================
   DIVIDER
   ========================= */

.divider {
  display: flex;

  align-items: center;

  gap: 12px;

  margin: 24px 0;

  color: var(--text-soft);

  font-size: 13px;
}


.divider::before,
.divider::after {
  content: '';

  flex: 1;

  height: 1px;

  background: var(--surface-3);
}


.divider span {
  white-space: nowrap;
}


/* =========================
   REGISTER
   ========================= */

.btn-register {
  display: flex;

  align-items: center;

  justify-content: center;

  gap: 8px;

  height: 48px;

  border: 1px solid var(--line-strong);
  border-radius: 10px;
  background: var(--surface);
  color: var(--jade);

  text-decoration: none;

  font-weight: 600;

  transition: 0.2s ease;
}


.btn-register:hover {
  border-color: var(--jade);
  background: var(--surface-2);
  color: var(--jade-bright);
}


/* =========================
   ERROR
   ========================= */

.error-message {
  display: flex;

  align-items: center;

  justify-content: center;

  gap: 6px;

  margin-top: 16px;

  padding: 10px 12px;

  border-radius: 8px;

  background: var(--crimson-wash);

  color: var(--crimson);

  font-size: 14px;
}


/* =========================
   SPINNER
   ========================= */

.spinner {
  width: 16px;

  height: 16px;

  border: 2px solid rgb(var(--jade-rgb) / 27%);

  border-top-color: var(--line-strong);

  border-radius: 50%;

  animation: spin 0.6s linear infinite;
}


.spinner-white {
  border-color: rgba(255, 255, 255, 0.35);

  border-top-color: var(--surface);
}


@keyframes spin {

  to {
    transform: rotate(360deg);
  }

}

</style>
