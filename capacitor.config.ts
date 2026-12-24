import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.erivobd.motionstudio',
  appName: 'Motion Studio',
  webDir: 'dist',
  android: {
    backgroundColor: '#061A14',
    allowMixedContent: true,
  },
};

export default config;
