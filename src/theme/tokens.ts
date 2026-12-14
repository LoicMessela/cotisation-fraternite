export const colors = {
  primary: '#14532D',
  primaryDark: '#0F3F22',
  primaryLight: '#D5E8DC',
  primarySoft: '#EDF5F0',

  background: '#F7F5F0',
  surface: '#FFFFFF',
  surfaceMuted: '#EFECE5',
  border: 'rgba(26, 25, 22, 0.09)',
  borderStrong: 'rgba(26, 25, 22, 0.14)',

  text: '#1A1916',
  textSecondary: '#57534E',
  textMuted: '#857F76',
  white: '#FFFFFF',

  success: '#166534',
  successBg: '#EDF5F0',
  warning: '#9A5B13',
  warningBg: '#FEF6E7',
  danger: '#991B1B',
  dangerBg: '#FDF2F2',
  info: '#1E40AF',
  infoBg: '#EFF6FF',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
};

export const radius = {
  sm: 8,
  control: 10,
  md: 12,
  lg: 16,
  full: 999,
};

export const typography = {
  display: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '600' as const,
    letterSpacing: -0.5,
    color: colors.text,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '600' as const,
    letterSpacing: -0.3,
    color: colors.text,
  },
  heading: {
    fontSize: 17,
    lineHeight: 23,
    fontWeight: '600' as const,
    color: colors.text,
  },
  subheading: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600' as const,
    color: colors.text,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400' as const,
    color: colors.text,
  },
  bodyMedium: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500' as const,
    color: colors.text,
  },
  caption: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400' as const,
    color: colors.textSecondary,
  },
  captionMedium: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500' as const,
    color: colors.textSecondary,
  },
  small: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500' as const,
    color: colors.textMuted,
  },
  tabular: {
    fontVariant: ['tabular-nums'] as const,
  },
};
