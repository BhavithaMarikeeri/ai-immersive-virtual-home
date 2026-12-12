/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        ink: 'var(--bg)',
        gold: 'var(--gold)',
        teal: 'var(--teal)',
        foam: 'var(--text)',
        mute: 'var(--muted)',
        line: 'var(--line)',
      },
      fontFamily: {
        display: ['Space Grotesk', 'Segoe UI', 'sans-serif'],
        sans: ['Inter', 'Segoe UI', 'sans-serif'],
        kn: ['Noto Sans Kannada', 'Nirmala UI', 'sans-serif'],
      },
      boxShadow: { glow: '0 0 40px rgba(232,184,109,0.18)' },
    },
  },
  plugins: [],
};
