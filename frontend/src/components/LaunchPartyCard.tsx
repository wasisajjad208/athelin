import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AthlenEvent, eventDate, pkr } from '../events';
import { colors, spacing, type } from '../theme';

export function LaunchPartyCard({ event, busy, onRsvp }: { event: AthlenEvent; busy: boolean; onRsvp: () => void }) {
  const progress = Math.min(100, event.attendees_count / event.announcement_target * 100);
  const reducedPrice = Math.round(event.price_pkr * (100 - event.discount_percent) / 100);
  return <View testID={`event-${event.event_id}`} style={styles.card}>
    <View style={styles.hero}>
      <View style={styles.heroTop}><Text style={styles.kicker}>ATHLEN / {event.city.toUpperCase()}</Text><Ionicons name="ticket-outline" size={28} color={colors.lime} /></View>
      <Text testID={`event-title-${event.event_id}`} style={styles.title}>{event.title}</Text>
      <Text testID={`event-date-${event.event_id}`} style={styles.heroCopy}>{event.starts_at ? `${eventDate(event.starts_at)} PKT` : event.subtitle}</Text>
    </View>
    <View style={styles.body}>
      <View style={styles.progressTop}>
        <Text testID={`event-count-${event.event_id}`} style={styles.count}>{event.attendees_count}<Text style={styles.target}> / {event.announcement_target} guests</Text></Text>
        <Ionicons name="people-outline" size={22} color={colors.textMuted} />
      </View>
      <View style={styles.track}><View testID={`event-progress-${event.event_id}`} style={[styles.fill, { width: `${progress}%` }]} /></View>
      <Text testID={`event-milestone-${event.event_id}`} style={styles.muted}>{event.starts_at ? 'The party date has been announced.' : event.threshold_reached ? '100 guests reached. Party date announcement is next.' : `${event.announcement_target - event.attendees_count} more guests until the date announcement.`}</Text>
      <View style={styles.priceRow}>
        <View><Text style={styles.label}>STANDARD TICKET</Text><Text testID={`event-standard-price-${event.event_id}`} style={styles.price}>{pkr(event.price_pkr)}</Text></View>
        <View style={styles.offer}><Text testID={`event-discount-${event.event_id}`} style={styles.offerText}>{event.discount_percent}% OFF</Text><Text style={styles.offerCaption}>First {event.discount_limit} RSVPs</Text></View>
      </View>
      <Text testID={`event-early-price-${event.event_id}`} style={styles.muted}>Early RSVP price: {pkr(reducedPrice)} · {event.early_spots_left} early offers remaining</Text>
      <View style={styles.venue}><Ionicons name="location-outline" size={20} color={colors.textMuted} /><Text testID={`event-venue-${event.event_id}`} style={styles.venueText}>{event.venue}</Text></View>
      {event.going && <View testID={`event-receipt-${event.event_id}`} style={styles.receipt}>
        <Ionicons name="checkmark-circle" size={22} color={colors.limeDark} />
        <View style={styles.receiptCopy}><Text style={styles.receiptTitle}>You’re on the guest list</Text><Text testID={`event-my-price-${event.event_id}`} style={styles.muted}>RSVP #{event.rsvp_position} · {pkr(event.my_ticket_price_pkr)}{event.my_discount_percent ? ` · ${event.my_discount_percent}% off` : ' · standard ticket'}</Text></View>
      </View>}
      <Pressable testID={`event-rsvp-${event.event_id}`} accessibilityRole="button" disabled={busy} onPress={onRsvp} style={({ pressed }) => [styles.cta, event.going && styles.cancel, (pressed || busy) && styles.dim]}>
        {busy ? <ActivityIndicator color={event.going ? colors.text : colors.white} /> : <><Text style={[styles.ctaText, event.going && styles.cancelText]}>{event.going ? 'Cancel RSVP' : 'Count me in'}</Text><Ionicons name={event.going ? 'close-outline' : 'arrow-forward'} size={20} color={event.going ? colors.text : colors.white} /></>}
      </Pressable>
      <Text testID={`event-payment-note-${event.event_id}`} style={styles.footnote}>RSVP saves your place and ticket price. No payment is taken here.</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg }, hero: { backgroundColor: colors.text, padding: spacing['2xl'], gap: spacing.lg },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, kicker: { ...type.overline, color: colors.lime, letterSpacing: 1 },
  title: { ...type.h1, fontSize: 30, lineHeight: 35, color: colors.white }, heroCopy: { ...type.bodyLg, color: colors.white, opacity: 0.8 },
  body: { padding: spacing.xl, gap: spacing.md }, progressTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  count: { ...type.h1, color: colors.text }, target: { ...type.body, color: colors.textMuted }, track: { height: 6, backgroundColor: colors.bgMuted }, fill: { height: 6, backgroundColor: colors.limeDark },
  muted: { ...type.small, color: colors.textMuted }, priceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.lg },
  label: { ...type.overline, letterSpacing: 0.8, color: colors.textMuted }, price: { ...type.h2, color: colors.text, marginTop: spacing.xs },
  offer: { backgroundColor: colors.lime, padding: spacing.md }, offerText: { ...type.h3, color: colors.text }, offerCaption: { ...type.small, color: colors.text },
  venue: { flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.md, alignItems: 'center' }, venueText: { ...type.body, color: colors.textMuted, flex: 1 },
  receipt: { backgroundColor: colors.bgSoft, padding: spacing.md, flexDirection: 'row', gap: spacing.md, alignItems: 'center' }, receiptCopy: { flex: 1 }, receiptTitle: { ...type.h3, color: colors.text, marginBottom: 2 },
  cta: { backgroundColor: colors.coral, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', minHeight: 52, gap: spacing.md, padding: spacing.md }, ctaText: { ...type.h3, color: colors.white },
  cancel: { backgroundColor: colors.bgSoft, borderWidth: 1, borderColor: colors.border }, cancelText: { color: colors.text }, dim: { opacity: 0.55 }, footnote: { ...type.small, color: colors.textMuted, textAlign: 'center' },
});