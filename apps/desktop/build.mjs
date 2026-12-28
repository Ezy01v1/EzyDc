// Empaqueta el programa. Dirección de la web: EZYDC_APP_URL o "appUrl" de package.json.
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { build } from 'esbuild';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const installer = process.argv.includes('--installer');
const url = process.env.EZYDC_APP_URL || pkg.appUrl || (installer ? '' : 'http://localhost:5300');
if (!url) throw new Error('Falta la dirección de la web: rellena "appUrl" en apps/desktop/package.json o define EZYDC_APP_URL.');
if (installer && new URL(url).protocol !== 'https:' && !process.env.EZYDC_ALLOW_HTTP) throw new Error('El instalador necesita una dirección https://');

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
await build({
  entryPoints: ['src/main.ts', 'src/preload.ts'],
  outdir: 'dist',
  bundle: true,
  minify: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['electron'],
  define: { __APP_URL__: JSON.stringify(url), __VERSION__: JSON.stringify(pkg.version) },
});
copyFileSync('src/offline.html', 'dist/offline.html');
copyFileSync('build/icon.png', 'dist/icon.png');
copyFileSync('build/tray.png', 'dist/tray.png');
if (process.platform === 'win32') {
  const csc = join(process.env.SystemRoot ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  execFileSync(csc, ['/nologo', '/optimize+', `/out:${resolve('dist', 'ptt-monitor.exe')}`, resolve('src', 'ptt-monitor.cs')], { stdio: 'inherit' });
}
console.log(`Programa preparado para ${url}`);
