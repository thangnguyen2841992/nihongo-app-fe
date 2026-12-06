import { onBeforeUnmount, ref } from 'vue'

/** The parts of the Web Speech API recognition used here (TypeScript's DOM types do not include it). */
interface RecognitionAlternative { transcript: string }
interface RecognitionResult { readonly isFinal: boolean; readonly length: number; [index: number]: RecognitionAlternative }
interface RecognitionEvent { readonly resultIndex: number; readonly results: { readonly length: number; [index: number]: RecognitionResult } }
interface RecognitionErrorEvent { readonly error: string }
interface Recognition {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: RecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type RecognitionConstructor = new () => Recognition

function recognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === 'undefined') return null
  const scope = window as unknown as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor }
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null
}

/** Vietnamese message for a recognition error, or '' when there is nothing to tell the learner. */
export function speechInputError(code: string) {
  switch (code) {
    case 'aborted': return ''
    case 'no-speech': return 'Chưa nghe thấy giọng bạn. Bấm mic rồi nói gần micro hơn nhé.'
    case 'audio-capture': return 'Không tìm thấy micro. Hãy kiểm tra micro của máy.'
    case 'not-allowed':
    case 'service-not-allowed': return 'Trình duyệt chưa được phép dùng micro. Hãy bấm biểu tượng ổ khóa trên thanh địa chỉ và cho phép micro.'
    case 'network': return 'Nhận dạng giọng nói cần kết nối mạng. Hãy kiểm tra mạng rồi thử lại.'
    case 'language-not-supported': return 'Trình duyệt này chưa nhận dạng được tiếng Nhật. Hãy thử Chrome hoặc Edge.'
    default: return 'Chưa nhận dạng được giọng nói. Hãy thử lại hoặc gõ câu trả lời.'
  }
}

/**
 * Speech to text with the browser's recognition (Chrome, Edge, Safari). It keeps listening through pauses until the
 * learner presses stop: learners pause mid-sentence, and the browser would otherwise end at the first pause. When the
 * browser ends a session by itself (silence or its own time limit) a new one starts, unless an error ended it.
 * Final text goes to {@code onText}; words still being recognised are in {@code interim}.
 */
export function useSpeechInput(lang = 'ja-JP') {
  const supported = recognitionConstructor() !== null
  const listening = ref(false)
  const interim = ref('')
  const error = ref('')
  let recognition: Recognition | null = null
  /** True while the learner wants the mic on; cleared by stop, abort and errors. */
  let wanted = false
  /** Whether anything was recognised since the learner pressed the mic. */
  let heard = false

  function stop() {
    wanted = false
    recognition?.stop()
  }

  function abort() {
    wanted = false
    const current = recognition
    recognition = null
    current?.abort()
    listening.value = false
    interim.value = ''
  }

  function start(onText: (text: string) => void) {
    const Recognition = recognitionConstructor()
    error.value = ''
    if (!Recognition) {
      error.value = 'Trình duyệt này chưa hỗ trợ nhập bằng giọng nói. Hãy dùng Chrome hoặc Edge, hoặc gõ câu trả lời.'
      return
    }
    abort()
    wanted = true
    heard = false
    listen(Recognition, onText)
  }

  function listen(Recognition: RecognitionConstructor, onText: (text: string) => void) {
    const current = new Recognition()
    current.lang = lang
    current.interimResults = true
    current.continuous = true
    current.maxAlternatives = 1
    current.onresult = (event) => {
      if (recognition !== current) return
      let pending = ''
      for (let index = event.resultIndex; index < event.results.length; index++) {
        const result = event.results[index]!
        const text = result[0]?.transcript ?? ''
        if (result.isFinal) { heard = true; onText(text.trim()) }
        else pending += text
      }
      interim.value = pending
    }
    current.onerror = (event) => {
      if (recognition !== current) return
      if (event.error !== 'aborted') wanted = false
      // A long silence after the learner has already spoken just ends listening; it is not a mistake to report.
      error.value = event.error === 'no-speech' && heard ? '' : speechInputError(event.error)
    }
    current.onend = () => {
      if (recognition !== current) return
      recognition = null
      interim.value = ''
      if (wanted) {
        listen(Recognition, onText)
        return
      }
      listening.value = false
      interim.value = ''
    }
    recognition = current
    try {
      current.start()
      listening.value = true
    } catch {
      recognition = null
      wanted = false
      listening.value = false
      error.value = speechInputError('')
    }
  }

  onBeforeUnmount(abort)
  return { supported, listening, interim, error, start, stop, abort }
}
