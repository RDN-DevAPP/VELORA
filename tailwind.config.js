/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        velora: {
          navy: '#142B4A',
          'navy-light': '#1D3B63',
          'navy-dark': '#0D1E35',
          teal: '#13B89A',
          'teal-hover': '#0FA388',
          'teal-soft': '#E7F8F5',
          blue: '#3977D5',
          'blue-hover': '#2C63B8',
          'blue-soft': '#EBF2FC',
          cloud: '#F5F7FA',
          surface: '#FFFFFF',
          border: '#E2E8F0',
          slate: '#475569',
          muted: '#64748B',
        },
      },
      fontFamily: {
        display: ['"Manrope"', 'system-ui', '-apple-system', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      borderRadius: {
        card: '14px',
        'card-lg': '16px',
        btn: '10px',
        input: '10px',
      },
      boxShadow: {
        'velora-sm': '0 1px 2px 0 rgba(20, 43, 74, 0.05)',
        'velora-card': '0 4px 16px -2px rgba(20, 43, 74, 0.06), 0 2px 6px -1px rgba(20, 43, 74, 0.03)',
        'velora-modal': '0 20px 40px -8px rgba(20, 43, 74, 0.18), 0 8px 16px -4px rgba(20, 43, 74, 0.08)',
      },
    },
  },
  plugins: [],
};
