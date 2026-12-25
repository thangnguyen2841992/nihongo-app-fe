<script setup lang="ts">
import {onMounted} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {gatewayUrl} from '@/api/authApi'

const route = useRoute()
const router = useRouter()

onMounted(async () => {
  const fragment = new URLSearchParams(route.hash.replace(/^#/, ''))
  const userId = fragment.get('userId') || route.query.userId as string
  const activeCode = fragment.get('activeCode') || route.query.activeCode as string
  await router.replace({ path: route.path })

  if (!userId || !activeCode) {
    await router.push('/active-failed')
    return
  }

  try {
    const res = await gatewayUrl.get('/api/active-user/active', {
      params: {userId, activeCode}
    })

    const data = res.data

    if (data.status === 'SUCCESS') {
      sessionStorage.setItem('passwordSetup', JSON.stringify({ userId: data.userId, token: data.setupToken, email: data.email }))
      await router.replace('/reset-password')
    } else if (data.status === 'EXPIRED') {
      await router.push({
        path: '/active-expired',
        query: {userId: data.userId}
      })
    } else {
      await router.push('/active-failed')
    }

  } catch {
    await router.push('/active-failed')
  }
})
</script>

<template>
  <div class="wrapper scene-auth">
    <div class="card ornate-card">
      <div class="spinner"></div>
      <p>Đang kích hoạt tài khoản...</p>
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
  align-items: center;
  padding: 36px 40px;
}

.spinner {
  width: 40px;
  height: 40px;
  border: 4px solid var(--line);
  border-top: 4px solid var(--jade);
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin-bottom: 10px;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
