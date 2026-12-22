module.exports = {
  content: ['./index.html', './js/*.js'],
  theme: {
    extend: {
      fontFamily: { sans: ['Overpass', 'system-ui', 'sans-serif'] },
      colors: {
        concrete: '#E3E6E5',
        slab: '#EEF0EE',
        asphalt: { DEFAULT: '#262B30', soft: '#3A4148', mute: '#69727A' },
        sign: { DEFAULT: '#1D4F91', deep: '#163C6E', tint: '#DCE5F1' },
        go: '#12A150',
        amber: '#F0A500',
        stop: '#D62839',
        pkji: '#0B8580',
        qrule: '#7A5AA6',
        dqn: '#1D4F91',
      },
    },
  },
};
