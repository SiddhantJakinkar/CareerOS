// Measure every JS file in the cold route's static import graph, counting shared files once.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const dist = new URL('../dist/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('.vite/manifest.json', dist), 'utf8'));
const app = ['src/AccountApp.tsx'];
const workspace = [...app, 'src/components/layout/AppLayout.tsx'];
const routes = [
  ['Landing', ['src/pages/LandingPage.tsx'], 125000],
  ['Login', [...app, 'src/pages/auth/LoginPage.tsx'], 185000],
  ['Dashboard', [...workspace, 'src/pages/dashboard/DashboardPage.tsx'], 180000],
  ['Reports', [...workspace, 'src/pages/reports/ReportsPage.tsx'], 180000],
];

for (const [route, modules, limit] of routes) {
  const files = new Set();
  function visit(key) {
    const chunk = manifest[key];
    if (!chunk) throw new Error('Missing build entry ' + key);
    if (files.has(chunk.file)) return;
    files.add(chunk.file);
    chunk.imports?.forEach(visit);
  }
  ['index.html', ...modules].forEach(visit);
  let raw = 0, gzip = 0;
  for (const path of files) {
    const js = readFileSync(new URL(path, dist));
    raw += js.length;
    gzip += gzipSync(js).length;
  }
  console.log(route, { raw, gzip, limit });
  if (gzip > limit && !process.argv.includes('--report-only')) {
    console.error(route + ' is over its compressed JS budget by ' + (gzip - limit) + ' bytes.');
    process.exitCode = 1;
  }
}
