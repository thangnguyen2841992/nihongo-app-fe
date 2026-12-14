<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { buyItem, equipItem, frameClass, getShop, refreshToday, unequip, type Shop, type ShopItem } from '@/api/game'
import { apiErrorMessage } from '@/services/apiError'
import './studyPages.css'

/** Coin shop: avatar frames and titles. Coins come from XP (one per XP); spending them never lowers XP or level. */
const shop = ref<Shop | null>(null)
const loading = ref(true)
const error = ref('')
const busy = ref('')
const frames = computed(() => shop.value?.items.filter((i) => i.type === 'FRAME') ?? [])
const titles = computed(() => shop.value?.items.filter((i) => i.type === 'TITLE') ?? [])

async function load() {
  loading.value = true
  error.value = ''
  try { shop.value = await getShop() } catch (e) { error.value = apiErrorMessage(e, 'Chưa tải được cửa hàng.') } finally { loading.value = false }
}
async function act(item: ShopItem) {
  if (busy.value) return
  busy.value = item.code
  error.value = ''
  try {
    shop.value = item.equipped ? await unequip(item.type) : item.owned ? await equipItem(item.code) : await buyItem(item.code)
    void refreshToday(0).catch(() => {})
  } catch (e) {
    error.value = apiErrorMessage(e, 'Chưa thực hiện được.')
  } finally {
    busy.value = ''
  }
}
function label(item: ShopItem) {
  if (item.equipped) return 'Tháo ra'
  if (item.owned) return 'Dùng'
  return `Mua · ${item.price} xu`
}
onMounted(load)
</script>

<template>
  <main class="study-page shop-page">
    <header class="study-hero shop-hero">
      <p class="study-eyebrow">Cửa hàng</p>
      <h1>Đổi xu lấy khung avatar và danh hiệu</h1>
      <p>Mỗi XP bạn kiếm được cũng là một xu. Mua đồ không làm giảm XP hay cấp độ — chỉ để trang trí, hiện trên thanh điều hướng, giải đấu và danh sách bạn bè.</p>
      <p v-if="shop" class="coins"><i class="bi bi-coin" aria-hidden="true"></i> {{ shop.coins.toLocaleString('vi-VN') }} xu</p>
    </header>

    <section v-if="loading" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang mở cửa hàng…</section>
    <p v-if="error" class="study-error" role="alert">{{ error }}</p>

    <template v-if="shop">
      <section class="study-panel" aria-labelledby="frames-title">
        <h2 id="frames-title">Khung avatar</h2>
        <ul class="shop-grid">
          <li v-for="item in frames" :key="item.code" class="shop-item" :class="{ owned: item.owned, equipped: item.equipped }">
            <span class="preview" :class="frameClass(item.code)" aria-hidden="true">あ</span>
            <strong>{{ item.title }}</strong>
            <small>{{ item.description }}</small>
            <button type="button" class="study-button" :class="{ secondary: item.owned }"
                    :disabled="!!busy || (!item.owned && shop.coins < item.price)" @click="act(item)">{{ label(item) }}</button>
          </li>
        </ul>
      </section>
      <section class="study-panel" aria-labelledby="titles-title">
        <h2 id="titles-title">Danh hiệu</h2>
        <ul class="shop-grid">
          <li v-for="item in titles" :key="item.code" class="shop-item" :class="{ owned: item.owned, equipped: item.equipped }">
            <span class="game-title-tag big">{{ item.title }}</span>
            <small>{{ item.description }}</small>
            <button type="button" class="study-button" :class="{ secondary: item.owned }"
                    :disabled="!!busy || (!item.owned && shop.coins < item.price)" @click="act(item)">{{ label(item) }}</button>
          </li>
        </ul>
      </section>
    </template>
  </main>
</template>

<style scoped>
.shop-hero { background: linear-gradient(135deg, #fff9db, #ffffff 65%); border-color: #ffe8a1; }
.coins { display: inline-flex; align-items: center; gap: 8px; margin-top: 14px !important; padding: 6px 14px; border-radius: 999px; background: #fff3bf; color: #8a5a00 !important; font-size: 20px; font-weight: 800; }
.study-panel { margin-top: 16px; }
.shop-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 12px; margin: 0; padding: 0; list-style: none; }
.shop-item { display: grid; justify-items: center; gap: 8px; padding: 18px 14px; border: 1px solid #e3eef2; border-radius: 14px; text-align: center; }
.shop-item.owned { border-color: #b2f2bb; }
.shop-item.equipped { border-color: #5f3dc4; box-shadow: inset 0 0 0 1px #5f3dc4; }
.shop-item small { color: #6b8590; min-height: 34px; }
.preview { display: grid; place-items: center; width: 58px; height: 58px; margin: 6px; border-radius: 50%; background: #0a7a9e; color: #fff; font-size: 24px; font-weight: 700; }
.game-title-tag.big { margin: 8px 0; font-size: 14px; padding: 4px 12px; }
</style>
