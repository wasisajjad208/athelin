import { useSyncExternalStore } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { dialogStore } from '../confirm';
import { colors, spacing, type } from '../theme';

export function DialogHost() {
  const dialog = useSyncExternalStore(dialogStore.subscribe, dialogStore.snapshot, () => null);
  if (Platform.OS !== 'web' || !dialog) return null;
  const cancel = () => {
    const button = dialog.buttons.find((b) => b.style === 'cancel');
    if (button) dialogStore.choose(button);
    else if (dialog.options?.cancelable) dialogStore.choose();
  };
  return (
    <Modal transparent visible animationType="fade" onRequestClose={cancel} testID="app-dialog">
      <View style={styles.root}>
        <Pressable testID="dialog-backdrop" style={styles.backdrop} onPress={cancel} accessibilityLabel="Dismiss dialog" />
        <View style={styles.card} accessibilityViewIsModal>
          <Text testID="dialog-title" accessibilityRole="header" style={styles.title}>{dialog.title}</Text>
          {!!dialog.message && <ScrollView><Text testID="dialog-message" style={styles.message}>{dialog.message}</Text></ScrollView>}
          <View style={styles.buttons}>
            {dialog.buttons.map((button, index) => (
              <Pressable key={index} testID={button.style === 'cancel' ? 'dialog-cancel' : 'dialog-confirm'}
                accessibilityRole="button" onPress={() => dialogStore.choose(button)}
                style={({ pressed }) => [styles.button, button.style === 'cancel' ? styles.cancel : button.style === 'destructive' ? styles.destructive : styles.primary, pressed && styles.pressed]}>
                <Text style={[styles.label, button.style === 'cancel' && styles.cancelLabel]}>{button.text}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.black, opacity: 0.45 },
  card: { width: '100%', maxWidth: 420, maxHeight: '80%', backgroundColor: colors.bg, padding: spacing['2xl'], gap: spacing.lg, borderWidth: 1, borderColor: colors.border },
  title: { ...type.h2, color: colors.text },
  message: { ...type.body, color: colors.textMuted },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  button: { minHeight: 48, flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  primary: { backgroundColor: colors.text }, destructive: { backgroundColor: colors.error }, cancel: { backgroundColor: colors.bgSoft },
  label: { ...type.h3, color: colors.white }, cancelLabel: { color: colors.text }, pressed: { opacity: 0.7 },
});