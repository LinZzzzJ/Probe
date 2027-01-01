import { useEffect, useState } from 'react'
import { Volume2, Square } from 'lucide-react'
export function Narrator({
  message,
  automatic,
  paused,
}: {
  message: string
  automatic: boolean
  paused: boolean
}) {
  const [speaking, set] = useState(false),
    [note, hint] = useState('')
  const synth = window.speechSynthesis
  function say() {
    const voice = synth?.getVoices().find((v) => v.localService && /^zh([_-]|$)/i.test(v.lang))
    if (!voice) {
      hint('请先安装本机中文语音包')
      return
    }
    synth.cancel()
    const speech = new SpeechSynthesisUtterance(message)
    speech.voice = voice
    speech.lang = voice.lang
    speech.rate = 0.98
    speech.onend = () => set(false)
    speech.onerror = (e) => {
      set(false)
      if (!['interrupted', 'canceled'].includes(e.error)) hint('本机朗读不可用')
    }
    hint('')
    set(true)
    synth.speak(speech)
  }
  useEffect(() => {
    synth?.getVoices()
    set(false)
    if (automatic && !paused) say()
    return () => synth?.cancel()
  }, [message, automatic, paused])
  return (
    <>
      <button
        aria-label={speaking ? '停止朗读' : '朗读当前步骤'}
        title={speaking ? '停止朗读' : '本机语音朗读'}
        onClick={() => {
          if (speaking) {
            synth.cancel()
            set(false)
          } else say()
        }}
        disabled={paused}
      >
        {speaking ? <Square size={16} /> : <Volume2 size={17} />}
      </button>
      {note && <small role="status">{note}</small>}
    </>
  )
}
