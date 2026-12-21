/**
 * Tailwind runs alongside the existing per-page CSS files.
 * - Preflight (Tailwind's global reset) is OFF so existing pages keep their look.
 * - Colours, radius and shadows point at the --rma-* tokens in src/theme.css,
 *   so Tailwind pages and classic pages share one design system.
 *
 * @type {import('tailwindcss').Config}
 */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}', './public/index.html'],
  corePlugins: {
    preflight: false,
  },
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--app-font)'],
        mono: ['var(--app-font-mono)'],
      },
      colors: {
        primary: {
          // --rma-primary-rgb is comma-separated ("45, 125, 111"), so use the rgba(r, g, b, a) form.
          DEFAULT: 'rgba(var(--rma-primary-rgb), <alpha-value>)',
          hover: 'var(--rma-primary-hover)',
          soft: 'var(--rma-primary-soft)',
          border: 'var(--rma-primary-border)',
        },
        secondary: {
          DEFAULT: 'var(--rma-secondary)',
          soft: 'var(--rma-secondary-soft)',
        },
        canvas: 'var(--rma-bg)',
        sidebar: 'var(--rma-sidebar)',
        surface: {
          DEFAULT: 'var(--rma-surface)',
          muted: 'var(--rma-surface-muted)',
        },
        border: {
          DEFAULT: 'var(--rma-border)',
          strong: 'var(--rma-border-strong)',
        },
        ink: {
          DEFAULT: 'var(--rma-text)',
          heading: 'var(--rma-text-heading)',
          muted: 'var(--rma-muted)',
          faint: 'var(--rma-muted-light)',
        },
        success: {
          DEFAULT: 'var(--rma-success)',
          bg: 'var(--rma-success-bg)',
          border: 'var(--rma-success-border)',
        },
        warning: {
          DEFAULT: 'var(--rma-warning)',
          bg: 'var(--rma-warning-bg)',
          border: 'var(--rma-warning-border)',
        },
        danger: {
          DEFAULT: 'var(--rma-danger)',
          bg: 'var(--rma-danger-bg)',
          border: 'var(--rma-danger-border)',
        },
        info: {
          DEFAULT: 'var(--rma-info)',
          bg: 'var(--rma-info-bg)',
        },
      },
      borderRadius: {
        rma: 'var(--rma-radius)',
        'rma-lg': 'var(--rma-radius-lg)',
      },
      boxShadow: {
        rma: 'var(--rma-shadow)',
        'rma-md': 'var(--rma-shadow-md)',
        focus: 'var(--rma-focus-ring)',
      },
    },
  },
  plugins: [],
};
