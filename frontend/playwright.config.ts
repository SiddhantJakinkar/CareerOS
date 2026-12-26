import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4191';
export default defineConfig({
  testDir: './e2e',
  workers: 3,
  outputDir: './node_modules/.tmp/browser-results',
  use: { baseURL, channel: process.env.CI ? undefined : 'chrome' },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4191 --strictPort --bypass-lock',
    env: { VITE_API_URL: '/api' },
    url: baseURL,
    timeout: 20000,
  },
});
