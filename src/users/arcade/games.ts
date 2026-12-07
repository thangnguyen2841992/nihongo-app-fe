import type { GameFactory } from './engine'
import { createMountainClimb } from './mountainClimb'
import { createRacing } from './racing'
import { createZombieShooter } from './zombieShooter'

export type ArcadeGameId = 'zombie' | 'racing' | 'climb'

export interface ArcadeGameInfo {
  id: ArcadeGameId
  title: string
  icon: string
  intro: string
  /** How a right / wrong answer changes the game, for the start screen. */
  rules: string[]
  /** Keys besides 1–4, or null. */
  controls: string | null
  create: GameFactory
}

export const ARCADE_GAMES: Record<ArcadeGameId, ArcadeGameInfo> = {
  zombie: {
    id: 'zombie',
    title: 'Bắn zombie',
    icon: 'bi-crosshair',
    intro: 'Zombie kéo tới từng đợt, súng tự bắn. Trả lời đúng để nâng cấp súng và giữ vững chiến tuyến.',
    rules: [
      'Đúng: súng mạnh hơn (súng lục → tiểu liên → súng săn → súng trường → súng máy → laser).',
      'Đúng 3 câu liên tiếp: bắn liên thanh gấp đôi trong 6 giây.',
      'Sai hoặc hết giờ: súng bị hạ một cấp (hoặc mất sát thương cộng thêm), ở cấp thấp nhất thì thêm zombie kéo tới.',
    ],
    controls: null,
    create: createZombieShooter,
  },
  racing: {
    id: 'racing',
    title: 'Đua xe',
    icon: 'bi-car-front',
    intro: 'Đua 10 km với Kenji, Yuki và Sakura. Trả lời đúng để nâng cấp xe và bứt tốc về nhất.',
    rules: [
      'Đúng: xe xịn và nhanh hơn (xe cà tàng → … → siêu xe → F1 → xe tên lửa) kèm nitro.',
      'Sai hoặc hết giờ: xe chết máy, giảm tốc và tụt một cấp.',
      'Tránh xe chạy chậm trên đường, va chạm sẽ mất tốc độ.',
    ],
    controls: '↑ ↓ để chuyển làn (hoặc chạm nửa trên / dưới khung game)',
    create: createRacing,
  },
  climb: {
    id: 'climb',
    title: 'Leo núi Phú Sĩ',
    icon: 'bi-flag',
    intro: 'Chinh phục đỉnh Phú Sĩ 3776 m. Mỗi câu trả lời đúng giúp bạn leo cao thêm.',
    rules: [
      'Đúng: leo thêm 110 m, trả lời đúng liên tiếp leo được xa hơn (tối đa 235 m) và hồi sức bền.',
      'Sai hoặc hết giờ: trượt chân xuống 70 m và mất 20 sức bền.',
      'Sức bền giảm dần theo thời gian. Hết sức bền là thua.',
    ],
    controls: '← → để né đá rơi (hoặc chạm nửa trái / phải khung game)',
    create: createMountainClimb,
  },
}
