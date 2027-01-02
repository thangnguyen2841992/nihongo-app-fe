import { expect, it } from 'vitest'
import { TRIAL_ROUTES } from '@/api/cultivation'
import router from '@/router'

it.each(Object.values(TRIAL_ROUTES))('has a page for the test "%s"', (type) => {
  expect(router.resolve(`/user/cultivation/trial/${type}`).name).toBe('trial')
})
