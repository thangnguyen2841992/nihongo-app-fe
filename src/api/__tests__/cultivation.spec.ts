import { describe, expect, it } from 'vitest'
import { realmHint, realmLabel, type RealmView } from '../cultivation'

const realm = (over: Partial<RealmView> = {}): RealmView => ({ index: 0, name: 'Luyện Khí', fullName: 'Luyện Khí tầng 5', shortName: 'Luyện Khí 5',
  perfected: false, level: 5, cultivation: 420, levelXp: 20, nextLevelXp: 225, ...over })

describe('cultivation helpers', () => {
  it('shows the realm, or the plain level while the server does not send realms', () => {
    expect(realmLabel({ level: 5, realm: realm() })).toBe('Luyện Khí 5')
    expect(realmLabel({ level: 5 })).toBe('Lv 5')
    expect(realmLabel({ level: 5, realm: null })).toBe('Lv 5')
  })

  it('has nothing left to fill in the last realm', () => {
    expect(realmHint({ levelXp: 0, nextLevelXp: 0, realm: realm({ index: 7, nextLevelXp: 0 }) })).toBe('Cảnh giới cao nhất')
  })

  it('says what is needed next', () => {
    expect(realmHint({ levelXp: 20, nextLevelXp: 225, realm: realm() })).toBe('20/225 tu vi để lên tiếp')
    expect(realmHint({ levelXp: 20, nextLevelXp: 225 })).toBe('20/225 XP để lên cấp')
    expect(realmHint({ levelXp: 625, nextLevelXp: 625, realm: realm({ perfected: true }), tribulationReady: true })).toBe('Viên mãn · sẵn sàng độ kiếp')
    expect(realmHint({ levelXp: 625, nextLevelXp: 625, realm: realm({ perfected: true }), tribulationReady: false })).toBe('Viên mãn · mai độ kiếp tiếp')
  })
})
