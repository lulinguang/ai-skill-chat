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