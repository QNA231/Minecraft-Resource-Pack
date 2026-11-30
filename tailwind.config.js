/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        mc: {
          dark: '#121316',
          panel: '#1e2025',
          border: '#2f333d',
          accent: '#10b981',
          gold: '#f59e0b',
          blue: '#3b82f6',
          red: '#ef4444'
        }
      }
    },
  },
  plugins: [],
}
