import { create } from 'zustand'

type Theme = 'dark' | 'light'

/**
 * 默认浅色：游戏短信风主题本身是浅色界面，跟随系统会让大部分深色模式用户
 * 看不到预期观感。用户手动切换后会被 localStorage 记住。
 */
function getStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem('theme')
    if (stored === 'dark' || stored === 'light') return stored
  } catch {}
  return 'light'
}

function applyThemeClass(theme: Theme) {
  const root = document.documentElement
  if (theme === 'dark') {
    root.classList.add('dark')
  } else {
    root.classList.remove('dark')
  }
}

interface ThemeState {
  theme: Theme
  toggleTheme: () => void
  setTheme: (theme: Theme) => void
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: getStoredTheme(),

  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark'
    try { localStorage.setItem('theme', next) } catch {}
    applyThemeClass(next)
    set({ theme: next })
  },

  setTheme: (theme: Theme) => {
    try { localStorage.setItem('theme', theme) } catch {}
    applyThemeClass(theme)
    set({ theme })
  },
}))
