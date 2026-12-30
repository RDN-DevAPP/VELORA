/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        velora: {
          navy: '#142B4A',
          'navy-light': '#1D3B63',
          teal: '#13B89A',
          'teal-soft': 'rgb(var(--velora-teal-soft) / <alpha-value>)',
          blue: '#3977D5',
          'blue-soft': 'rgb(var(--velora-blue-soft) / <alpha-value>)',
          cloud: 'rgb(var(--velora-cloud) / <alpha-value>)',
          border: 'rgb(var(--velora-border) / <alpha-value>)',
          slate: 'rgb(var(--velora-slate) / <alpha-value>)',
          muted: 'rgb(var(--velora-muted) / <alpha-value>)',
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
