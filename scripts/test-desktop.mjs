#!/usr/bin/env node
// Static verification of the desktop app packaging and app icon set.
// Checks the icon files, dimensions, ICO sizes, web manifest/index links,
// desktop entry, Rust window-icon/subsystem wiring and release packaging.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..');
let failed = 0;
const ok = (cond, msg) => {
  if (cond) console.log('ok   ' + msg);
  else { console.error('FAIL ' + msg); failed += 1; }
};
const read = (p) => readFileSync(join(repo, p));
const text = (p) => read(p).toString('utf8');
const pngSize = (p) => {
  const b = read(p);
  if (b.length < 24 || b.toString('ascii', 1, 4) !== 'PNG') return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};

const pngs = [
  ['docs/assets/rubhysant-icon.png', 512],
  ['docs/assets/rubhysant-icon-256.png', 256],
  ['web/assets/icon-512.png', 512],
  ['web/assets/icon-192.png', 192],
  ['web/assets/apple-touch-icon.png', 180],
  ['web/assets/icon-32.png', 32],
  ['web/assets/icon-16.png', 16],
];
for (const [path, size] of pngs) {
  ok(existsSync(join(repo, path)), `${path} exists`);
  if (!existsSync(join(repo, path))) continue;
  const dim = pngSize(path);
  ok(dim && dim.w === size && dim.h === size, `${path} is ${size}x${size} (got ${dim ? dim.w + 'x' + dim.h : 'not a PNG'})`);
}
const svg = text('docs/assets/rubhysant-icon.svg');
ok(svg.includes('<svg') && svg.includes('viewBox="0 0 512 512"'), 'docs/assets/rubhysant-icon.svg is a 512 viewBox SVG');
ok(text('web/assets/icon.svg') === svg, 'web/assets/icon.svg matches the canonical icon SVG');

const ico = read('docs/assets/rubhysant-icon.ico');
ok(ico.length > 6 && ico.readUInt16LE(0) === 0 && ico.readUInt16LE(2) === 1, 'rubhysant-icon.ico has an ICO header');
const icoCount = ico.length > 6 ? ico.readUInt16LE(4) : 0;
const icoSizes = [];
for (let i = 0; i < icoCount; i++) {
  const off = 6 + i * 16;
  if (off + 2 <= ico.length) icoSizes.push((ico[off] === 0 ? 256 : ico[off]));
}
for (const s of [16, 32, 48, 64, 128, 256]) ok(icoSizes.includes(s), `rubhysant-icon.ico carries ${s}px`);
ok(read('web/assets/favicon.ico').equals(ico), 'web/assets/favicon.ico matches the ICO asset');
const icns = read('docs/assets/rubhysant-icon.icns');
ok(icns.length > 8 && icns.toString('ascii', 0, 4) === 'icns', 'docs/assets/rubhysant-icon.icns has an ICNS header');
const rgba = read('crates/rubhysant-desktop/assets/icon-64.rgba');
ok(rgba.length === 64 * 64 * 4, 'desktop embedded icon-64.rgba is 64x64 RGBA (16384 bytes)');

const manifest = JSON.parse(text('web/assets/manifest.json'));
ok(manifest.name && manifest.short_name && manifest.start_url === '/' && manifest.display === 'standalone', 'web/assets/manifest.json has name, short_name, start_url and standalone display');
ok((manifest.icons || []).some((i) => i.src === '/assets/icon-192.png' && i.sizes === '192x192'), 'manifest lists the 192px icon');
ok((manifest.icons || []).some((i) => i.src === '/assets/icon-512.png' && i.sizes === '512x512'), 'manifest lists the 512px icon');
for (const icon of manifest.icons || []) ok(existsSync(join(repo, 'web', icon.src.replace(/^\//, ''))), `manifest icon ${icon.src} exists in web/`);

const html = text('web/index.html');
for (const needle of ['/assets/icon-32.png', '/assets/favicon.ico', '/assets/apple-touch-icon.png', '/assets/manifest.json', '/assets/favicon.svg']) {
  ok(html.includes(needle), `web/index.html links ${needle}`);
}
const readme = text('README.md');
ok(readme.includes('docs/assets/rubhysant-icon.png'), 'README embeds the app icon');
ok(readme.includes('rubhysant.desktop') || readme.includes('desktop entry'), 'README mentions the desktop entry/icon packaging');

const desktopEntry = text('packaging/rubhysant.desktop');
for (const line of ['Type=Application', 'Name=RUBHYSANT', 'Exec=rubhysant', 'Icon=rubhysant', 'Terminal=false', 'Categories=Game;PuzzleGame;']) {
  ok(desktopEntry.split('\n').some((l) => l.trim() === line), `packaging/rubhysant.desktop has ${line}`);
}

const desktopLib = text('crates/rubhysant-desktop/src/lib.rs');
ok(desktopLib.includes('with_window_icon') && desktopLib.includes('Icon::from_rgba'), 'desktop shell sets the native window icon via tao');
ok(desktopLib.includes('include_bytes!("../assets/icon-64.rgba")'), 'desktop shell embeds the icon bytes');
const cliMain = text('crates/rubhysant-cli/src/main.rs');
ok(cliMain.includes('windows_subsystem = "windows"'), 'Windows release binary uses the GUI subsystem');
ok(cliMain.includes('AttachConsole') && cliMain.includes('attach_console_for_cli'), 'Windows CLI commands reattach a parent console');
ok(cliMain.includes('desktop_log') && cliMain.includes('show_desktop_error'), 'desktop failures are logged and shown in a dialog');

const release = text('.github/workflows/release.yml');
for (const needle of ['packaging/rubhysant.desktop', 'docs/assets/rubhysant-icon.png', 'docs/assets/rubhysant-icon.ico', '$DIR/rubhysant.desktop', '$dir/rubhysant.ico']) {
  ok(release.includes(needle), `release workflow packages ${needle}`);
}
const smoke = text('scripts/smoke-desktop.sh');
for (const needle of ['rubhysant.desktop', 'rubhysant.png', 'rubhysant.ico', 'web/assets/icon-192.png', 'web/assets/favicon.ico', 'web/assets/manifest.json', 'Terminal=false']) {
  ok(smoke.includes(needle), `smoke-desktop checks ${needle}`);
}

if (failed) {
  console.error(`test-desktop: ${failed} failure(s)`);
  process.exit(1);
}
console.log('test-desktop: ok');
