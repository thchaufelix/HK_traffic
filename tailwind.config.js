/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'Inter',
          'Noto Sans TC',
          'PingFang HK',
          'Microsoft JhengHei',
          'system-ui',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
}
