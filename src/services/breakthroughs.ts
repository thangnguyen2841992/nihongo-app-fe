import { ref } from 'vue'
import { gatewayUrl } from '@/api/authApi'
import { connectAuthenticatedRealtime } from '@/services/authenticatedRealtime'

/** A learner somewhere on the server reached a new realm (stage 1) or a later stage of it. */
export interface Breakthrough { id: string; name: string; realm: number; stage: number; title: string; at: string }

const MAX_SEEN = 50
/** Shown one at a time, first one first (see BreakthroughBanner). */
export const breakthroughs = ref<Breakthrough[]>([])
let owner = ''

const storage = () => `breakthroughs-seen:${owner}`
function seen(): string[] {
  try { return JSON.parse(localStorage.getItem(storage()) ?? '[]') as string[] } catch { return [] }
}
/** Queues what this learner has not seen in this browser yet. */
function add(items: Breakthrough[]) {
  const known = new Set([...seen(), ...breakthroughs.value.map(item => item.id)])
  breakthroughs.value = [...breakthroughs.value, ...items.filter(item => !known.has(item.id))]
}
/** The first one is on screen: do not show it again after a reload or in another tab. */
export function markSeen(id: string) {
  try { localStorage.setItem(storage(), JSON.stringify([...seen().filter(item => item !== id), id].slice(-MAX_SEEN))) } catch { /* private mode: shown again next time */ }
}
export function nextBreakthrough() {
  breakthroughs.value = breakthroughs.value.slice(1)
}

/**
 * Listens for `email` until the returned function is called; what happened while offline is read at
 * once (the socket may be blocked) and again on every connection. */
export function listenForBreakthroughs(email: string) {
  owner = email
  breakthroughs.value = []
  let stopped = false
  const readRecent = () => gatewayUrl.get<Breakthrough[]>('/api/nihongo-user/game/breakthroughs')
    .then(({ data }) => { if (!stopped && Array.isArray(data)) add([...data].reverse()) })
    .catch(() => { /* a bonus: the app works without it */ })
  void readRecent()
  const stop = connectAuthenticatedRealtime('/api/nihongo-user/wallets/ws', (subscribe) => {
    subscribe('/topic/breakthrough', (message) => {
      try { add([JSON.parse(message.body) as Breakthrough]) } catch { /* not ours */ }
    })
    void readRecent()
  }, () => {})
  return () => { stopped = true; stop(); breakthroughs.value = [] }
}
