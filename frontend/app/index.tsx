import { useEffect } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../src/auth';
import { colors, type, fonts } from '../src/theme';
import { AthlenLogo } from '../src/components/AthlenLogo';

export default function Index() {
  const { user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (user === undefined) return;
    const t = setTimeout(() => {
      if (!user) router.replace('/welcome');
      else if (user.rules_acceptance_required) router.replace('/rules');
      else if (user.role === 'admin') router.replace('/admin');
      else if (user.role === 'trainer' && !user.trainer_profile_complete) router.replace('/onboarding');
      else router.replace('/(tabs)/home');
    }, 800);
    return () => clearTimeout(t);
  }, [user, router]);

  return (
    <View style={styles.bg} testID="splash-screen">
      <AthlenLogo size={220} />
      <ActivityIndicator color={colors.text} style={{ marginTop: 32 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 32 },
  brand: { fontFamily: fonts.brand, fontSize: 44, color: colors.text, letterSpacing: 0.5, marginTop: 24 },
  tag: { fontFamily: fonts.display, color: colors.textMuted, fontSize: 12, letterSpacing: 4, marginTop: 6 },
});
