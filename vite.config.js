import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { offlineShellPlugin } from './scripts/offline-shell-plugin';

// Detect if running on Replit
const isReplit = Boolean(process.env.REPL_ID);

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), offlineShellPlugin()],
  server: {
    host: '0.0.0.0',
    watch: {
      // Internal templates can contain tsconfig/index files; they are not app inputs.
      ignored: ['**/.local/**', '**/.agents/**', '**/attached_assets/**'],
    },
    // Replit needs allowedHosts for its dynamic hostnames
    ...(isReplit && {
      allowedHosts: true,
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      },
    }),
  },
  // Handle SPA routing - serve index.html for all routes
  appType: 'spa',
});
