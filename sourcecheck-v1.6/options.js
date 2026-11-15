import { encryptBackup, decryptBackup } from './secure-backup.js';

const $ = id => document.getElementById(id);
const BACKUP_KEYS = [
  'sourcecheckSaved', 'sourcecheckProjects', 'sourcecheckEvidence', 'sourcecheckSettings',
  'sourcecheckSearchPresets', 'sourcecheckClaim', 'sourcecheckLastSearch',
  'sourcecheckAutoSearch', 'sourcecheckOnboardingComplete'
];

function download(name, type, content) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function applyTheme(theme = 'light') {
  const finalTheme = theme === 'system'
    ? (globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : theme;
  document.documentElement.dataset.theme = finalTheme;
}
function preferenceSubset(settings) {
  const keys = ['style', 'rows', 'sort', 'fromYear', 'oaOnly', 'articlesOnly', 'theme', 'libraryView', 'libraryColumns'];
  return Object.fromEntries(keys.filter(key => settings[key] !== undefined).map(key => [key, settings[key]]));
}
async function publishSyncPreferences(settings) {
  if (!settings.syncPreferences) {
    try { await chrome.storage.sync.remove('sourcecheckSyncedPreferences'); } catch { /* Chrome Sync can be unavailable in some profiles. */ }
    return;
  }
  try {
    const { sourcecheckSearchPresets = [] } = await chrome.storage.local.get('sourcecheckSearchPresets');
    const presets = sourcecheckSearchPresets.slice(0, 10).map(p => ({
      id: String(p.id || ''), name: String(p.name || '').slice(0, 60), query: String(p.query || '').slice(0, 240),
      options: p.options || {}, updatedAt: Number(p.updatedAt || 0)
    }));
    await chrome.storage.sync.set({ sourcecheckSyncedPreferences: {
      settings: preferenceSubset(settings), presets, updatedAt: Number(settings.updatedAt || Date.now())
    } });
    $('backupStatus').textContent = 'Preference sync is enabled. Only preferences and saved search presets are included; your research library stays local.';
  } catch (error) {
    $('backupStatus').textContent = `Chrome Sync could not save preferences: ${error.message || 'unavailable'}. You can still use local settings and encrypted backups.`;
  }
}
async function load() {
  const { sourcecheckSettings = {} } = await chrome.storage.local.get('sourcecheckSettings');
  let settings = sourcecheckSettings;
  if (settings.syncPreferences && chrome.storage.sync) {
    try {
      const { sourcecheckSyncedPreferences: remote } = await chrome.storage.sync.get('sourcecheckSyncedPreferences');
      if (remote && Number(remote.updatedAt || 0) > Number(settings.updatedAt || 0)) {
        settings = { ...settings, ...(remote.settings || {}), syncPreferences: true, updatedAt: remote.updatedAt };
        await chrome.storage.local.set({ sourcecheckSettings: settings });
        if (Array.isArray(remote.presets)) await chrome.storage.local.set({ sourcecheckSearchPresets: remote.presets.slice(0, 10) });
      }
    } catch { /* keep local settings if Chrome Sync is unavailable */ }
  }
  $('style').value = settings.style || 'apa'; $('rows').value = String(settings.rows || 10);
  $('sort').value = settings.sort || 'relevance'; $('fromYear').value = settings.fromYear || '';
  $('oaOnly').checked = Boolean(settings.oaOnly); $('articlesOnly').checked = settings.articlesOnly !== false;
  $('theme').value = settings.theme || 'light'; $('syncPreferences').checked = Boolean(settings.syncPreferences);
  applyTheme(settings.theme || 'light');
}

$('save').onclick = async () => {
  const { sourcecheckSettings = {} } = await chrome.storage.local.get('sourcecheckSettings');
  const settings = {
    ...sourcecheckSettings,
    style: $('style').value, rows: Number($('rows').value), sort: $('sort').value,
    fromYear: $('fromYear').value, oaOnly: $('oaOnly').checked, articlesOnly: $('articlesOnly').checked,
    theme: $('theme').value, syncPreferences: $('syncPreferences').checked, updatedAt: Date.now()
  };
  await chrome.storage.local.set({ sourcecheckSettings: settings }); applyTheme(settings.theme);
  await publishSyncPreferences(settings);
  $('savedMsg').textContent = 'Saved'; setTimeout(() => $('savedMsg').textContent = '', 1500);
};
$('theme').addEventListener('change', () => applyTheme($('theme').value));
$('syncPreferences').addEventListener('change', () => {
  $('backupStatus').textContent = $('syncPreferences').checked
    ? 'Save settings to opt in. Only preferences and saved search presets will sync.'
    : 'Save settings to turn preference sync off. Saved papers, notes, and evidence are never synced by this option.';
});

$('clearData').onclick = async () => {
  if (!confirm('Delete saved sources, settings, projects, notes, evidence, saved searches, and cached searches from this browser? Export a backup first if you need these records.')) return;
  await chrome.storage.local.clear();
  $('savedMsg').textContent = 'Local data deleted.'; await load();
};

$('exportEncryptedBackup').addEventListener('click', async () => {
  const passphrase = $('backupPassphrase').value;
  if (passphrase.length < 10) { $('backupStatus').textContent = 'Use a passphrase with at least 10 characters. Keep it somewhere safe; SourceCheck does not store it.'; $('backupPassphrase').focus(); return; }
  $('backupStatus').textContent = 'Encrypting local research data…';
  try {
    const source = await chrome.storage.local.get(BACKUP_KEYS);
    const payload = Object.fromEntries(BACKUP_KEYS.filter(key => source[key] !== undefined).map(key => [key, source[key]]));
    const encrypted = await encryptBackup(payload, passphrase);
    const date = new Date().toISOString().slice(0, 10);
    download(`sourcecheck-encrypted-backup-${date}.sourcecheck`, 'application/octet-stream', JSON.stringify(encrypted));
    $('backupStatus').textContent = 'Encrypted backup exported. Store the file and passphrase separately; you need both to restore it.';
  } catch (error) { $('backupStatus').textContent = `Backup export failed: ${error.message}`; }
});
$('importEncryptedBackup').addEventListener('click', () => $('encryptedBackupFile').click());
$('encryptedBackupFile').addEventListener('change', async event => {
  const file = event.target.files?.[0]; if (!file) return;
  const passphrase = $('backupPassphrase').value;
  if (!passphrase) { $('backupStatus').textContent = 'Enter the passphrase for this backup first.'; event.target.value = ''; $('backupPassphrase').focus(); return; }
  $('backupStatus').textContent = 'Decrypting backup…';
  try {
    const encrypted = JSON.parse(await file.text());
    const payload = await decryptBackup(encrypted, passphrase);
    const valid = Object.fromEntries(BACKUP_KEYS.filter(key => Object.hasOwn(payload, key)).map(key => [key, payload[key]]));
    if (!Array.isArray(valid.sourcecheckSaved || []) || !Array.isArray(valid.sourcecheckProjects || []) || !Array.isArray(valid.sourcecheckEvidence || [])) throw new Error('Backup data fields are invalid.');
    if (!confirm('Restore this encrypted backup? This replaces SourceCheck data in this browser. Export your current data first if you want to keep it.')) { $('backupStatus').textContent = 'Restore cancelled; existing data was not changed.'; return; }
    await chrome.storage.local.remove([...BACKUP_KEYS, 'sourcecheckCache']);
    await chrome.storage.local.set(valid);
    $('backupStatus').textContent = 'Backup restored. Reload the SourceCheck extension or dashboard to use the restored library.';
    await load();
  } catch (error) {
    $('backupStatus').textContent = `Restore failed: ${error.message || 'The backup could not be read.'}`;
  } finally { event.target.value = ''; }
});

load();
