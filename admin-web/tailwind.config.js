/** @type {import('tailwindcss').Config} */
// القيم من DESIGN.md في أول الريبو (مستوحى من Airtable: أبيض هادي، حبر غامق، اللون بس للمعنى)
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"IBM Plex Sans Arabic"', 'system-ui', 'sans-serif'] },
      colors: {
        // أزرق wecan: للروابط والصفحة المفتوحة بس، مش لكل حاجة
        brand: { DEFAULT: '#0b9eda', sky: '#7cc4e4', mist: '#b9dcec', ice: '#eef6fb' },
        primary: { DEFAULT: '#0a6fa3', deep: '#085a85', press: '#06466a' },
        // الحبر: النصوص والزراير الأساسية
        ink: { DEFAULT: '#181d26', secondary: '#3d434d', mute: '#6b717c', hover: '#2b313c' },
        canvas: { DEFAULT: '#ffffff', soft: '#f6f7f9' },
        hairline: { DEFAULT: '#e5e7eb', input: '#cfd3da' },
        shell: '#181d26',
        // ألوان الحالات (هادية بس واضحة، تباين AA على الأبيض وعلى خلفيتها الفاتحة)
        success: '#1f7a3d',
        warning: '#9a5b00',
        danger: '#b4232f',
        progress: '#5b4bb7',
        chart: { 1: '#0b9eda', 2: '#e07a1f' },
      },
      borderRadius: { lg: '10px', xl: '12px' },
      boxShadow: {
        'level-1': '0 1px 2px rgba(24,29,38,0.04)',
        'level-2': '0 12px 32px rgba(24,29,38,0.10), 0 2px 6px rgba(24,29,38,0.05)',
      },
    },
  },
  plugins: [],
};
