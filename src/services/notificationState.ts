import { ref, shallowRef } from 'vue'
import type { BroadcastNotice } from './broadcastApi'
import type { RealtimeStatus } from './authenticatedRealtime'

// The global notification listener and navbar bells share one UI state.
export const notificationOpen = ref(false)
export const notificationUnread = ref(0)
export const broadcastUnread = ref(0)
/** A system broadcast is on the ticker lane: other tickers wait for it. */
export const broadcastVisible = ref(false)
/** A learner's breakthrough is on the same lane; it comes after system broadcasts. */
export const breakthroughVisible = ref(false)
export const broadcastConnectionStatus = ref<RealtimeStatus>('offline')

export interface BroadcastFeed {
  owner: string
  notices: readonly BroadcastNotice[]
}

export const BROADCAST_READ_EVENT = 'broadcast:read'
export const broadcastOwner = (email: string, role: string) => `${email}:${role}`
export const broadcastFeed = shallowRef<BroadcastFeed>({ owner: '', notices: [] })
