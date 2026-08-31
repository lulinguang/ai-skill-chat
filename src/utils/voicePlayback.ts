const AUTO_VOICE_KEY = 'auto-voice-enabled'
let audioContext: AudioContext | null = null

function getAudioContext(): AudioContext {
  if (!audioContext) audioContext = new AudioContext()
  return audioContext
}

export function isAutoVoiceEnabled(): boolean {
  return sessionStorage.getItem(AUTO_VOICE_KEY) === 'true'
}

export async function enableAutoVoice(): Promise<void> {
  await getAudioContext().resume()
  sessionStorage.setItem(AUTO_VOICE_KEY, 'true')
}

export async function playVoiceAudio(data: ArrayBuffer, onEnded: () => void): Promise<() => void> {
  const context = getAudioContext()
  if (context.state !== 'running') await context.resume()
  const audioBuffer = await context.decodeAudioData(data)
  const source = context.createBufferSource()
  source.buffer = audioBuffer
  source.connect(context.destination)
  source.onended = onEnded
  source.start()
  return () => source.stop()
}
