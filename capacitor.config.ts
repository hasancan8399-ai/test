import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.morvia.companion',
  appName: 'Morvia',
  webDir: 'dist',
  backgroundColor: '#080B14',
  server: {
    androidScheme: 'https'
  },
  ios: {
    contentInset: 'automatic',
    preferredContentMode: 'mobile',
    backgroundColor: '#080B14'
  },
  android: {
    backgroundColor: '#080B14',
    allowMixedContent: false
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#080B14'
    },
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#080B14',
      showSpinner: false
    }
  }
};

export default config;
