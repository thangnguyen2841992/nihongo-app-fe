/**
 * Shared plumbing of the canvas arcade games. Each game draws itself on a canvas and reacts to answers:
 * a right answer powers the player up (better gun, faster car, a longer climb), a wrong one sets them back.
 * The Vue page (ArcadeGameView) shows the questions and calls reward() / penalty().
 */
export interface GameSummary {
  won: boolean
  /** "Bạn về nhất!", "Đã lên tới đỉnh Phú Sĩ!"… */
  title: string
  score: number
  /** Extra facts shown on the result screen. */
  lines: string[]
}

export interface GameHooks {
  /** The game is over (once). */
  end(summary: GameSummary): void
}

export interface ArcadeGame {
  start(): void
  destroy(): void
  /** A right answer; streak counts right answers in a row, including this one. Returns the message to show. */
  reward(streak: number): string
  /** A wrong answer or no answer in time. Returns the message to show. */
  penalty(timedOut: boolean): string
}

export type GameFactory = (canvas: HTMLCanvasElement, hooks: GameHooks) => ArcadeGame

export const WIDTH = 960
export const HEIGHT = 440

export const rand = (min: number, max: number) => min + Math.random() * (max - min)
export const randInt = (min: number, max: number) => Math.floor(rand(min, max + 1))
export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

/** requestAnimationFrame loop with the elapsed time in seconds (capped, so a hidden tab does not jump ahead). */
export function startLoop(step: (dt: number, now: number) => void) {
  let last = 0
  let frame = 0
  const tick = (now: number) => {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0
    last = now
    step(dt, now / 1000)
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(frame)
}

/**
 * Arrow keys (and touch on either half of the canvas) for games that steer: ← / → when horizontal,
 * ↑ / ↓ when vertical. Returns the function that removes the listeners.
 */
export function steering(canvas: HTMLCanvasElement, axis: 'horizontal' | 'vertical', onBack: () => void, onForward: () => void) {
  const [back, forward] = axis === 'horizontal' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']
  const onKey = (event: KeyboardEvent) => {
    if (event.key === back) onBack()
    else if (event.key === forward) onForward()
    else return
    event.preventDefault()
  }
  const onPointer = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect()
    const first = axis === 'horizontal' ? event.clientX - box.left < box.width / 2 : event.clientY - box.top < box.height / 2
    if (first) onBack()
    else onForward()
  }
  window.addEventListener('keydown', onKey)
  canvas.addEventListener('pointerdown', onPointer)
  return () => {
    window.removeEventListener('keydown', onKey)
    canvas.removeEventListener('pointerdown', onPointer)
  }
}

export interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number }

export function burst(list: Particle[], x: number, y: number, color: string, count: number, speed = 220) {
  for (let i = 0; i < count; i++) {
    const angle = rand(0, Math.PI * 2)
    const v = rand(speed * 0.3, speed)
    const life = rand(0.35, 0.8)
    list.push({ x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 60, life, max: life, color, size: rand(2, 5) })
  }
}

export function updateParticles(list: Particle[], dt: number, gravity = 400) {
  for (const p of list) {
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy += gravity * dt
    p.life -= dt
  }
  return list.filter((p) => p.life > 0)
}

export function drawParticles(ctx: CanvasRenderingContext2D, list: Particle[]) {
  for (const p of list) {
    ctx.globalAlpha = Math.max(0, p.life / p.max)
    ctx.fillStyle = p.color
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size)
  }
  ctx.globalAlpha = 1
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** A rounded label with a translucent background, for the in-canvas HUD. */
export function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, align: CanvasTextAlign = 'left', color = '#fff') {
  ctx.font = '600 16px system-ui, "Segoe UI", sans-serif'
  const w = ctx.measureText(text).width + 20
  const left = align === 'left' ? x : align === 'right' ? x - w : x - w / 2
  ctx.fillStyle = 'rgba(10, 20, 30, .55)'
  roundRect(ctx, left, y - 15, w, 28, 8)
  ctx.fill()
  ctx.fillStyle = color
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, left + 10, y)
}

/** A large centred banner that fades out ("NÂNG CẤP!"). */
export interface Banner { text: string; color: string; life: number }

export function drawBanner(ctx: CanvasRenderingContext2D, banner: Banner | null, y = 90) {
  if (!banner || banner.life <= 0) return
  ctx.globalAlpha = Math.min(1, banner.life * 2)
  ctx.font = '800 30px system-ui, "Segoe UI", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 6
  ctx.strokeStyle = 'rgba(0,0,0,.55)'
  ctx.strokeText(banner.text, WIDTH / 2, y)
  ctx.fillStyle = banner.color
  ctx.fillText(banner.text, WIDTH / 2, y)
  ctx.globalAlpha = 1
  ctx.textAlign = 'left'
}

/** Sets the canvas to the game size, sharp on high-density screens. */
export function setupCanvas(canvas: HTMLCanvasElement) {
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  canvas.width = WIDTH * ratio
  canvas.height = HEIGHT * ratio
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D không khả dụng')
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  return ctx
}
