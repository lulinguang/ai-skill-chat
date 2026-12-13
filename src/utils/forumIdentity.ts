export function forumUid(userId: string): string {
  let hash = 0
  for (let i = 0; i < userId.length; i += 1) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0
  }
  return String(100000000 + (hash % 900000000))
}

const HANDLE_PREFIX = ['巡星', '夜航', '银河', '无名', '远行', '流光', '寂静', '破晓', '拾光', '铁轨']
const HANDLE_SUFFIX = ['旅人', '乘客', '守望者', '记录员', '倾听者', '向导', '信使', '拾荒者', '夜莺', '归客']

export function forumHandle(userId: string): string {
  let hash = 0
  for (let i = 0; i < userId.length; i += 1) {
    hash = (hash * 33 + userId.charCodeAt(i)) >>> 0
  }
  return `${HANDLE_PREFIX[hash % HANDLE_PREFIX.length]}${HANDLE_SUFFIX[(hash >>> 4) % HANDLE_SUFFIX.length]}`
}

const AVATAR_GRADIENTS: Array<[string, string]> = [
  ['#7da8ff', '#3b5bdb'],
  ['#f472b6', '#be185d'],
  ['#34d399', '#047857'],
  ['#fbbf24', '#b45309'],
  ['#a78bfa', '#6d28d9'],
  ['#38bdf8', '#0369a1'],
  ['#fb7185', '#9f1239'],
  ['#22d3ee', '#0e7490'],
]

export function avatarGradient(userId: string): string {
  let hash = 0
  for (let i = 0; i < userId.length; i += 1) {
    hash = (hash * 37 + userId.charCodeAt(i)) >>> 0
  }
  const [from, to] = AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length]
  return `linear-gradient(135deg, ${from}, ${to})`
}

export function avatarInitial(handle: string): string {
  return handle.slice(0, 1) || '?'
}

export const AVATAR_EMOJIS: string[] = [
  '🌟', '🌙', '🪐', '🦊', '🐱', '🐼', '🐧', '🦋',
  '🌸', '🍀', '🍁', '❄️', '🔥', '💧', '⚡', '🎧',
  '🎨', '📚', '🎮', '🛰️', '🗡️', '🛡️', '🧭', '🎲',
]
