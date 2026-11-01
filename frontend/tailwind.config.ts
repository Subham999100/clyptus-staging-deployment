/** Shared colors resolve to the active Clyptus CSS design tokens. */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    screens: { sm: '641px', md: '981px', lg: '1200px', xl: '1440px' },
    extend: {
      fontFamily: { sans: ['var(--font-sans)'], serif: ['var(--font-heading)'], mono: ['var(--font-mono)'] },
      borderRadius: { lg: '16px', xl: '16px', '2xl': '16px' },
      boxShadow: { card: 'var(--shadow-card)', 'card-hover': 'var(--shadow-card-hover)' },
      colors: {
        canvas: 'var(--color-background)', surface: 'var(--color-surface)',
        soft: 'var(--color-surface-alt)', strong: 'var(--color-surface-strong)',
        ink: 'var(--color-text)', muted: 'var(--color-text-secondary)',
        line: 'var(--color-border)', 'line-strong': 'var(--color-border-strong)',
        brand: 'var(--color-primary)', 'brand-hover': 'var(--color-primary-hover)',
        'brand-soft': 'var(--color-accent-soft)', action: 'var(--color-action)',
        'action-hover': 'var(--color-action-hover)', 'on-action': 'var(--color-on-action)',
        success: 'var(--color-success)', 'success-soft': 'var(--color-success-soft)',
        danger: 'var(--color-error)', 'danger-soft': 'var(--color-error-soft)',
        warning: 'var(--color-warning)', 'warning-soft': 'var(--color-warning-soft)',
        overlay: 'var(--color-overlay)',
        body: 'var(--color-text-body)', chip: 'var(--color-chip)',
        link: 'var(--color-link)', 'link-hover': 'var(--color-link-hover)',
        casual: 'var(--color-status-casual)', 'casual-soft': 'var(--color-status-casual-soft)',
        info: 'var(--color-info)', 'info-soft': 'var(--color-info-soft)',
        // Object form merges with Tailwind's built-in scales (red-50 etc. keep working)
        amber: { DEFAULT: 'var(--color-amber)', soft: 'var(--color-amber-soft)' },
        violet: { DEFAULT: 'var(--color-violet)', soft: 'var(--color-violet-soft)' },
        red: { DEFAULT: 'var(--color-red)', soft: 'var(--color-red-soft)' },
        'badge-new': 'var(--color-badge-new)', 'badge-alert': 'var(--color-badge-alert)',
        'hero-from': 'var(--color-hero-from)', 'hero-to': 'var(--color-hero-to)',
      },
    },
  },
  plugins: [],
};
