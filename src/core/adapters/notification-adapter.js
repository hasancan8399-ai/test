/**
 * Haptics & Notification Adapter (Capacitor-ready with safe web fallbacks).
 */
export const haptics = {
  impact(style = 'light') {
    try {
      const capHaptics = window.Capacitor?.Plugins?.Haptics;
      if (capHaptics?.impact) {
        capHaptics.impact({ style: style.toUpperCase() }).catch(() => {});
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.vibrate && matchMedia('(pointer: coarse)').matches) {
        navigator.vibrate(style === 'heavy' ? 24 : style === 'medium' ? 14 : 8);
      }
    } catch {}
  },

  notification(type = 'success') {
    try {
      const capHaptics = window.Capacitor?.Plugins?.Haptics;
      if (capHaptics?.notification) {
        capHaptics.notification({ type: type.toUpperCase() }).catch(() => {});
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.vibrate && matchMedia('(pointer: coarse)').matches) {
        navigator.vibrate(type === 'success' ? [10, 40, 14] : [18]);
      }
    } catch {}
  }
};

export const notificationAdapter = {
  canNotify() {
    return typeof window !== 'undefined' && ('Notification' in window || !!window.Capacitor?.Plugins?.LocalNotifications);
  },

  getPermission() {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  },

  async requestPermission() {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    try {
      return await Notification.requestPermission();
    } catch {
      return 'denied';
    }
  },

  notify(title, body) {
    try {
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        new Notification(title, { body, icon: './icons/icon-192.png' });
        return true;
      }
    } catch {}
    return false;
  }
};
