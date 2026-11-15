import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendorPath = path.join(root, 'vendor', 'citeproc.js');
const vendor = fs.readFileSync(vendorPath, 'utf8');
if (/runtime placeholder/i.test(vendor) || !/globalThis\.CSL/.test(vendor)) {
  console.error('Full CSL runtime is not bundled. Run `npm install && npm run vendor:csl` before building the release ZIP.');
  process.exit(1);
}
const dist = path.join(root, 'dist', 'sourcecheck');
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
const files = [
  'manifest.json', 'background.js', 'popup.html', 'popup.js', 'popup.css', 'dashboard.html', 'dashboard.css', 'visual-polish.css', 'visual-refresh.css',
  'options.html', 'options.js', 'options.css', 'citations.js', 'citation-engine.js',
  'reference-library.js', 'research-quality.js', 'secure-backup.js', 'search.js', 'privacy-policy.html', 'LICENSES-CSL.md'
];
for (const file of files) fs.copyFileSync(path.join(root, file), path.join(dist, file));
for (const dir of ['icons', 'styles', 'vendor']) fs.cpSync(path.join(root, dir), path.join(dist, dir), { recursive: true });
const zipPath = path.join(root, 'dist', 'sourcecheck-v1.6-chrome-upload.zip');
fs.rmSync(zipPath, { force: true });
let zip;
if (process.platform === 'win32') {
  // Windows does not ship with the Unix `zip` executable. Use built-in PowerShell.
  const escapePowerShell = value => value.replaceAll("'", "''");
  const sourcePath = escapePowerShell(dist);
  const destinationPath = escapePowerShell(zipPath);
  const command = `$ErrorActionPreference = 'Stop'; $source = '${sourcePath}'; $destination = '${destinationPath}'; if (Test-Path -LiteralPath $destination) { Remove-Item -LiteralPath $destination -Force }; Compress-Archive -Path (Join-Path $source '*') -DestinationPath $destination -Force`;
  zip = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command], { stdio: 'inherit' });
} else {
  zip = spawnSync('zip', ['-qr', zipPath, '.'], { cwd: dist, stdio: 'inherit' });
}
if (zip.error || zip.status !== 0) {
  console.error('Could not create the ZIP archive. On Windows, verify PowerShell is available; on macOS/Linux, verify the `zip` command is installed.');
  process.exit(zip.status || 1);
}
console.log(`Built ${path.relative(root, zipPath)}`);
