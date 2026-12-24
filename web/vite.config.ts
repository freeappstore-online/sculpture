import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pwaOptions } from '@freeappstore/sdk/pwa-config';

// human.bin is kept for offline use too, so figures can be made without a connection.
export default defineConfig({ plugins: [react(), tailwindcss(), VitePWA(pwaOptions({ workbox: { globPatterns: ['**/*.{js,css,html,png,svg,ico,woff2}', 'human.bin'] } }))] });
