// Loaded right after the Tailwind Play CDN script (as a plain script, not a module). It is a file
// instead of an inline script because the admin CSP does not allow inline scripts.
tailwind.config = {
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
      colors: {
        brand: { 50: '#eef2ff', 100: '#e0e7ff', 500: '#6366f1', 600: '#4f46e5', 700: '#4338ca' },
      },
    },
  },
};
