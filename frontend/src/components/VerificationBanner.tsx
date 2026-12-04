import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '../auth';
import { colors, spacing, type } from '../theme';

export function useVerificationGate() {
  const { user } = useAuth();
  const router = useRouter();
  const needsVerification = !!user && user.role !== 'admin' && user.email_verified === false;
  const ensureVerified = () => {
    if (!user) { router.push('/login'); return false; }
    if (needsVerification) { router.push('/verify-email'); return false; }
    return true;
  };
  return { needsVerification, ensureVerified };
}

export function VerificationBanner({ scope }: { scope: string }) {
  const router = useRouter();
  const { needsVerification } = useVerificationGate();
  if (!needsVerification) return null;
  return (
    <View testID={`${scope}-verification-banner`} style={styles.banner}>
      <Ionicons name="mail-unread-outline" size={22} color={colors.text} />
      <View style={styles.copy}>
        <Text testID={`${scope}-verification-title`} style={styles.title}>Verify your email</Text>
        <Text testID={`${scope}-verification-description`} style={styles.body}>Keep browsing. Verify to book, message, and post.</Text>
      </View>
      <Pressable testID={`${scope}-verify-email`} accessibilityRole="button" onPress={() => router.push('/verify-email')}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
        <Text style={styles.label}>Verify</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.bgSoft, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginHorizontal: spacing.lg, marginVertical: spacing.sm },
  copy: { flex: 1 }, title: { ...type.small, fontFamily: 'Montserrat_700Bold', color: colors.text }, body: { ...type.small, color: colors.textMuted, marginTop: 2 },
  button: { minHeight: 44, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.text },
  label: { ...type.small, fontFamily: 'Montserrat_600SemiBold', color: colors.white }, pressed: { opacity: 0.7 },
});