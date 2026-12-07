/**
 * Đua xe: a 10 km race against three rivals on a three-lane road. Each right answer upgrades the car
 * (xe cà tàng → … → xe tên lửa: higher top speed and acceleration) and fires a short nitro boost;
 * a wrong answer stalls the engine and costs one upgrade. ↑ / ↓ change lanes to avoid the traffic.
 */
import {
  type ArcadeGame, type Banner, type GameFactory, type Particle, HEIGHT, WIDTH, burst, clamp, drawBanner,
  drawParticles, label, rand, randInt, roundRect, setupCanvas, startLoop, steering, updateParticles,
} from './engine'

interface Car { name: string; top: number; accel: number; color: string }
export const CARS: Car[] = [
  { name: 'Xe cà tàng', top: 140, accel: 14, color: '#9e9e9e' },
  { name: 'Xe con', top: 175, accel: 18, color: '#42a5f5' },
  { name: 'Xe thể thao', top: 210, accel: 24, color: '#ef5350' },
  { name: 'Siêu xe', top: 245, accel: 30, color: '#ffca28' },
  { name: 'Xe đua F1', top: 285, accel: 38, color: '#ab47bc' },
  { name: 'Xe tên lửa', top: 330, accel: 48, color: '#00e5ff' },
]
export const RACE_METERS = 10000

interface Rival { name: string; color: string; lane: number; cruise: number; speed: number; distance: number; finishedAt: number | null }
interface Traffic { lane: number; distance: number; speed: number; color: string }

const ROAD_TOP = 170
const LANE_H = 86
const PLAYER_X = 210
const PX_PER_M = 3.2
const laneY = (lane: number) => ROAD_TOP + LANE_H * lane + LANE_H / 2
const kmh = (ms: number) => ms * 3.6

export const createRacing: GameFactory = (canvas, hooks): ArcadeGame => {
  const ctx = setupCanvas(canvas)
  let tier = 0
  let speed = 0 // m/s
  let distance = 0
  let lane = 1
  let y = laneY(1)
  let boost = 0
  let stall = 0
  let crashGuard = 0
  let elapsed = 0
  let countdown = 3
  let crashes = 0
  let topReached = 0
  let over = false
  let banner: Banner | null = { text: '3', color: '#fff', life: 1 }
  let traffic: Traffic[] = []
  let particles: Particle[] = []
  let trafficIn = 2
  const rivals: Rival[] = [
    { name: 'Kenji', color: '#66bb6a', lane: 0, cruise: 185, speed: 0, distance: 0, finishedAt: null },
    { name: 'Yuki', color: '#ff7043', lane: 2, cruise: 212, speed: 0, distance: 0, finishedAt: null },
    { name: 'Sakura', color: '#ec407a', lane: 1, cruise: 238, speed: 0, distance: 0, finishedAt: null },
  ]
  const hills = Array.from({ length: 8 }, (_, i) => ({ x: i * 180, h: rand(40, 90) }))
  const trees = Array.from({ length: 14 }, (_, i) => ({ x: i * 80 + rand(0, 40), s: rand(0.8, 1.2) }))
  let stop = () => {}
  const unsteer = steering(canvas, 'vertical', () => { lane = Math.max(0, lane - 1) }, () => { lane = Math.min(2, lane + 1) })

  const topSpeed = () => (CARS[tier]!.top * (boost > 0 ? 1.25 : 1)) / 3.6
  const position = () => 1 + rivals.filter((r) => r.distance > distance).length

  function update(dt: number) {
    if (countdown > 0) {
      const before = Math.ceil(countdown)
      countdown -= dt
      const now = Math.ceil(countdown)
      if (now !== before) banner = now > 0 ? { text: String(now), color: '#fff', life: 1 } : { text: 'XUẤT PHÁT!', color: '#ffe66d', life: 1.2 }
      if (banner) banner.life -= dt
      return
    }
    elapsed += dt
    boost = Math.max(0, boost - dt)
    stall = Math.max(0, stall - dt)
    crashGuard = Math.max(0, crashGuard - dt)
    const accel = (CARS[tier]!.accel * (boost > 0 ? 1.8 : 1)) / 3.6 * 3
    if (stall > 0) speed = Math.max(speed - 30 * dt, 12)
    else if (speed < topSpeed()) speed = Math.min(topSpeed(), speed + accel * dt)
    else speed = Math.max(topSpeed(), speed - 20 * dt)
    topReached = Math.max(topReached, kmh(speed))
    distance += speed * dt
    y += (laneY(lane) - y) * Math.min(1, dt * 10)

    for (const r of rivals) {
      const target = (r.cruise + Math.sin(elapsed * 0.7 + r.cruise) * 12) / 3.6
      r.speed = Math.min(target, r.speed + 9 * dt)
      r.distance += r.speed * dt
      if (r.distance >= RACE_METERS && r.finishedAt === null) r.finishedAt = elapsed
    }

    trafficIn -= dt
    if (trafficIn <= 0 && distance < RACE_METERS - 300) {
      const free = [0, 1, 2].filter((l) => !traffic.some((t) => t.lane === l && t.distance > distance + 250))
      if (free.length > 1) {
        traffic.push({ lane: free[randInt(0, free.length - 1)]!, distance: distance + (WIDTH - PLAYER_X) / PX_PER_M + 40, speed: rand(22, 32), color: ['#90a4ae', '#a1887f', '#fff176', '#80cbc4'][randInt(0, 3)]! })
      }
      trafficIn = rand(1.1, 2.4)
    }
    for (const t of traffic) {
      t.distance += t.speed * dt
      const gap = (t.distance - distance) * PX_PER_M
      if (crashGuard <= 0 && Math.abs(gap) < 70 && Math.abs(laneY(t.lane) - y) < 40) {
        speed *= 0.4
        crashGuard = 1
        crashes++
        burst(particles, PLAYER_X + 40, y, '#ffb74d', 22, 260)
        banner = { text: '💥 VA CHẠM!', color: '#ff8a65', life: 1 }
        t.distance += 20
      }
    }
    traffic = traffic.filter((t) => (t.distance - distance) * PX_PER_M > -200)
    if (boost > 0 && Math.random() < 0.6) particles.push({ x: PLAYER_X - 38, y: y + rand(-6, 6), vx: rand(-260, -160), vy: rand(-20, 20), life: 0.3, max: 0.3, color: Math.random() < 0.5 ? '#ffeb3b' : '#ff7043', size: rand(3, 6) })
    particles = updateParticles(particles, dt, 0)
    if (banner) banner.life -= dt

    if (!over && distance < RACE_METERS && rivals.every((r) => r.finishedAt !== null)) {
      // Everyone else is home: the race ends here rather than leaving a slow car on the road for minutes.
      over = true
      hooks.end({
        won: false,
        title: 'Các đối thủ đã về đích hết. Bạn về hạng 4/4',
        score: Math.round(250 * (distance / RACE_METERS)),
        lines: [`Còn cách đích ${((RACE_METERS - distance) / 1000).toFixed(1)} km`, `Xe cuối cùng: ${CARS[tier]!.name}`, `Tốc độ cao nhất: ${Math.round(topReached)} km/h`, `Va chạm: ${crashes} lần`],
      })
    }
    if (distance >= RACE_METERS && !over) {
      over = true
      const rank = 1 + rivals.filter((r) => r.finishedAt !== null && r.finishedAt < elapsed).length
      const points = [1000, 700, 450, 250][rank - 1] ?? 250
      hooks.end({
        won: rank === 1,
        title: rank === 1 ? '🏆 Bạn về nhất!' : `Bạn về hạng ${rank}/4`,
        score: Math.round(points + Math.max(0, 240 - elapsed) * 3),
        lines: [`Thời gian: ${elapsed.toFixed(1)} giây`, `Xe cuối cùng: ${CARS[tier]!.name}`, `Tốc độ cao nhất: ${Math.round(topReached)} km/h`, `Va chạm: ${crashes} lần`],
      })
    }
  }

  function drawCar(x: number, cy: number, color: string, level: number, scale = 1, ghost = false) {
    ctx.save()
    ctx.translate(x, cy)
    ctx.scale(scale, scale)
    if (ghost) ctx.globalAlpha = 0.55
    ctx.fillStyle = 'rgba(0,0,0,.25)'
    ctx.beginPath(); ctx.ellipse(0, 18, 44, 8, 0, 0, Math.PI * 2); ctx.fill()
    const long = level >= 4 ? 50 : 42
    ctx.fillStyle = color
    roundRect(ctx, -long, -16, long * 2, 30, level >= 3 ? 14 : 8)
    ctx.fill()
    if (level >= 4) { // F1: open cockpit and front wing
      ctx.fillRect(long - 4, -22, 8, 44)
      ctx.fillStyle = '#212121'
      ctx.beginPath(); ctx.ellipse(-2, -1, 12, 9, 0, 0, Math.PI * 2); ctx.fill()
    } else {
      ctx.fillStyle = 'rgba(180, 230, 255, .9)'
      roundRect(ctx, -10, -12, 26, 22, 5)
      ctx.fill()
    }
    if (level >= 2) { ctx.fillStyle = '#263238'; ctx.fillRect(-long - 6, -20, 8, 40) } // spoiler
    if (level >= 3) { ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillRect(-long + 6, -3, long * 2 - 14, 4) } // stripe
    ctx.fillStyle = '#212121'
    for (const wx of [-long + 14, long - 16]) for (const wy of [-18, 14]) { roundRect(ctx, wx - 9, wy - 2, 18, 7, 3); ctx.fill() }
    if (level >= 5) { // rocket engine
      ctx.fillStyle = '#78909c'
      ctx.fillRect(-long - 18, -8, 14, 16)
      ctx.fillStyle = `rgba(255, ${150 + Math.random() * 80}, 0, .9)`
      ctx.beginPath(); ctx.moveTo(-long - 18, -7); ctx.lineTo(-long - 40 - Math.random() * 14, 0); ctx.lineTo(-long - 18, 7); ctx.fill()
    }
    ctx.restore()
  }

  function draw() {
    const sky = ctx.createLinearGradient(0, 0, 0, ROAD_TOP)
    sky.addColorStop(0, '#4fc3f7')
    sky.addColorStop(1, '#e1f5fe')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, WIDTH, ROAD_TOP)
    // Mount Fuji far away
    ctx.fillStyle = '#7986cb'
    ctx.beginPath(); ctx.moveTo(560, ROAD_TOP - 10); ctx.lineTo(700, 40); ctx.lineTo(740, 40); ctx.lineTo(900, ROAD_TOP - 10); ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.beginPath(); ctx.moveTo(670, 75); ctx.lineTo(700, 40); ctx.lineTo(740, 40); ctx.lineTo(772, 75); ctx.lineTo(742, 66); ctx.lineTo(720, 78); ctx.lineTo(698, 66); ctx.fill()
    ctx.fillStyle = '#81c784'
    const hillOff = (distance * 0.3) % 180
    for (const h of hills) {
      const hx = ((h.x - hillOff) % 1440 + 1440) % 1440 - 180
      ctx.beginPath(); ctx.ellipse(hx, ROAD_TOP - 6, 120, h.h, 0, Math.PI, 0); ctx.fill()
    }
    ctx.fillStyle = '#66bb6a'
    ctx.fillRect(0, ROAD_TOP - 14, WIDTH, 14)
    const treeOff = (distance * PX_PER_M * 0.8) % 1120
    for (const t of trees) {
      const tx = ((t.x - treeOff) % 1120 + 1120) % 1120 - 60
      ctx.fillStyle = '#5d4037'; ctx.fillRect(tx - 3, ROAD_TOP - 34 * t.s, 6, 22 * t.s)
      ctx.fillStyle = '#2e7d32'; ctx.beginPath(); ctx.arc(tx, ROAD_TOP - 40 * t.s, 16 * t.s, 0, Math.PI * 2); ctx.fill()
    }
    // road
    ctx.fillStyle = '#455a64'
    ctx.fillRect(0, ROAD_TOP, WIDTH, LANE_H * 3)
    ctx.fillStyle = '#eceff1'
    ctx.fillRect(0, ROAD_TOP, WIDTH, 4)
    ctx.fillRect(0, ROAD_TOP + LANE_H * 3 - 4, WIDTH, 4)
    const dash = (distance * PX_PER_M) % 80
    ctx.fillStyle = 'rgba(255,255,255,.75)'
    for (let l = 1; l < 3; l++) for (let x = -dash; x < WIDTH; x += 80) ctx.fillRect(x, ROAD_TOP + LANE_H * l - 2, 44, 4)
    ctx.fillStyle = '#558b2f'
    ctx.fillRect(0, ROAD_TOP + LANE_H * 3, WIDTH, HEIGHT - ROAD_TOP - LANE_H * 3)
    // finish line
    const finishX = PLAYER_X + (RACE_METERS - distance) * PX_PER_M
    if (finishX < WIDTH + 20 && finishX > -40) {
      for (let r = 0; r < 3 * LANE_H / 12; r++) for (let c = 0; c < 3; c++) {
        ctx.fillStyle = (r + c) % 2 ? '#fff' : '#111'
        ctx.fillRect(finishX + c * 12, ROAD_TOP + r * 12, 12, 12)
      }
    }
    for (const t of traffic) drawCar(PLAYER_X + (t.distance - distance) * PX_PER_M, laneY(t.lane), t.color, 0, 0.9)
    for (const r of rivals) {
      const rx = PLAYER_X + (r.distance - distance) * PX_PER_M
      if (rx < -80 || rx > WIDTH + 80) continue
      drawCar(rx, laneY(r.lane), r.color, 2, 0.85, true)
      label(ctx, r.name, rx, laneY(r.lane) - 34, 'center')
    }
    drawParticles(ctx, particles)
    if (crashGuard <= 0 || Math.floor(crashGuard * 12) % 2 === 0) drawCar(PLAYER_X, y, CARS[tier]!.color, tier)
    if (boost > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,.5)'
      ctx.lineWidth = 2
      for (let i = 0; i < 8; i++) { const ly = rand(ROAD_TOP, ROAD_TOP + LANE_H * 3); const lx = rand(0, WIDTH); ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx - 80, ly); ctx.stroke() }
    }

    // HUD: progress bar with everyone's position
    const barX = 250, barW = 460
    ctx.fillStyle = 'rgba(0,0,0,.45)'
    roundRect(ctx, barX - 10, 12, barW + 20, 24, 12); ctx.fill()
    ctx.fillStyle = '#cfd8dc'
    ctx.fillRect(barX, 23, barW, 3)
    for (const r of rivals) {
      ctx.fillStyle = r.color
      ctx.beginPath(); ctx.arc(barX + barW * clamp(r.distance / RACE_METERS, 0, 1), 24, 6, 0, Math.PI * 2); ctx.fill()
    }
    ctx.fillStyle = CARS[tier]!.color
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 2
    ctx.beginPath(); ctx.arc(barX + barW * clamp(distance / RACE_METERS, 0, 1), 24, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
    ctx.font = '16px system-ui'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText('🏁', barX + barW + 2, 24)
    label(ctx, `Hạng ${position()}/4`, 16, 24)
    label(ctx, `${Math.round(kmh(speed))} km/h${boost > 0 ? ' 🔥' : ''}`, WIDTH - 16, 24, 'right')
    label(ctx, `🚗 ${CARS[tier]!.name}`, 16, 60)
    label(ctx, `Còn ${Math.max(0, (RACE_METERS - distance) / 1000).toFixed(1)} km`, WIDTH - 16, 60, 'right')
    drawBanner(ctx, banner, 110)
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
      boost = 2.5 + Math.min(streak, 5) * 0.5
      stall = 0
      if (tier < CARS.length - 1) {
        tier++
        banner = { text: `⬆ ${CARS[tier]!.name.toUpperCase()}`, color: '#ffe66d', life: 1.2 }
        return `Nâng cấp: ${CARS[tier]!.name} (${CARS[tier]!.top} km/h) + nitro!`
      }
      banner = { text: '🔥 NITRO!', color: '#ffe66d', life: 1 }
      return `Nitro ${boost.toFixed(1)} giây!`
    },
    penalty(timedOut) {
      stall = 1.2
      boost = 0
      speed *= 0.65
      const before = tier
      tier = Math.max(0, tier - 1)
      banner = { text: '⚠ CHẾT MÁY!', color: '#ff8a80', life: 1.1 }
      return `${timedOut ? 'Hết giờ!' : 'Sai rồi!'} Xe chết máy${before !== tier ? `, xuống ${CARS[tier]!.name}` : ''}.`
    },
  }
}
