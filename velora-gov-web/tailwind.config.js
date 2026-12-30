/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        velora: {
          navy: '#142B4A',
          'navy-light': '#1D3B63',
          teal: '#13B89A',
          'teal-soft': '#E7F8F5',
          blue: '#3977D5',
          'blue-soft': '#EBF2FC',
          cloud: '#F5F7FA',
          border: '#E2E8F0',
          slate: '#475569',
          muted: '#64748B',
        },
      },
      fontFamily: {
        display: ['"Manrope"', 'system-ui', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
