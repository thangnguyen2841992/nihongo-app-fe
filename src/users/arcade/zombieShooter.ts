/**
 * Bắn zombie: zombies walk in from the right in ever stronger waves; the gun fires by itself.
 * Each right answer upgrades the gun (súng lục → … → súng laser), three in a row add a short rapid-fire frenzy;
 * a wrong answer drops the gun one level. The game ends when the zombies wear the player's health down.
 */
import {
  type ArcadeGame, type Banner, type GameFactory, type Particle, HEIGHT, WIDTH, burst, clamp, drawBanner,
  drawParticles, label, rand, roundRect, setupCanvas, startLoop, updateParticles,
} from './engine'

interface Gun { name: string; damage: number; perSecond: number; pellets: number; spread: number; pierce: number; color: string; length: number }
export const GUNS: Gun[] = [
  { name: 'Súng lục', damage: 1, perSecond: 2, pellets: 1, spread: 0.02, pierce: 1, color: '#ffd84d', length: 18 },
  { name: 'Súng tiểu liên', damage: 1, perSecond: 6, pellets: 1, spread: 0.06, pierce: 1, color: '#ffd84d', length: 26 },
  { name: 'Súng săn', damage: 1.2, perSecond: 2.5, pellets: 5, spread: 0.18, pierce: 1, color: '#ffb347', length: 30 },
  { name: 'Súng trường', damage: 3.5, perSecond: 4, pellets: 1, spread: 0.01, pierce: 3, color: '#9fe8ff', length: 38 },
  { name: 'Súng máy', damage: 2, perSecond: 12, pellets: 2, spread: 0.08, pierce: 2, color: '#ff7a59', length: 42 },
  { name: 'Súng laser', damage: 4, perSecond: 10, pellets: 3, spread: 0.1, pierce: 6, color: '#7cf7ff', length: 46 },
]

interface Zombie { x: number; y: number; hp: number; max: number; speed: number; size: number; kind: 'walker' | 'runner' | 'tank'; phase: number; hit: number }
interface Bullet { x: number; y: number; vx: number; vy: number; damage: number; pierce: number; color: string; hits: Set<Zombie> }

const GROUND = HEIGHT - 70
const PLAYER_X = 92

export const createZombieShooter: GameFactory = (canvas, hooks): ArcadeGame => {
  const ctx = setupCanvas(canvas)
  let gunLevel = 0
  let bestGun = 0
  let bonusDamage = 0 // past the best gun, each right answer adds damage
  let frenzy = 0 // seconds of double fire rate
  let health = 100
  let kills = 0
  let wave = 1
  let waveTime = 0
  let spawnIn = 1
  let cooldown = 0
  let elapsed = 0
  let flash = 0
  let hurt = 0
  let over = false
  let banner: Banner | null = null
  let zombies: Zombie[] = []
  let bullets: Bullet[] = []
  let particles: Particle[] = []
  let stop = () => {}
  const stars = Array.from({ length: 60 }, () => ({ x: rand(0, WIDTH), y: rand(0, GROUND - 120), r: rand(0.5, 1.8) }))
  const graves = Array.from({ length: 7 }, (_, i) => ({ x: 180 + i * 120 + rand(-30, 30), h: rand(30, 50) }))

  function spawn() {
    const roll = Math.random()
    const kind: Zombie['kind'] = wave >= 3 && roll < 0.15 ? 'tank' : wave >= 2 && roll < 0.4 ? 'runner' : 'walker'
    const base = 3 + wave * 1.6
    const hp = kind === 'tank' ? base * 4 : kind === 'runner' ? base * 0.6 : base
    zombies.push({
      x: WIDTH + 30,
      y: GROUND - rand(0, 24),
      hp,
      max: hp,
      speed: (kind === 'runner' ? 95 : kind === 'tank' ? 28 : 45) + wave * 3 + rand(-5, 5),
      size: kind === 'tank' ? 1.45 : kind === 'runner' ? 0.9 : 1,
      kind,
      phase: rand(0, 6),
      hit: 0,
    })
  }

  function fire() {
    const gun = GUNS[gunLevel]!
    const target = zombies.filter((z) => z.x < WIDTH + 10).sort((a, b) => a.x - b.x)[0]
    const sx = PLAYER_X + 18 + gun.length
    const sy = GROUND - 44
    const aim = target ? Math.atan2(target.y - 40 * target.size - sy, target.x - sx) : 0
    for (let i = 0; i < gun.pellets; i++) {
      const angle = aim + (gun.pellets > 1 ? (i / (gun.pellets - 1) - 0.5) * gun.spread * 2 : 0) + rand(-gun.spread, gun.spread) / 2
      bullets.push({
        x: sx, y: sy, vx: Math.cos(angle) * 900, vy: Math.sin(angle) * 900,
        damage: gun.damage + bonusDamage, pierce: gun.pierce, color: gun.color, hits: new Set(),
      })
    }
    flash = 0.06
  }

  function update(dt: number) {
    elapsed += dt
    waveTime += dt
    if (waveTime > 25) {
      wave++
      waveTime = 0
      banner = { text: `🧟 ĐỢT ${wave}`, color: '#b6ff8a', life: 1.6 }
    }
    spawnIn -= dt
    if (spawnIn <= 0) {
      spawn()
      if (wave >= 4 && Math.random() < 0.3) spawn()
      spawnIn = Math.max(0.45, 2.3 - wave * 0.18) * rand(0.7, 1.3)
    }
    frenzy = Math.max(0, frenzy - dt)
    cooldown -= dt
    if (cooldown <= 0 && zombies.length) {
      fire()
      cooldown = 1 / (GUNS[gunLevel]!.perSecond * (frenzy > 0 ? 2 : 1))
    }
    flash = Math.max(0, flash - dt)
    hurt = Math.max(0, hurt - dt)

    for (const b of bullets) {
      b.x += b.vx * dt
      b.y += b.vy * dt
      for (const z of zombies) {
        if (b.pierce <= 0 || b.hits.has(z) || z.hp <= 0) continue
        const top = z.y - 70 * z.size
        if (b.x > z.x - 16 * z.size && b.x < z.x + 16 * z.size && b.y > top && b.y < z.y) {
          b.hits.add(z)
          b.pierce--
          z.hp -= b.damage
          z.hit = 0.1
          z.x += 6 / z.size
          burst(particles, b.x, b.y, '#7bd65a', 4, 150)
          if (z.hp <= 0) {
            kills++
            burst(particles, z.x, z.y - 35 * z.size, '#5aa843', 18, 260)
          }
        }
      }
    }
    bullets = bullets.filter((b) => b.pierce > 0 && b.x < WIDTH + 40 && b.y > -40 && b.y < HEIGHT + 40)
    zombies = zombies.filter((z) => z.hp > 0)

    for (const z of zombies) {
      z.phase += dt * (z.kind === 'runner' ? 12 : 6)
      z.hit = Math.max(0, z.hit - dt)
      if (z.x > PLAYER_X + 40) z.x -= z.speed * dt
      else {
        health -= (z.kind === 'tank' ? 22 : 9) * dt
        hurt = 0.15
      }
    }
    particles = updateParticles(particles, dt)
    if (banner) banner.life -= dt
    if (health <= 0 && !over) {
      over = true
      health = 0
      hooks.end({
        won: false,
        title: `Bạn đã trụ được ${wave} đợt zombie!`,
        score: kills * 10 + (wave - 1) * 50,
        lines: [`Hạ gục ${kills} zombie`, `Súng mạnh nhất: ${GUNS[bestGun]!.name}`, `Thời gian: ${Math.round(elapsed)} giây`],
      })
    }
  }

  function drawZombie(z: Zombie) {
    const s = z.size
    const swing = Math.sin(z.phase) * 7
    ctx.save()
    ctx.translate(z.x, z.y)
    ctx.scale(s, s)
    ctx.strokeStyle = '#3c5a2e'
    ctx.lineWidth = 7
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(-4, -26); ctx.lineTo(-4 + swing, 0)
    ctx.moveTo(6, -26); ctx.lineTo(6 - swing, 0)
    ctx.stroke()
    ctx.fillStyle = z.hit > 0 ? '#ffffff' : z.kind === 'tank' ? '#6b4e8a' : z.kind === 'runner' ? '#8a5a3c' : '#4a6d8c'
    roundRect(ctx, -12, -54, 26, 32, 6)
    ctx.fill()
    ctx.strokeStyle = z.hit > 0 ? '#ffffff' : '#7fb069'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.moveTo(-6, -46); ctx.lineTo(-30, -44 + swing / 3)
    ctx.moveTo(4, -42); ctx.lineTo(-26, -36 - swing / 3)
    ctx.stroke()
    ctx.fillStyle = z.hit > 0 ? '#ffffff' : '#8bc34a'
    ctx.beginPath(); ctx.arc(0, -64, 12, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#d32f2f'
    ctx.beginPath(); ctx.arc(-5, -66, 2.6, 0, Math.PI * 2); ctx.arc(3, -66, 2.6, 0, Math.PI * 2); ctx.fill()
    ctx.restore()
    if (z.hp < z.max) {
      ctx.fillStyle = 'rgba(0,0,0,.5)'
      ctx.fillRect(z.x - 18, z.y - 90 * s, 36, 5)
      ctx.fillStyle = '#ff5252'
      ctx.fillRect(z.x - 18, z.y - 90 * s, 36 * (z.hp / z.max), 5)
    }
  }

  function drawPlayer() {
    const gun = GUNS[gunLevel]!
    const x = PLAYER_X
    const y = GROUND
    if (hurt > 0) ctx.globalAlpha = 0.6
    ctx.strokeStyle = '#263238'
    ctx.lineWidth = 8
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x - 6, y - 26); ctx.lineTo(x - 10, y)
    ctx.moveTo(x + 6, y - 26); ctx.lineTo(x + 10, y)
    ctx.stroke()
    ctx.fillStyle = '#4e6e3a'
    roundRect(ctx, x - 14, y - 60, 28, 38, 7)
    ctx.fill()
    ctx.fillStyle = '#f2c79b'
    ctx.beginPath(); ctx.arc(x, y - 72, 12, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#33502a'
    ctx.beginPath(); ctx.arc(x, y - 76, 13, Math.PI, 0); ctx.fill()
    ctx.fillRect(x - 13, y - 77, 26, 4)
    // gun: longer and brighter at higher levels
    ctx.fillStyle = '#37474f'
    ctx.fillRect(x + 4, y - 50, 18 + gun.length, 9)
    ctx.fillStyle = gun.color
    ctx.fillRect(x + 10, y - 47, gun.length, 3)
    if (gunLevel >= 2) { ctx.fillStyle = '#263238'; ctx.fillRect(x + 12, y - 41, 8, 12) }
    if (gunLevel >= 4) { ctx.fillStyle = '#546e7a'; ctx.fillRect(x + 20 + gun.length - 10, y - 55, 8, 5) }
    if (flash > 0) {
      ctx.fillStyle = gun.color
      ctx.beginPath(); ctx.arc(x + 24 + gun.length, y - 45, 9 + gunLevel, 0, Math.PI * 2); ctx.fill()
    }
    ctx.globalAlpha = 1
    if (frenzy > 0) {
      ctx.strokeStyle = `rgba(255, 120, 60, ${0.4 + 0.3 * Math.sin(elapsed * 20)})`
      ctx.lineWidth = 4
      ctx.beginPath(); ctx.arc(x, y - 40, 50, 0, Math.PI * 2); ctx.stroke()
    }
  }

  function draw() {
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND)
    sky.addColorStop(0, '#0d1b2a')
    sky.addColorStop(1, '#3a2f5b')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
    ctx.fillStyle = '#fff'
    for (const s of stars) { ctx.globalAlpha = 0.5 + 0.5 * Math.sin(elapsed * 2 + s.x); ctx.fillRect(s.x, s.y, s.r, s.r) }
    ctx.globalAlpha = 1
    ctx.fillStyle = '#f6f1c7'
    ctx.beginPath(); ctx.arc(820, 70, 34, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#3a2f5b'
    ctx.beginPath(); ctx.arc(806, 62, 30, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#2a2140'
    for (const g of graves) { roundRect(ctx, g.x, GROUND - g.h, 26, g.h + 4, 10); ctx.fill() }
    ctx.fillStyle = '#2e3b24'
    ctx.fillRect(0, GROUND, WIDTH, HEIGHT - GROUND)
    ctx.fillStyle = '#3d4f2f'
    ctx.fillRect(0, GROUND, WIDTH, 6)
    // barricade the zombies must break through
    ctx.fillStyle = '#6d4c41'
    for (let i = 0; i < 3; i++) ctx.fillRect(PLAYER_X + 34, GROUND - 20 - i * 18, 10, 16)

    for (const z of zombies.slice().sort((a, b) => a.y - b.y)) drawZombie(z)
    drawPlayer()
    for (const b of bullets) {
      ctx.strokeStyle = b.color
      ctx.lineWidth = gunLevel >= 5 ? 4 : 2.5
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * 0.02, b.y - b.vy * 0.02); ctx.stroke()
    }
    drawParticles(ctx, particles)
    if (hurt > 0) { ctx.fillStyle = 'rgba(255, 0, 0, .12)'; ctx.fillRect(0, 0, WIDTH, HEIGHT) }

    // HUD
    ctx.fillStyle = 'rgba(0,0,0,.5)'
    roundRect(ctx, 16, 14, 204, 18, 9); ctx.fill()
    ctx.fillStyle = health > 50 ? '#4caf50' : health > 25 ? '#ffc107' : '#f44336'
    roundRect(ctx, 18, 16, 200 * clamp(health / 100, 0, 1), 14, 7); ctx.fill()
    label(ctx, `🔫 ${GUNS[gunLevel]!.name}${bonusDamage ? ` +${bonusDamage}` : ''}${frenzy > 0 ? ' 🔥' : ''}`, 16, 54)
    label(ctx, `Đợt ${wave}`, WIDTH / 2, 26, 'center')
    label(ctx, `🧟 ${kills}`, WIDTH - 16, 26, 'right')
    drawBanner(ctx, banner, 110)
  }

  return {
    start() {
      stop = startLoop((dt) => {
        if (!over) update(dt)
        draw()
      })
    },
    destroy() { stop() },
    reward(streak) {
      let message: string
      if (gunLevel < GUNS.length - 1) {
        gunLevel++
        bestGun = Math.max(bestGun, gunLevel)
        message = `Nâng cấp: ${GUNS[gunLevel]!.name}!`
      } else {
        bonusDamage++
        message = `Sát thương +${bonusDamage}!`
      }
      if (streak > 0 && streak % 3 === 0) {
        frenzy = 6
        message += ' 🔥 Bắn liên thanh 6 giây!'
      }
      health = Math.min(100, health + 4)
      banner = { text: `⬆ ${GUNS[gunLevel]!.name.toUpperCase()}`, color: '#ffe66d', life: 1.2 }
      return message
    },
    penalty(timedOut) {
      frenzy = 0
      if (bonusDamage > 0) {
        bonusDamage--
        banner = { text: '⬇ SÁT THƯƠNG −1', color: '#ff8a80', life: 1.2 }
        return `${timedOut ? 'Hết giờ!' : 'Sai rồi!'} Sát thương giảm còn +${bonusDamage}.`
      }
      const before = gunLevel
      gunLevel = Math.max(0, gunLevel - 1)
      if (before === gunLevel) {
        for (let i = 0; i < 2; i++) spawn()
        banner = { text: '🧟 ZOMBIE KÉO TỚI!', color: '#ff8a80', life: 1.2 }
        return `${timedOut ? 'Hết giờ!' : 'Sai rồi!'} Thêm zombie xuất hiện.`
      }
      banner = { text: `⬇ ${GUNS[gunLevel]!.name.toUpperCase()}`, color: '#ff8a80', life: 1.2 }
      return `${timedOut ? 'Hết giờ!' : 'Sai rồi!'} Súng bị hạ xuống ${GUNS[gunLevel]!.name}.`
    },
  }
}

