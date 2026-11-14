// Configuración de Tailwind (CDN) con los tokens de Stitch apuntando a variables CSS
// (public/css/tema.css). Va DESPUÉS del <script> de cdn.tailwindcss.com.
(function () {
  const c = (n) => `rgb(var(--c-${n}) / <alpha-value>)`;
  const nombres = [
    'background', 'surface', 'surface-container-lowest', 'surface-container-low',
    'surface-container', 'surface-container-high', 'surface-container-highest',
    'on-surface', 'on-surface-variant', 'outline', 'outline-variant', 'borde',
    'primary', 'on-primary', 'primary-container', 'on-primary-container', 'primary-fixed',
    'secondary', 'secondary-container', 'on-secondary-container', 'tertiary',
    'error', 'error-container', 'on-error-container', 'aviso',
    'inverse-surface', 'inverse-on-surface', 'dato', 'critico',
  ];
  const colors = {};
  nombres.forEach((n) => (colors[n] = c(n)));

  tailwind.config = {
    darkMode: 'class',
    theme: {
      extend: {
        colors,
        fontFamily: { sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'] },
        fontSize: {
          'headline-xl': ['2rem', { lineHeight: '2.5rem', letterSpacing: '-0.025em', fontWeight: '600' }],
          'headline-lg': ['1.5rem', { lineHeight: '2rem', letterSpacing: '-0.02em', fontWeight: '600' }],
          'headline-md': ['1.125rem', { lineHeight: '1.5rem', letterSpacing: '-0.01em', fontWeight: '600' }],
          'body-lg': ['1rem', { lineHeight: '1.5rem' }],
          'body-md': ['0.875rem', { lineHeight: '1.25rem' }],
          'body-sm': ['0.75rem', { lineHeight: '1rem' }],
          'label-md': ['0.8125rem', { lineHeight: '1rem', letterSpacing: '0.005em', fontWeight: '500' }],
          'label-sm': ['0.6875rem', { lineHeight: '0.875rem', letterSpacing: '0.04em', fontWeight: '600' }],
        },
        borderRadius: { DEFAULT: '0.25rem', lg: '0.5rem', xl: '0.75rem', '2xl': '1rem' },
      },
    },
  };
})();
