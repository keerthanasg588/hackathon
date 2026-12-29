/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        auto: {
          yellow: '#FACC15',
          amber: '#D97706',
          green: '#15803D',
          navy: '#0F172A',
        },
      },
    },
  },
  plugins: [],
};
