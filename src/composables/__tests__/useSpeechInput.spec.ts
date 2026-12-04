import { afterEach, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { h } from 'vue'
import { speechInputError, useSpeechInput } from '../useSpeechInput'

class FakeRecognition {
  static last: FakeRecognition | null = null
  lang = ''
  interimResults = false
  continuous = true
  maxAlternatives = 0
  onresult: ((event: unknown) => void) | null = null
  onerror: ((event: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  start = vi.fn()
  stop = vi.fn(() => this.onend?.())
  abort = vi.fn()
  constructor() { FakeRecognition.last = this }
}

function result(text: string, isFinal: boolean) {
  return Object.assign([{ transcript: text }], { isFinal })
}

let wrapper: ReturnType<typeof mount> | undefined
afterEach(() => { wrapper?.unmount(); wrapper = undefined; vi.unstubAllGlobals(); FakeRecognition.last = null })

function setup() {
  let input!: ReturnType<typeof useSpeechInput>
  wrapper = mount({ setup() { input = useSpeechInput(); return () => h('div') } })
  return input
}

it('turns Japanese speech into text and shows words still being recognised', () => {
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
  const input = setup()
  const heard: string[] = []
  expect(input.supported).toBe(true)
  input.start((text) => heard.push(text))
  const recognition = FakeRecognition.last!
  expect(recognition.lang).toBe('ja-JP')
  expect(recognition.interimResults).toBe(true)
  expect(input.listening.value).toBe(true)

  recognition.onresult!({ resultIndex: 0, results: [result('駅は', false)] })
  expect(input.interim.value).toBe('駅は')
  recognition.onresult!({ resultIndex: 0, results: [result(' 駅はどこですか ', true)] })
  expect(heard).toEqual(['駅はどこですか'])

  input.stop()
  expect(input.listening.value).toBe(false)
  expect(input.interim.value).toBe('')
})

it('explains a blocked microphone in Vietnamese', () => {
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
  const input = setup()
  input.start(() => {})
  FakeRecognition.last!.onerror!({ error: 'not-allowed' })
  expect(input.error.value).toContain('cho phép micro')
  expect(speechInputError('aborted')).toBe('')
})

it('says so when the browser cannot recognise speech', () => {
  const input = setup()
  expect(input.supported).toBe(false)
  input.start(() => {})
  expect(input.error.value).toContain('chưa hỗ trợ')
})
