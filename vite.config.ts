import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * BASE_PATH controls where the app is served from.
 *  - Local dev / custom domain:      "/" (default)
 *  - GitHub Pages project site:      "/<repository-name>/"
 * The GitHub Actions workflow sets it automatically.
 */
const base = process.env.BASE_PATH ?? '/';
const version = process.env.npm_package_version ?? '0.0.0';

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    // `npm run dev:server`: forward API calls to the backend started with `dotnet run` in backend/VolvoSmart.Api.
    proxy: { '/api': 'http://127.0.0.1:5080' },
  },
  preview: { host: true, port: 4173 },
});
