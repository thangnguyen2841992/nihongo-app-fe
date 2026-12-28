import { onMounted, onBeforeUnmount, ref } from 'vue'
import { gatewayUrl } from '@/api/authApi'

export function japaneseSpeechText(html: string) {
  const content = document.createElement('template')
  content.innerHTML = html
  content.content.querySelectorAll('rt, rp').forEach(annotation => annotation.remove())
  return (content.content.textContent ?? '').replace(/\s+/g, ' ').trim()
}

export function selectJapaneseVoice(voices: SpeechSynthesisVoice[]) {
  const japanese = voices.filter(voice => /^ja(?:[-_]|$)/i.test(voice.lang))
  return japanese.find(voice => /^ja[-_]JP$/i.test(voice.lang) && /Google/i.test(voice.name))
    ?? japanese.find(voice => /^ja[-_]JP$/i.test(voice.lang) && voice.default)
    ?? japanese.find(voice => /^ja[-_]JP$/i.test(voice.lang))
    ?? japanese[0]
}

export function useJapaneseSpeech() {
  const speechError = ref('')
  const speechProvider = ref<'voicevox' | 'browser' | null>(null)
  /** True while a sentence is being played (either provider). */
  const speaking = ref(false)
  let voices: SpeechSynthesisVoice[] = []
  let version = 0
  let request: AbortController | null = null
  let audio: HTMLAudioElement | null = null
  let audioUrl: string | null = null
  const supported = () => 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'
  const refreshVoices = () => { if (supported()) voices = window.speechSynthesis.getVoices() }

  const stopSpeaking = () => {
    ++version
    request?.abort()
    request = null
    audio?.pause()
    audio = null
    if (audioUrl) URL.revokeObjectURL(audioUrl)
    audioUrl = null
    speechProvider.value = null
    speaking.value = false
    if (supported()) window.speechSynthesis.cancel()
  }

  const speakJapanese = (text: string, rate = 0.9) => {
    stopSpeaking()
    speechError.value = ''
    if (!text.trim()) return
    if (!supported()) {
      speechError.value = 'Trình duyệt này chưa hỗ trợ đọc văn bản. Hãy thử Chrome hoặc Edge.'
      return
    }
    refreshVoices()
    const voice = selectJapaneseVoice(voices)
    if (!voice) {
      speechError.value = 'Thiết bị chưa có giọng đọc tiếng Nhật. Hãy cài giọng tiếng Nhật trong cài đặt hệ thống rồi thử lại.'
      return
    }
    const current = version
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = voice
    utterance.lang = voice.lang
    utterance.rate = rate
    utterance.pitch = 1
    utterance.onerror = event => {
      if (current === version) speaking.value = false
      if (current === version && event.error !== 'canceled' && event.error !== 'interrupted') {
        speechError.value = 'Không phát được âm thanh. Vui lòng bấm nghe lại.'
      }
    }
    utterance.onend = () => {
      if (current === version) speaking.value = false
    }
    window.speechSynthesis.speak(utterance)
    speechProvider.value = 'browser'
    speaking.value = true
  }

  const speakExample = (exampleId: number, grammarId: number, text: string, rate = 1) =>
    speakAudio(`/api/staff/grammars/${grammarId}/examples/${exampleId}/speech`, text, rate)

  /** Plays server audio (VOICEVOX) of the text; falls back to the browser's Japanese voice when it is unavailable. */
  const speakAudio = async (path: string, text: string, rate = 1) => {
    if (text.trim()) await playAudio(path, text, rate)
    else stopSpeaking()
  }

  /**
   * Plays server audio whose text the page must not know (a listening test). While VOICEVOX is unavailable the server
   * answers with the text itself, for the browser's voice.
   */
  const speakHidden = (path: string) => playAudio(path, null, 1)

  const playAudio = async (path: string, text: string | null, rate: number) => {
    stopSpeaking()
    speechError.value = ''
    const fallback = (line: string | null) => {
      if (line !== null) return speakJapanese(line, rate)
      stopSpeaking()
      speechError.value = 'Không phát được âm thanh. Vui lòng bấm nghe lại.'
    }
    const current = version
    request = new AbortController()
    speaking.value = true
    try {
      const response = await gatewayUrl.get<Blob>(path, {
        responseType: 'blob', signal: request.signal, timeout: 45000,
      })
      if (current !== version) return
      request = null
      if (text === null && response.data.type.includes('json')) {
        const line = String(JSON.parse(await response.data.text()).text)
        if (current === version) fallback(line)
        return
      }
      audioUrl = URL.createObjectURL(response.data)
      audio = new Audio(audioUrl)
      audio.playbackRate = rate
      audio.onended = () => {
        if (current === version) stopSpeaking()
      }
      audio.onerror = () => {
        if (current === version) fallback(text)
      }
      await audio.play()
      if (current === version) speechProvider.value = 'voicevox'
    } catch {
      if (current !== version) return
      request = null
      // The local VOICEVOX engine is optional; keep pronunciation available offline.
      fallback(text)
    }
  }

  onMounted(() => {
    refreshVoices()
    if (supported()) window.speechSynthesis.addEventListener('voiceschanged', refreshVoices)
  })
  onBeforeUnmount(() => {
    stopSpeaking()
    if (supported()) window.speechSynthesis.removeEventListener('voiceschanged', refreshVoices)
  })
  return { speechError, speechProvider, speaking, speakJapanese, speakExample, speakAudio, speakHidden, stopSpeaking }
}
