/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Playfair Display"', 'Georgia', 'serif'],
        body: ['"DM Sans"', 'system-ui', 'sans-serif'],
      },
      colors: {
        game: {
          canvas: 'rgb(var(--game-canvas) / <alpha-value>)',
          shell: 'rgb(var(--game-shell) / <alpha-value>)',
          panel: 'rgb(var(--game-panel) / <alpha-value>)',
          chrome: 'rgb(var(--game-chrome) / <alpha-value>)',
          edge: 'rgb(var(--game-edge) / <alpha-value>)',
          line: 'rgb(var(--game-line) / <alpha-value>)',
          ink: 'rgb(var(--game-ink) / <alpha-value>)',
          mute: 'rgb(var(--game-mute) / <alpha-value>)',
          faint: 'rgb(var(--game-faint) / <alpha-value>)',
          bubble: 'rgb(var(--game-bubble) / <alpha-value>)',
          self: 'rgb(var(--game-self) / <alpha-value>)',
          selfEdge: 'rgb(var(--game-self-edge) / <alpha-value>)',
          accent: 'rgb(var(--game-accent) / <alpha-value>)',
          avatar: 'rgb(var(--game-avatar) / <alpha-value>)',
        },
        surface: {
          50: '#f8f7f4',
          900: '#0f0f1a',
          800: '#151528',
          700: '#1c1c35',
          600: '#252545',
        },
        amber: {
          glow: 'rgb(var(--color-glow) / <alpha-value>)',
          soft: 'rgb(var(--color-soft) / <alpha-value>)',
          warm: 'rgb(var(--color-warm) / <alpha-value>)',
        },
      },
      keyframes: {
        fadeSlideIn: {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-slide-in': 'fadeSlideIn 0.4s ease-out',
      },
    },
  },
  plugins: [],
}