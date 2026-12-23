/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: { extend: {
    colors: { ink: '#070812', panel: '#10101f', panel2: '#17172b' },
    fontFamily: { sans: ['Inter','system-ui','Segoe UI','Roboto','sans-serif'] },
  }},
  plugins: [],
};
