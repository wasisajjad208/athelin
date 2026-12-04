import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { apiPatch } from '../api';
import { AthlenEvent, eventDate } from '../events';
import { colors, spacing, type } from '../theme';

export function EventAnnouncement({ event, onUpdated }: { event: AthlenEvent; onUpdated: (event: AthlenEvent) => void }) {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('19:00');
  const [venue, setVenue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const publish = async () => {
    if (busy) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || venue.trim().length < 3) {
      setError('Enter a date (YYYY-MM-DD), time (HH:MM), and venue.'); return;
    }
    const value = new Date(`${date}T${time}:00+05:00`);
    if (Number.isNaN(value.getTime()) || value.getTime() <= Date.now()) { setError('Choose a future date and time.'); return; }
    setBusy(true); setError('');
    try { onUpdated(await apiPatch<AthlenEvent>(`/admin/events/${event.event_id}/announcement`, { starts_at: value.toISOString(), venue: venue.trim() })); }
    catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  };
  return <View style={styles.card}>
    <Text style={styles.title}>Party announcement</Text>
    {event.starts_at ? <Text testID="admin-event-announced-date" style={styles.body}>{eventDate(event.starts_at)} PKT · {event.venue}</Text> : !event.threshold_reached ? <Text testID="admin-event-announcement-locked" style={styles.body}>The date can be announced after {event.announcement_target} guests RSVP.</Text> : <>
      <Text style={styles.body}>The guest goal is reached. Publish the confirmed date and venue.</Text>
      <TextInput testID="admin-event-date" accessibilityLabel="Party date YYYY-MM-DD" value={date} onChangeText={setDate} placeholder="Date · YYYY-MM-DD" placeholderTextColor={colors.textMuted} style={styles.input} />
      <TextInput testID="admin-event-time" accessibilityLabel="Party time in Pakistan HH:MM" value={time} onChangeText={setTime} placeholder="Time · HH:MM (Pakistan)" placeholderTextColor={colors.textMuted} style={styles.input} />
      <TextInput testID="admin-event-venue" accessibilityLabel="Event venue" value={venue} onChangeText={setVenue} placeholder="Confirmed venue and address" placeholderTextColor={colors.textMuted} style={styles.input} />
      {!!error && <Text testID="admin-event-publish-error" style={styles.error}>{error}</Text>}
      <Pressable testID="admin-event-publish" onPress={publish} disabled={busy} style={styles.button}>{busy ? <ActivityIndicator color={colors.white} /> : <Text style={styles.buttonText}>Publish announcement</Text>}</Pressable>
    </>}
  </View>;
}
const styles = StyleSheet.create({
  card: { backgroundColor: colors.bgSoft, padding: spacing.lg, gap: spacing.md }, title: { ...type.h3, color: colors.text }, body: { ...type.body, color: colors.textMuted },
  input: { minHeight: 48, padding: spacing.md, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, ...type.bodyLg, color: colors.text },
  error: { ...type.body, color: colors.error }, button: { minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.text }, buttonText: { ...type.h3, color: colors.white },
});