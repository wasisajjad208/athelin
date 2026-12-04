import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing, type } from '../theme';

export function TrainingVenueCard({ name, address, city, scope }: { name?: string | null; address?: string | null; city: string; scope: string }) {
  const ready = !!name?.trim() && !!address?.trim();
  return <View testID={`${scope}-training-venue`} style={styles.card}>
    <Ionicons name="location-outline" size={24} color={colors.text} />
    <View style={styles.copy}><Text style={styles.label}>IN-PERSON TRAINING VENUE</Text>
      <Text testID={`${scope}-venue-name`} style={styles.name}>{name || 'Venue not added yet'}</Text>
      {!!address && <Text testID={`${scope}-venue-address`} style={styles.address}>{address}</Text>}
      <Text testID={`${scope}-venue-city`} style={styles.address}>{city}</Text>
      {!ready && <Text testID={`${scope}-venue-missing`} style={styles.warning}>In-person booking opens once the trainer adds the venue and full address.</Text>}
    </View>
  </View>;
}
const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, padding: spacing.lg, marginTop: spacing.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bgSoft },
  copy: { flex: 1 }, label: { ...type.overline, letterSpacing: 0.7, color: colors.textMuted }, name: { ...type.h3, color: colors.text, marginTop: spacing.sm }, address: { ...type.body, color: colors.textMuted, marginTop: 2 }, warning: { ...type.small, color: colors.warning, marginTop: spacing.sm },
});