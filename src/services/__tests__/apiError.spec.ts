import { describe, expect, it } from 'vitest'
import { apiErrorMessage, apiErrorResponse } from '@/services/apiError'

const failure = (status: number, data: unknown) => ({ response: { status, data } })

describe('apiErrorMessage', () => {
  it('uses the server message when present', () => {
    expect(apiErrorMessage(failure(400, { message: 'Số dư không đủ' }), 'fallback')).toBe('Số dư không đủ')
  })

  it('falls back when the message is missing, empty or not text', () => {
    expect(apiErrorMessage(failure(500, {}), 'fallback')).toBe('fallback')
    expect(apiErrorMessage(failure(500, { message: '' }), 'fallback')).toBe('fallback')
    expect(apiErrorMessage(failure(500, { message: 42 }), 'fallback')).toBe('fallback')
    expect(apiErrorMessage(new Error('network'), 'fallback')).toBe('fallback')
    expect(apiErrorMessage(undefined, 'fallback')).toBe('fallback')
  })

  it('accepts a plain-text body only when asked', () => {
    expect(apiErrorMessage(failure(400, 'Email đã tồn tại'), 'fallback')).toBe('fallback')
    expect(apiErrorMessage(failure(400, 'Email đã tồn tại'), 'fallback', true)).toBe('Email đã tồn tại')
  })

  it('exposes the response status', () => {
    expect(apiErrorResponse(failure(401, null))?.status).toBe(401)
    expect(apiErrorResponse('boom')).toBeUndefined()
  })
})
