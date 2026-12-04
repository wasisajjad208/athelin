import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { colors, spacing, type } from '../theme';

export function PackageHeader({ title, subtitle = 'MONTHLY TRAINING', id = 'package-back' }: { title: string; subtitle?: string; id?: string }) {
  const router = useRouter();
  return <View style={ps.header}><Pressable testID={id} accessibilityLabel="Back" onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/home')} style={ps.back}><Ionicons name="arrow-back" size={22} color={colors.text} /></Pressable><View style={ps.flex}><Text style={ps.kicker}>{subtitle}</Text><Text style={ps.title}>{title}</Text></View></View>;
}

export const ps = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg }, flex: { flex: 1 }, header: { padding: spacing.xl, flexDirection: 'row', alignItems: 'center', gap: spacing.md }, back: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.bgSoft, alignItems: 'center', justifyContent: 'center' },
  kicker: { ...type.overline, letterSpacing: 0.8, color: colors.textMuted }, title: { ...type.h2, color: colors.text, marginTop: 3 }, content: { padding: spacing.xl, paddingBottom: 48, gap: spacing.lg, width: '100%', maxWidth: 820, alignSelf: 'center' },
  card: { padding: spacing.lg, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bgSoft, gap: spacing.md }, row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md }, wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  h3: { ...type.h3, color: colors.text }, body: { ...type.body, color: colors.textMuted }, small: { ...type.small, color: colors.textMuted }, price: { ...type.h2, color: colors.text }, error: { ...type.body, color: colors.error },
  button: { minHeight: 48, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: 14, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.sm, backgroundColor: colors.coral }, buttonText: { ...type.h3, color: colors.white },
  secondary: { backgroundColor: colors.bgMuted }, secondaryText: { color: colors.text }, disabled: { opacity: 0.45 },
  input: { minHeight: 50, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, color: colors.text, ...type.bodyLg },
  chip: { minHeight: 44, paddingHorizontal: spacing.lg, justifyContent: 'center', alignItems: 'center', borderRadius: 22, backgroundColor: colors.bgSoft, borderWidth: 1, borderColor: colors.border }, chipActive: { backgroundColor: colors.coral, borderColor: colors.coral }, chipText: { ...type.small, color: colors.text }, chipTextActive: { color: colors.white },
  count: { ...type.h1, color: colors.text }, divider: { height: 1, backgroundColor: colors.border }, empty: { padding: spacing['2xl'], alignItems: 'center', gap: spacing.lg },
});