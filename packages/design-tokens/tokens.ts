export const tokens = {
  colors: {
    teal: {
      50: '#f0fdfa',
      100: '#ccfbf1',
      200: '#99f6e4',
      500: '#14b8a6',
      600: '#0d9488',
      700: '#0f766e',
      800: '#115e59',
    },
    slate: {
      50: '#f8fafc',
      100: '#f1f5f9',
      200: '#e2e8f0',
      400: '#94a3b8',
      600: '#475569',
      900: '#0f172a',
    },
    semantic: {
      background: 'var(--background, #f8fafc)',
      surface: 'var(--surface, #ffffff)',
      border: 'var(--border, #e2e8f0)',
      accent: 'var(--accent, #0d9488)',
      textPrimary: 'var(--text-primary, #0f172a)',
      textSecondary: 'var(--text-secondary, #475569)',
      textMuted: 'var(--text-muted, #94a3b8)',
      destructive: 'var(--destructive, #ef4444)',
    },
  },
  typography: {
    fontSans: "'DM Sans', system-ui, sans-serif",
    fontMono: "'DM Mono', monospace",
  },
} as const
