import { describe, expect, it } from 'vitest'
import { normalizeUsername, usernameFromEmail, validUsername } from '../usernamePolicy'

describe('usernamePolicy', () => {
  it('suggests the part before @', () => {
    expect(usernameFromEmail('Thang.Nguyen@gmail.com')).toBe('thang.nguyen')
    expect(usernameFromEmail('thang+test@gmail.com')).toBe('thangtest')
    expect(usernameFromEmail('.a..b.@x.com')).toBe('a.b')
    expect(usernameFromEmail('thang')).toBe('thang')
  })

  it('validates like the backend', () => {
    expect(validUsername('thang.nguyen99')).toBe(true)
    for (const bad of ['ab', '.thang', 'thang.', 'th..ang', 'Thang', 'thang@x', 'thang_1', 'a'.repeat(31)]) {
      expect(validUsername(bad)).toBe(false)
    }
    expect(normalizeUsername('  Thang ')).toBe('thang')
  })
})
