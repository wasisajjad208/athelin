import { View, Text, StyleSheet, Pressable, ImageBackground, SafeAreaView } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, radius, spacing, type, shadow, fonts } from '../src/theme';

const HERO =
  'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=1200&q=85&auto=format&fit=crop&crop=entropy';

export default function Welcome() {
  const router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ImageBackground source={{ uri: HERO }} style={styles.hero} resizeMode="cover">
        <View style={styles.heroOverlay} />
        <SafeAreaView style={{ flex: 1 }}>
          <View style={styles.heroTop}>
            <Text testID="welcome-brand" style={styles.brand}>ATHLEN</Text>
            <Text testID="welcome-tagline" style={styles.brandSub}>YES COACH!</Text>
          </View>
        </SafeAreaView>
      </ImageBackground>
      <View style={styles.sheet}>
        <View>
          <Text style={styles.h1}>Find your edge.</Text>
          <Text style={styles.sub}>
            Pakistan&apos;s first on-demand coach marketplace. Pick a trainer, book a session, say
            &ldquo;Yes Coach&rdquo; — every week.
          </Text>
        </View>
        <View style={{ gap: spacing.md }}>
          <Pressable
            testID="welcome-signup-btn"
            onPress={() => router.push('/signup')}
            style={({ pressed }) => [styles.cta, pressed && { transform: [{ scale: 0.97 }] }]}
          >
            <Text style={styles.ctaText}>Get Started</Text>
          </Pressable>
          <Pressable
            testID="welcome-login-btn"
            onPress={() => router.push('/login')}
            style={({ pressed }) => [styles.outline, pressed && { backgroundColor: colors.bgSoft }]}
          >
            <Text style={styles.outlineText}>I already have an account</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { flex: 1, width: '100%', justifyContent: 'flex-start' },
  heroOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(17,0,28,0.35)' },
  heroTop: { padding: spacing['2xl'] },
  brand: { fontFamily: 'LeagueSpartan_700Bold', color: colors.white, fontSize: 36, letterSpacing: 0.5 },
  brandSub: { fontFamily: fonts.display, color: colors.lime, fontSize: 12, letterSpacing: 0.8, marginTop: 4 },
  sheet: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: spacing['3xl'],
    justifyContent: 'space-between',
  },
  h1: { fontFamily: fonts.semibold, fontSize: 32, color: colors.text, marginBottom: spacing.md, letterSpacing: -0.5 },
  sub: { ...type.bodyLg, color: colors.textMuted, marginBottom: spacing['3xl'] },
  cta: {
    backgroundColor: colors.coral,
    borderRadius: radius.full,
    paddingVertical: 18,
    alignItems: 'center',
    ...shadow.coral,
    marginBottom: spacing.md,
  },
  ctaText: { color: '#fff', fontWeight: '600', fontSize: 16, letterSpacing: 0.5 },
  outline: {
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: radius.full,
    paddingVertical: 16,
    alignItems: 'center',
  },
  outlineText: { color: colors.text, fontWeight: '500', fontSize: 15 },
});
