import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { usePathname, useRootNavigationState, useRouter } from 'expo-router';
import { useAuth } from '../auth';
import { colors, spacing, type } from '../theme';

export function RulesGate() {
  const { user } = useAuth();
  const pathname = usePathname();
  const navigation = useRootNavigationState();
  const router = useRouter();
  const blocked = !!user?.rules_acceptance_required && pathname !== '/rules';
  useEffect(() => {
    if (blocked && navigation?.key) router.replace('/rules');
  }, [blocked, navigation?.key, pathname, router]);
  if (!blocked) return null;
  return <View testID="rules-gate-loading" style={styles.cover} accessibilityViewIsModal>
    <ActivityIndicator color={colors.coral} />
    <Text style={styles.label}>Review the community rules to continue.</Text>
  </View>;
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: spacing['2xl'], zIndex: 100 },
  label: { ...type.body, color: colors.textMuted, marginTop: spacing.lg, textAlign: 'center' },
});