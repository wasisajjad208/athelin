import { Alert, AlertButton, AlertOptions, Platform } from 'react-native';

type Dialog = { title: string; message?: string; buttons: AlertButton[]; options?: AlertOptions };
const queue: Dialog[] = [];
const listeners = new Set<() => void>();
export const dialogStore = {
  subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  snapshot: () => queue[0] ?? null,
  choose: (button?: AlertButton) => {
    const dialog = queue.shift();
    listeners.forEach((listener) => listener());
    if (button) button.onPress?.();
    else dialog?.options?.onDismiss?.();
  },
};

// Browser dialogs may be suppressed in embedded previews. Render an app dialog
// on web; keep accessible system alerts on iOS/Android.
export const appAlert = {
  alert: (title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) => {
    if (Platform.OS !== 'web') return Alert.alert(title, message, buttons, options);
    queue.push({ title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }], options });
    listeners.forEach((listener) => listener());
  },
};

export function confirm(title: string, message?: string,
  opts: { confirmText?: string; cancelText?: string; destructive?: boolean } = {}
): Promise<boolean> {
  return new Promise((resolve) => appAlert.alert(title, message, [
    { text: opts.cancelText ?? 'Cancel', style: 'cancel', onPress: () => resolve(false) },
    { text: opts.confirmText ?? 'OK', style: opts.destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
  ], { cancelable: true, onDismiss: () => resolve(false) }));
}

export function notify(title: string, message?: string): void {
  appAlert.alert(title, message);
}