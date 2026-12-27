import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

// Development server only for `tauri dev`: bound to this computer, fixed port.
export default defineConfig({
  plugins: [vue()],
  clearScreen: false,
  server: { host: '127.0.0.1', port: 1420, strictPort: true },
  build: { target: 'safari16', outDir: 'dist' },
  test: { environment: 'happy-dom', include: ['tests/**/*.test.ts'] },
});
