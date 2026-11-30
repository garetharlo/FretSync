import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.github.garetharlo.fretsync',
  appName: 'FretSync',
  webDir: 'dist',
  plugins: {
    // Android 15+ draws apps edge to edge. 'native' hands the page the real bar sizes as env(safe-area-inset-*) (the page already
    // sets viewport-fit=cover); older web views are padded natively instead. The page applies the insets in src/fresh.css.
    SystemBars: {
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
      // Night is the app's usual look: light status bar icons. The page switches this when the day theme is chosen (src/app/appMode.ts).
      style: 'DARK'
    }
  }
};

export default config;

