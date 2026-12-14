import { Client, type IMessage, type StompSubscription } from '@stomp/stompjs'
import axios from 'axios'
import { gatewayUrl } from '@/api/authApi'

export type RealtimeStatus = 'connecting' | 'live' | 'offline'
type Subscribe = (destination: string, receive: (message: IMessage) => void) => void

interface Listener {
  onConnect: (subscribe: Subscribe) => void
  onStatus: (status: RealtimeStatus) => void
  subscriptions: StompSubscription[]
  stopped: boolean
}

/**
 * One socket per endpoint, shared by every screen that listens to it (wallet, support chat, expenses and duels all use
 * the same nihongo-user endpoint): fewer connections, and one reconnect instead of several when a token expires.
 * The socket owns the HTTP preflight, retries and session-expiry handling; it closes when its last listener stops.
 */
class SharedConnection {
  private readonly listeners = new Set<Listener>()
  private stopped = false
  private connection = 0
  private live = false
  private status: RealtimeStatus = 'connecting'
  private retryTimer: ReturnType<typeof setTimeout> | undefined
  private preflight: AbortController | undefined
  private readonly client: Client

  constructor(private readonly path: string, private readonly onClosed: () => void) {
    const url = new URL(path, gatewayUrl.defaults.baseURL || window.location.origin)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    this.client = new Client({
      brokerURL: url.toString(),
      reconnectDelay: 3000,
      connectionTimeout: 10000,
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
      beforeConnect: () => this.beforeConnect(),
      onConnect: () => {
        if (this.stopped) return
        ++this.connection
        this.live = true
        this.broadcast('live')
        for (const listener of this.listeners) this.attach(listener)
      },
      onWebSocketClose: () => {
        ++this.connection
        this.live = false
        if (!this.stopped) this.broadcast('offline')
      },
      onWebSocketError: () => { if (!this.stopped) this.broadcast('offline') },
      onStompError: () => {
        if (this.stopped) return
        this.live = false
        this.broadcast('offline')
        void this.reconnect()
      },
    })
    window.addEventListener('auth:expired', this.expire)
    this.client.activate()
  }

  add(listener: Listener) {
    this.listeners.add(listener)
    listener.onStatus(this.status)
    // A screen opened while the socket is already up subscribes right away.
    if (this.live) this.attach(listener)
  }

  remove(listener: Listener) {
    listener.stopped = true
    for (const subscription of listener.subscriptions) {
      try { subscription.unsubscribe() } catch { /* the socket may already be closed */ }
    }
    listener.subscriptions = []
    this.listeners.delete(listener)
    if (!this.listeners.size) this.stop()
  }

  private attach(listener: Listener) {
    const generation = this.connection
    listener.subscriptions = []
    listener.onConnect((destination, receive) => {
      if (listener.stopped) return
      const subscription = this.client.subscribe(destination, message => {
        // A buffered frame from an old connection must not overwrite its resync.
        if (!this.stopped && !listener.stopped && generation === this.connection) receive(message)
      })
      if (subscription) listener.subscriptions.push(subscription)
    })
  }

  private broadcast(status: RealtimeStatus) {
    this.status = status
    for (const listener of this.listeners) if (!listener.stopped) listener.onStatus(status)
  }

  private async beforeConnect() {
    if (this.stopped) return
    this.broadcast('connecting')
    this.preflight?.abort()
    const request = new AbortController()
    this.preflight = request
    try {
      // Refresh HttpOnly cookies before each handshake without fetching screen data.
      await gatewayUrl.get('/api/auth/checkLogin', { signal: request.signal })
    } catch (error) {
      if (this.stopped || request.signal.aborted) return
      this.broadcast('offline')
      if (axios.isAxiosError(error) && [401, 403].includes(error.response?.status ?? 0)) this.closeAll()
      else await this.reconnect()
    } finally {
      if (this.preflight === request) this.preflight = undefined
    }
  }

  private async reconnect() {
    ++this.connection
    this.live = false
    await this.client.deactivate()
    if (this.stopped || this.retryTimer !== undefined) return
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined
      if (!this.stopped) this.client.activate()
    }, 10000)
  }

  private readonly expire = () => {
    this.broadcast('offline')
    this.closeAll()
  }

  /** The session is gone: every listener stops. */
  private closeAll() {
    for (const listener of [...this.listeners]) listener.stopped = true
    this.listeners.clear()
    this.stop()
  }

  private stop() {
    if (this.stopped) return
    this.stopped = true
    this.live = false
    ++this.connection
    clearTimeout(this.retryTimer)
    this.preflight?.abort()
    window.removeEventListener('auth:expired', this.expire)
    void this.client.deactivate()
    this.onClosed()
  }
}

const connections = new Map<string, SharedConnection>()

/** Listens on the (shared) socket of an endpoint; returns the function that stops listening. */
export function connectAuthenticatedRealtime(
  path: string,
  onConnect: (subscribe: Subscribe) => void,
  onStatus: (status: RealtimeStatus) => void,
) {
  let connection = connections.get(path)
  if (!connection) {
    const created: SharedConnection = new SharedConnection(path, () => {
      if (connections.get(path) === created) connections.delete(path)
    })
    connection = created
    connections.set(path, connection)
  }
  const listener: Listener = { onConnect, onStatus, subscriptions: [], stopped: false }
  connection.add(listener)
  const owner = connection
  return () => {
    if (!listener.stopped) owner.remove(listener)
  }
}
