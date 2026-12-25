/**
 * Leo núi Phú Sĩ: each right answer climbs the cliff (longer with a streak), a wrong answer slips down and
 * costs stamina. Stamina also drains slowly, and falling rocks must be dodged with ← / →.
 * The game is won on the summit (3776 m) and lost when stamina runs out.
 */
import {
  type ArcadeGame, type Banner, type GameFactory, type Particle, HEIGHT, WIDTH, burst, clamp, drawBanner,
  drawParticles, label, rand, randInt, roundRect, setupCanvas, startLoop, steering, updateParticles,
} from './engine'

export const SUMMIT = 3776
/** Stations (合目) of the Yoshida trail. */
const STATIONS: [number, string][] = [
  [1000, '1000 m'], [1500, '1500 m'], [2305, '5合目 · 2305 m'], [2390, '6合目'], [2700, '7合目 · 2700 m'],
  [3100, '8合目 · 3100 m'], [3600, '9合目 · 3600 m'], [SUMMIT, '山頂 · 3776 m'],
]
const PX_PER_M = 1.1
const CLIMBER_Y = HEIGHT * 0.64
const WALL_LEFT = 250
const WALL_RIGHT = 710
const COLUMN_X = [360, 480, 600]
const climbFor = (streak: number) => 110 + Math.min(Math.max(streak - 1, 0), 5) * 25

interface Rock { column: number; y: number; warn: number; vy: number; size: number }

/** Deterministic noise for the rock texture of the cliff (the same stone stays put while scrolling). */
const hash = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453
  return x - Math.floor(x)
}

export const createMountainClimb: GameFactory = (canvas, hooks): ArcadeGame => {
  const ctx = setupCanvas(canvas)
  let altitude = 0
  let target = 0
  let stamina = 100
  let column = 1
  let x = COLUMN_X[1]!
  let elapsed = 0
  let rockIn = 6
  let hurt = 0
  let best = 0
  let slips = 0
  let over = false
  let banner: Banner | null = { text: '⛰ Lên đỉnh Phú Sĩ 3776 m!', color: '#fff', life: 2 }
  let rocks: Rock[] = []
  let particles: Particle[] = []
  const reached = new Set<number>()
  const clouds = Array.from({ length: 7 }, () => ({ x: rand(0, WIDTH), alt: rand(1300, 2600), w: rand(90, 170) }))
  let stop = () => {}
  const unsteer = steering(canvas, 'horizontal', () => { column = Math.max(0, column - 1) }, () => { column = Math.min(2, column + 1) })

  const screenY = (alt: number) => CLIMBER_Y - (alt - altitude) * PX_PER_M

  function finish(won: boolean) {
    if (over) return
    over = true
    hooks.end({
      won,
      title: won ? '🗻 Bạn đã chinh phục đỉnh Phú Sĩ!' : `Hết sức ở độ cao ${Math.round(best)} m`,
      score: Math.round(best + (won ? Math.max(0, 400 - elapsed) * 5 + 1000 : 0)),
      lines: [`Độ cao cao nhất: ${Math.round(best)} m`, `Thời gian: ${Math.round(elapsed)} giây`, `Trượt chân: ${slips} lần`],
    })
  }

  function update(dt: number) {
    elapsed += dt
    stamina = Math.max(0, stamina - dt * (altitude > 3000 ? 0.9 : 0.6))
    const step = (target - altitude) * Math.min(1, dt * 2.2)
    altitude += Math.abs(step) < 0.05 ? target - altitude : step
    best = Math.max(best, altitude)
    x += (COLUMN_X[column]! - x) * Math.min(1, dt * 12)
    hurt = Math.max(0, hurt - dt)

    for (const [alt, name] of STATIONS) {
      if (altitude >= alt && !reached.has(alt)) {
        reached.add(alt)
        if (alt < SUMMIT) banner = { text: `🚩 ${name}`, color: '#ffe66d', life: 1.6 }
      }
    }

    rockIn -= dt
    if (rockIn <= 0 && altitude > 200) {
      rocks.push({ column: randInt(0, 2), y: -30, warn: 1.1, vy: 0, size: rand(14, 22) })
      rockIn = Math.max(2.2, 6 - altitude / 900) * rand(0.7, 1.3)
    }
    for (const r of rocks) {
      if (r.warn > 0) { r.warn -= dt; continue }
      r.vy += 900 * dt
      r.y += r.vy * dt
      if (r.column === column && Math.abs(r.y - (CLIMBER_Y - 30)) < 30 && hurt <= 0) {
        hurt = 0.8
        stamina = Math.max(0, stamina - 15)
        target = Math.max(0, target - 30)
        burst(particles, x, CLIMBER_Y - 30, '#8d6e63', 16, 200)
        banner = { text: '🪨 TRÚNG ĐÁ! −15', color: '#ff8a80', life: 1 }
        r.y = HEIGHT + 100
      }
    }
    rocks = rocks.filter((r) => r.y < HEIGHT + 60)
    for (const c of clouds) {
      c.x -= dt * 14
      if (c.x < -200) { c.x = WIDTH + 100; c.alt = rand(1300, 2600) }
    }
    particles = updateParticles(particles, dt)
    if (banner) banner.life -= dt
    if (altitude >= SUMMIT - 0.5) finish(true)
    else if (stamina <= 0) finish(false)
  }

  function drawClimber() {
    const moving = target - altitude > 2
    const t = elapsed * 10
    const arm = moving ? Math.sin(t) * 10 : 0
    const cy = CLIMBER_Y
    if (hurt > 0 && Math.floor(hurt * 14) % 2 === 0) return
    ctx.strokeStyle = '#ffb300'
    ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(x, cy); ctx.quadraticCurveTo(x - 12, cy + 80, x + 6, HEIGHT + 10); ctx.stroke()
    ctx.strokeStyle = '#37474f'
    ctx.lineWidth = 6
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x - 6, cy - 6); ctx.lineTo(x - 14, cy + 16 - arm / 2)
    ctx.moveTo(x + 6, cy - 6); ctx.lineTo(x + 14, cy + 16 + arm / 2)
    ctx.stroke()
    ctx.fillStyle = '#e53935'
    roundRect(ctx, x - 12, cy - 40, 24, 36, 7); ctx.fill()
    ctx.fillStyle = '#6d4c41'
    roundRect(ctx, x - 10, cy - 38, 20, 24, 5); ctx.fill() // backpack (seen from behind)
    ctx.strokeStyle = '#f2c79b'
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.moveTo(x - 10, cy - 34); ctx.lineTo(x - 22, cy - 58 + arm)
    ctx.moveTo(x + 10, cy - 34); ctx.lineTo(x + 22, cy - 58 - arm)
    ctx.stroke()
    ctx.fillStyle = '#5d4037'
    ctx.beginPath(); ctx.arc(x, cy - 50, 11, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#fdd835'
    ctx.beginPath(); ctx.arc(x, cy - 53, 12, Math.PI, 0); ctx.fill()
  }

  function draw() {
    const h = clamp(altitude / SUMMIT, 0, 1)
    const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT)
    sky.addColorStop(0, `rgb(${Math.round(20 - h * 12)}, ${Math.round(60 - h * 42)}, ${Math.round(68 - h * 46)})`)
    sky.addColorStop(1, `rgb(${Math.round(90 - h * 55)}, ${Math.round(160 - h * 74)}, ${Math.round(150 - h * 66)})`)
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
    // far ridges sink as we climb
    ctx.fillStyle = '#2b5a5c'
    const ridge = HEIGHT - 40 + altitude * 0.12
    ctx.beginPath(); ctx.moveTo(0, HEIGHT)
    for (let i = 0; i <= 12; i++) ctx.lineTo(i * 80, ridge - 60 - hash(i) * 70)
    ctx.lineTo(WIDTH, HEIGHT); ctx.fill()
    for (const c of clouds) {
      const cy = screenY(c.alt) * 0.5 + 60
      if (cy < -60 || cy > HEIGHT + 60) continue
      ctx.fillStyle = 'rgba(190,226,215,.55)'
      ctx.beginPath()
      ctx.ellipse(c.x, cy, c.w / 2, 18, 0, 0, Math.PI * 2)
      ctx.ellipse(c.x + c.w * 0.25, cy - 12, c.w / 3, 16, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    // cliff wall (narrows towards the summit)
    const top = screenY(SUMMIT)
    ctx.fillStyle = '#34484c'
    ctx.beginPath()
    ctx.moveTo(WALL_LEFT, HEIGHT)
    ctx.lineTo(WALL_LEFT, Math.max(top + 70, -10))
    ctx.lineTo(WIDTH / 2 - 60, Math.max(top, -10))
    ctx.lineTo(WIDTH / 2 + 60, Math.max(top, -10))
    ctx.lineTo(WALL_RIGHT, Math.max(top + 70, -10))
    ctx.lineTo(WALL_RIGHT, HEIGHT)
    ctx.fill()
    const seg = 34
    const first = Math.floor((altitude * PX_PER_M - CLIMBER_Y) / seg) - 1
    for (let i = first; i < first + HEIGHT / seg + 3; i++) {
      const wy = CLIMBER_Y - (i * seg - altitude * PX_PER_M)
      if (wy < top + 60) continue
      for (let k = 0; k < 4; k++) {
        const rx = WALL_LEFT + 20 + hash(i * 7 + k) * (WALL_RIGHT - WALL_LEFT - 40)
        const snowy = (i * seg) / PX_PER_M > 3150
        ctx.fillStyle = snowy && hash(i + k * 3) > 0.4 ? '#eceff1' : hash(i * 3 + k) > 0.5 ? '#26393d' : '#47636a'
        ctx.beginPath(); ctx.ellipse(rx, wy, 10 + hash(i + k) * 16, 6 + hash(i * k + 1) * 6, 0, 0, Math.PI * 2); ctx.fill()
      }
    }
    // station markers
    for (const [alt, name] of STATIONS) {
      const sy = screenY(alt)
      if (sy < -20 || sy > HEIGHT + 20) continue
      ctx.strokeStyle = 'rgba(255,255,255,.7)'
      ctx.setLineDash([8, 6]); ctx.lineWidth = 2
      ctx.beginPath(); ctx.moveTo(WALL_LEFT, sy); ctx.lineTo(WALL_RIGHT, sy); ctx.stroke()
      ctx.setLineDash([])
      label(ctx, name, WALL_RIGHT + 10, sy)
    }
    // summit torii
    if (top > -80) {
      ctx.fillStyle = '#d32f2f'
      ctx.fillRect(WIDTH / 2 - 30, top - 46, 7, 46)
      ctx.fillRect(WIDTH / 2 + 23, top - 46, 7, 46)
      ctx.fillRect(WIDTH / 2 - 40, top - 52, 80, 8)
      ctx.fillRect(WIDTH / 2 - 32, top - 38, 64, 5)
    }
    for (const r of rocks) {
      const rx = COLUMN_X[r.column]!
      if (r.warn > 0) {
        ctx.globalAlpha = 0.5 + 0.5 * Math.sin(elapsed * 25)
        ctx.fillStyle = '#ff5252'
        ctx.beginPath(); ctx.moveTo(rx, 40); ctx.lineTo(rx - 14, 14); ctx.lineTo(rx + 14, 14); ctx.fill()
        ctx.globalAlpha = 1
      } else {
        ctx.fillStyle = '#4e342e'
        ctx.beginPath(); ctx.arc(rx, r.y, r.size, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = '#795548'
        ctx.beginPath(); ctx.arc(rx - 4, r.y - 4, r.size / 2.5, 0, Math.PI * 2); ctx.fill()
      }
    }
    drawClimber()
    drawParticles(ctx, particles)

    // HUD
    ctx.fillStyle = 'rgba(0,0,0,.5)'
    roundRect(ctx, 16, 14, 204, 18, 9); ctx.fill()
    ctx.fillStyle = stamina > 50 ? '#4caf50' : stamina > 25 ? '#ffc107' : '#f44336'
    roundRect(ctx, 18, 16, 200 * clamp(stamina / 100, 0, 1), 14, 7); ctx.fill()
    label(ctx, `💪 Sức bền ${Math.round(stamina)}`, 16, 54)
    label(ctx, `⛰ ${Math.round(altitude)} / ${SUMMIT} m`, WIDTH - 16, 24, 'right')
    // altitude gauge
    ctx.fillStyle = 'rgba(0,0,0,.4)'
    roundRect(ctx, WIDTH - 34, 50, 14, HEIGHT - 80, 7); ctx.fill()
    ctx.fillStyle = '#ffe66d'
    const gh = (HEIGHT - 84) * h
    roundRect(ctx, WIDTH - 32, 52 + (HEIGHT - 84) - gh, 10, gh, 5); ctx.fill()
    drawBanner(ctx, banner, 100)
  }

  return {
    start() {
      stop = startLoop((dt) => {
        if (!over) update(dt)
        draw()
      })
    },
    destroy() {
      stop()
      unsteer()
    },
    reward(streak) {
      const meters = climbFor(streak)
      target = Math.min(SUMMIT, target + meters)
      stamina = Math.min(100, stamina + 12)
      banner = { text: `⬆ +${meters} m`, color: '#b9f6ca', life: 1 }
      return `Leo thêm ${meters} m${streak >= 2 ? ` (chuỗi ${streak} câu đúng!)` : ''}, +12 sức bền.`
    },
    penalty(timedOut) {
      const fall = Math.min(target, 70)
      target -= fall
      stamina = Math.max(0, stamina - 20)
      slips++
      hurt = 0.5
      banner = { text: `⬇ TRƯỢT CHÂN −${Math.round(fall)} m`, color: '#ff8a80', life: 1.1 }
      return `${timedOut ? 'Hết giờ!' : 'Sai rồi!'} Trượt xuống ${Math.round(fall)} m, −20 sức bền.`
    },
  }
}
