/** @type {import('tailwindcss').Config} */
// القيم من DESIGN.md في أول الريبو
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"IBM Plex Sans Arabic"', 'system-ui', 'sans-serif'] },
      colors: {
        brand: { DEFAULT: '#0b9eda', sky: '#66bee0', mist: '#9bcce2', ice: '#e6f4fb' },
        primary: { DEFAULT: '#0a7fb5', deep: '#086896', press: '#06506f' },
        ink: { DEFAULT: '#0d253d', secondary: '#273951', mute: '#64748d' },
        canvas: { DEFAULT: '#ffffff', soft: '#f6f9fc' },
        hairline: { DEFAULT: '#e3e8ee', input: '#a8c3de' },
        shell: '#0d253d',
        success: '#15803d',
        warning: '#b45309',
        danger: '#c81e4b',
        progress: '#6d28d9',
        chart: { 1: '#0b9eda', 2: '#e07a1f' },
        // أسماء قديمة مستخدمة في الصفحات: بتشاور على ألوان wecan
      },
      borderRadius: { lg: '12px', xl: '16px' },
      boxShadow: {
        'level-1': '0 1px 3px rgba(0,55,112,0.08)',
        'level-2': '0 8px 24px rgba(0,55,112,0.08), 0 2px 6px rgba(0,55,112,0.04)',
      },
      backgroundImage: { 'brand-band': 'linear-gradient(135deg, #0d253d 0%, #0a7fb5 55%, #66bee0 100%)' },
    },
  },
  plugins: [],
};
