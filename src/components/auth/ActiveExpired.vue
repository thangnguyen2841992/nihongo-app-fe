<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {gatewayUrl} from '@/api/authApi'

const router = useRouter()
const route = useRoute()

const loading = ref(false)
const message = ref('')
const error = ref('')
const countdown = ref(0)

const userId = route.query.userId

const goHome = () => router.push('/')

// resend email
const resendEmail = async () => {
  if (!userId) {
    error.value = 'Không tìm thấy userId'
    return
  }

  loading.value = true
  error.value = ''
  message.value = ''

  try {
    const res = await gatewayUrl.post('/api/active-user/resend-active', {
      userId: Number(userId)
    })

    message.value = res.data.message

    // 🔥 start countdown
    countdown.value = 30
    const timer = setInterval(() => {
      countdown.value--

      if (countdown.value <= 0) {
        clearInterval(timer)
      }
    }, 1000)

  } catch {
    error.value = 'Gửi lại email thất bại'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="wrapper scene-auth">
    <div class="card ornate-card">
      <div class="icon">⏰</div>

      <h2>Link đã hết hạn</h2>
      <p>Vui lòng yêu cầu gửi lại email kích hoạt.</p>

      <!-- MESSAGE -->
      <p class="success" v-if="message">{{ message }}</p>
      <p class="error" v-if="error">{{ error }}</p>

      <!-- RESEND BUTTON -->
      <button
        class="btn resend"
        @click="resendEmail"
        :disabled="loading || countdown > 0"
      >
        <span v-if="loading">Đang gửi...</span>
        <span v-else-if="countdown > 0">
          Gửi lại ({{ countdown }}s)
        </span>
        <span v-else>
          🔄 Gửi lại email
        </span>
      </button>

      <!-- HOME -->
      <button @click="goHome" class="btn secondary">
        Về trang chủ
      </button>
    </div>
  </div>
</template>

<style scoped>
.wrapper {
  min-height: 100vh;
  padding: 20px;
  display: flex;
  justify-content: center;
  align-items: center;
}

.card {
  padding: 40px;
  border-radius: 16px;
  text-align: center;
  width: 360px;
  box-shadow: 0 10px 30px rgb(0 0 0 / 55%);
}

.icon {
  font-size: 45px;
  margin-bottom: 10px;
}

.btn {
  width: 100%;
  margin-top: 12px;
  padding: 10px;
  border: none;
  border-radius: 10px;
  color: var(--text-strong);
  cursor: pointer;
  transition: 0.25s;
}

.resend {
  background: linear-gradient(135deg, var(--moss-fill), var(--moss-fill));
}

.resend:hover {
  transform: translateY(-1px);
}

.secondary {
  background: var(--slate-fill);
}

.secondary:hover {
  background: var(--slate-fill);
}

.success {
  color: var(--moss);
  margin-top: 10px;
}

.error {
  color: var(--crimson);
  margin-top: 10px;
}
</style>
