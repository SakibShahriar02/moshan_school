/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: { 50:'#eef4f9',100:'#d9e6f2',500:'#1d4a73',600:'#16395c',700:'#0f2a44',800:'#0b2036',900:'#081726' },
        emerald: { 500:'#059669', 600:'#047857' },
      },
      fontFamily: { sans: ['Inter','system-ui','sans-serif'] },
    },
  },
  plugins: [],
}
