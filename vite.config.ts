import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5178 },
  // Firestore (~580 kB) is its own chunk, loaded only when sync is configured.
  build: { chunkSizeWarningLimit: 650 },
});
