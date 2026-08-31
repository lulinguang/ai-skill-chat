// 心情 → 颜色/emoji 映射
// 用于 MessageBubble 气泡左下角的心情标签 + ChatArea header 当前心情

export interface MoodConfig {
  label: string
  // 圆点颜色（Tailwind 类名片段，用于 bg-xxx）
  dot: string
  // 文字颜色
  text: string
}

// 11 种心情 + 默认平静
const MOOD_MAP: Record<string, MoodConfig> = {
  思恋: { label: '思恋', dot: 'bg-pink-400', text: 'text-pink-400' },
  愉悦: { label: '愉悦', dot: 'bg-amber-300', text: 'text-amber-300' },
  沉思: { label: '沉思', dot: 'bg-sky-400', text: 'text-sky-400' },
  眷恋: { label: '眷恋', dot: 'bg-rose-400', text: 'text-rose-400' },
  惆怅: { label: '惆怅', dot: 'bg-indigo-400', text: 'text-indigo-400' },
  平静: { label: '平静', dot: 'bg-slate-400', text: 'text-slate-400' },
  玩味: { label: '玩味', dot: 'bg-violet-400', text: 'text-violet-400' },
  动容: { label: '动容', dot: 'bg-fuchsia-400', text: 'text-fuchsia-400' },
  克制: { label: '克制', dot: 'bg-cyan-500', text: 'text-cyan-500' },
  温暖: { label: '温暖', dot: 'bg-orange-300', text: 'text-orange-300' },
  惊讶: { label: '惊讶', dot: 'bg-teal-400', text: 'text-teal-400' },
  失落: { label: '失落', dot: 'bg-blue-400', text: 'text-blue-400' },
}

const DEFAULT_MOOD: MoodConfig = { label: '平静', dot: 'bg-slate-400', text: 'text-slate-400' }

export function getMoodConfig(mood: string): MoodConfig {
  return MOOD_MAP[mood] || DEFAULT_MOOD
}
