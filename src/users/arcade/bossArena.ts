/**
 * Canvas scene of the weekly boss ("Boss tuần"): a yokai floating over a shrine, its health bar, and the learner's
 * hearts. The page tells it what happened (a hit, a miss, the victory); the server keeps the real hit points.
 */
import { burst, drawParticles, HEIGHT, setupCanvas, startLoop, updateParticles, WIDTH, type Particle } from './engine'

export type BossKind = 'oni' | 'kappa' | 'tengu' | 'yuki'

export interface BossArena {
  /** Shows the boss's hit points (after the server answered). */
  setHp(hp: number, maxHp: number): void
  setHearts(hearts: number, maxHearts: number): void
  /** A right answer: the learner strikes. */
  strike(): void
  /** A wrong answer: the boss strikes back. */
  hurt(): void
  /** The boss is defeated. */
  defeat(): void
  destroy(): void
}

const COLORS: Record<BossKind, { body: string; dark: string; accent: string }> = {
  oni: { body: '#e03131', dark: '#a51111', accent: '#ffd43b' },
  kappa: { body: '#2f9e44', dark: '#1b6b2c', accent: '#a5d8ff' },
  tengu: { body: '#c2255c', dark: '#861742', accent: '#ffe066' },
  yuki: { body: '#a5d8ff', dark: '#4dabf7', accent: '#ffffff' },
}

export function createBossArena(canvas: HTMLCanvasElement, kind: BossKind): BossArena {
  const ctx = setupCanvas(canvas)
  const colors = COLORS[kind]
  let hp = 1, maxHp = 1, shownHp = 1
  let hearts = 3, maxHearts = 3
  let shake = 0, flash = 0, hurtFlash = 0, defeated = 0
  let slash: { t: number } | null = null
  let particles: Particle[] = []
  const stars = Array.from({ length: 50 }, () => ({ x: Math.random() * WIDTH, y: Math.random() * HEIGHT * 0.6, r: Math.random() * 1.6 + 0.4 }))

  function drawBackground(time: number) {
    const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT)
    sky.addColorStop(0, '#1a1033')
    sky.addColorStop(1, '#3b1f4f')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
    for (const star of stars) {
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(time * 2 + star.x)
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    // Moon
    ctx.fillStyle = '#fff3bf'
    ctx.beginPath()
    ctx.arc(820, 80, 42, 0, Math.PI * 2)
    ctx.fill()
    // Torii gate
    ctx.fillStyle = '#c92a2a'
    ctx.fillRect(110, 250, 18, 150)
    ctx.fillRect(250, 250, 18, 150)
    ctx.fillRect(90, 240, 200, 16)
    ctx.fillRect(100, 270, 180, 10)
    // Ground
    ctx.fillStyle = '#2b1b36'
    ctx.fillRect(0, 400, WIDTH, HEIGHT - 400)
  }

  function drawBoss(time: number) {
    if (defeated > 1.2) return
    const bob = Math.sin(time * 2) * 8
    const x = 600 + (shake > 0 ? Math.sin(time * 80) * 10 * shake : 0)
    const y = 215 + bob + defeated * 160
    const scale = 1 - Math.min(defeated, 1) * 0.5
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(scale, scale)
    ctx.globalAlpha = Math.max(0, 1 - defeated)
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,.3)'
    ctx.beginPath()
    ctx.ellipse(0, 175 - bob, 90, 16, 0, 0, Math.PI * 2)
    ctx.fill()
    // Body
    ctx.fillStyle = flash > 0 ? '#ffffff' : colors.body
    ctx.beginPath()
    ctx.ellipse(0, 20, 110, 120, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = colors.dark
    ctx.beginPath()
    ctx.ellipse(0, 80, 70, 50, 0, 0, Math.PI)
    ctx.fill()
    // Horns / head piece per kind
    ctx.fillStyle = colors.accent
    if (kind === 'oni' || kind === 'tengu') {
      for (const side of [-1, 1]) {
        ctx.beginPath()
        ctx.moveTo(side * 45, -80)
        ctx.lineTo(side * 75, -150)
        ctx.lineTo(side * 85, -75)
        ctx.closePath()
        ctx.fill()
      }
    } else if (kind === 'kappa') {
      ctx.beginPath()
      ctx.ellipse(0, -95, 55, 16, 0, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.globalAlpha *= 0.7
      ctx.beginPath()
      ctx.arc(0, -40, 130, Math.PI, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = Math.max(0, 1 - defeated)
    }
    // Eyes
    const angry = hp <= maxHp / 3
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.ellipse(side * 38, -10, 22, 18, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#1a1033'
      ctx.beginPath()
      ctx.arc(side * 38 + Math.sin(time) * 4, -6, 9, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#1a1033'
      ctx.lineWidth = 6
      ctx.beginPath()
      ctx.moveTo(side * 62, angry ? -42 : -36)
      ctx.lineTo(side * 18, angry ? -28 : -36)
      ctx.stroke()
    }
    // Mouth with fangs
    ctx.fillStyle = '#1a1033'
    ctx.beginPath()
    ctx.ellipse(0, 45, 42, angry ? 22 : 14, 0, 0, Math.PI)
    ctx.fill()
    ctx.fillStyle = '#fff'
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(side * 26, 45)
      ctx.lineTo(side * 18, 62)
      ctx.lineTo(side * 10, 45)
      ctx.fill()
    }
    ctx.restore()
    ctx.globalAlpha = 1
  }

  function drawHud() {
    // Boss health bar
    const barX = 430, barY = 28, barW = 360
    ctx.fillStyle = 'rgba(0,0,0,.45)'
    ctx.fillRect(barX - 4, barY - 4, barW + 8, 26)
    ctx.fillStyle = '#5c1a1a'
    ctx.fillRect(barX, barY, barW, 18)
    ctx.fillStyle = shownHp / maxHp > 0.34 ? '#fa5252' : '#ff922b'
    ctx.fillRect(barX, barY, barW * Math.max(0, shownHp / maxHp), 18)
    ctx.font = '700 13px system-ui, "Segoe UI", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#fff'
    ctx.fillText(`${Math.max(0, hp)}/${maxHp} máu`, barX + barW / 2, barY + 9)
    ctx.textAlign = 'left'
    // Hearts
    for (let i = 0; i < maxHearts; i++) heart(40 + i * 40, 40, i < hearts)
    if (hurtFlash > 0) {
      ctx.fillStyle = `rgba(255,0,0,${hurtFlash * 0.35})`
      ctx.fillRect(0, 0, WIDTH, HEIGHT)
    }
  }

  function heart(x: number, y: number, full: boolean) {
    ctx.save()
    ctx.translate(x, y)
    ctx.fillStyle = full ? '#ff6b6b' : 'rgba(255,255,255,.25)'
    ctx.beginPath()
    ctx.moveTo(0, 10)
    ctx.bezierCurveTo(-22, -6, -10, -22, 0, -10)
    ctx.bezierCurveTo(10, -22, 22, -6, 0, 10)
    ctx.fill()
    ctx.restore()
  }

  function drawSlash() {
    if (!slash) return
    const t = slash.t
    ctx.strokeStyle = `rgba(255,255,255,${1 - t})`
    ctx.lineWidth = 10 * (1 - t) + 2
    ctx.beginPath()
    ctx.moveTo(480 + t * 40, 90)
    ctx.lineTo(720 + t * 40, 330)
    ctx.stroke()
  }

  const stop = startLoop((dt, time) => {
    shownHp += (hp - shownHp) * Math.min(1, dt * 6)
    shake = Math.max(0, shake - dt * 2)
    flash = Math.max(0, flash - dt * 4)
    hurtFlash = Math.max(0, hurtFlash - dt * 2)
    if (defeated > 0) defeated += dt * 0.8
    if (slash) {
      slash.t += dt * 3
      if (slash.t >= 1) slash = null
    }
    particles = updateParticles(particles, dt)
    drawBackground(time)
    drawBoss(time)
    drawSlash()
    drawParticles(ctx, particles)
    drawHud()
    if (defeated > 0.6) {
      ctx.font = '800 44px system-ui, "Segoe UI", sans-serif'
      ctx.textAlign = 'center'
      ctx.fillStyle = '#ffd43b'
      ctx.fillText('撃破！ BOSS ĐÃ BỊ HẠ!', WIDTH / 2, 230)
      ctx.textAlign = 'left'
    }
  })

  return {
    setHp(value, max) {
      hp = value
      maxHp = Math.max(1, max)
      if (shownHp > maxHp || shownHp === 1) shownHp = value
    },
    setHearts(value, max) {
      hearts = value
      maxHearts = max
    },
    strike() {
      slash = { t: 0 }
      shake = 1
      flash = 1
      burst(particles, 600, 200, colors.accent, 26, 320)
      burst(particles, 600, 200, '#ffffff', 12, 260)
    },
    hurt() {
      hurtFlash = 1
      burst(particles, 60, 40, '#ff6b6b', 14, 160)
    },
    defeat() {
      if (defeated === 0) defeated = 0.01
      for (let i = 0; i < 4; i++) burst(particles, 520 + i * 50, 180 + i * 20, i % 2 ? '#ffd43b' : colors.body, 30, 380)
    },
    destroy() {
      stop()
    },
  }
}
