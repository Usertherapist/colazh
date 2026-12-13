import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'app.colazh.collage',
  appName: 'Colazh',
  webDir: 'dist',
  backgroundColor: '#0c0c11',
  android: {
    allowMixedContent: false,
    backgroundColor: '#0c0c11',
  },
}

export default config
