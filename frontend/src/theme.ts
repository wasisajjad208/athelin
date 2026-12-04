export const colors = {
  bg: '#FFFFFF',
  bgSoft: '#F7F7F5',
  bgMuted: '#EDEDEA',
  text: '#0A0A0A',
  textMuted: '#6E6E6E',
  purple: '#A855F7',
  blue: '#06B6D4',
  coral: '#FF4D6D',
  lime: '#CCFF00',
  limeDark: '#65A30D',
  warning: '#F59E0B',
  error: '#EF4444',
  border: '#E4E4E1',
  black: '#0A0A0A',
  white: '#FFFFFF',
  gradientPurpleStart: '#11001C',
  gradientPurpleEnd: '#A855F7',
};

export const fonts = {
  brand: 'LeagueSpartan_900Black',
  brandBold: 'LeagueSpartan_800ExtraBold',
  display: 'Montserrat_700Bold',
  heading: 'Montserrat_700Bold',
  semibold: 'Montserrat_600SemiBold',
  medium: 'Montserrat_500Medium',
  regular: 'Montserrat_400Regular',
};

// Sharp rectangles — no rounded corners anywhere
export const radius = {
  sm: 0,
  md: 0,
  lg: 0,
  xl: 0,
  '2xl': 0,
  '3xl': 0,
  full: 0,
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 24,
  '3xl': 32,
  '4xl': 48,
};

// Editorial, smaller, lighter type scale
export const type = {
  h1: { fontFamily: fonts.heading, fontSize: 24, letterSpacing: -0.4, lineHeight: 30 },
  h2: { fontFamily: fonts.heading, fontSize: 20, letterSpacing: -0.3, lineHeight: 26 },
  h3: { fontFamily: fonts.semibold, fontSize: 16, letterSpacing: -0.1, lineHeight: 22 },
  bodyLg: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 22 },
  body: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 20 },
  small: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18 },
  overline: {
    fontFamily: fonts.semibold,
    fontSize: 10,
    letterSpacing: 2,
    textTransform: 'uppercase' as const,
  },
};

export const shadow = {
  soft: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  coral: {
    shadowColor: '#FF4D6D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 4,
  },
};
