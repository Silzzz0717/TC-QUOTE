const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const { join } = require('node:path');
const { readFile, writeFile } = require('node:fs/promises');
const { mkdirSync } = require('node:fs');
const { pathToFileURL } = require('node:url');

let store;
let window;
const load = name => import(pathToFileURL(join(__dirname, '..', 'src', name)).href);
const invoke = (name, fn) => ipcMain.handle(name, async (_event, ...args) => fn(...args));

app.whenReady().then(async () => {
  const { QuoteStore } = await load('store.mjs');
  mkdirSync(app.getPath('userData'), { recursive: true });
  store = new QuoteStore(join(app.getPath('userData'), 'quotes.sqlite'));
  invoke('quotes:list', () => store.list());
  invoke('quotes:save', quote => store.save(quote));
  invoke('quotes:outcome', (id, outcome) => store.setOutcome(id, outcome));
  invoke('rates:fetch', async () => (await load('rate.mjs')).fetchUsdCad());
  invoke('backup:export', async () => {
    const { filePath, canceled } = await dialog.showSaveDialog(window, { defaultPath: 'freight-quotes-backup.json', filters: [{ name: 'JSON backup', extensions: ['json'] }] });
    if (canceled) return null;
    await writeFile(filePath, JSON.stringify(store.exportBackup(), null, 2), 'utf8');
    return filePath;
  });
  invoke('backup:restore', async () => {
    const { filePaths, canceled } = await dialog.showOpenDialog(window, { properties: ['openFile'], filters: [{ name: 'JSON backup', extensions: ['json'] }] });
    if (canceled) return null;
    const data = JSON.parse(await readFile(filePaths[0], 'utf8'));
    // Validate before touching either the current database or the backup location.
    const { validateQuote } = await load('domain.mjs');
    if (data?.format !== 'freight-quotes-backup' || data?.version !== 1 || !Array.isArray(data?.quotes)) throw new Error('备份格式或版本不受支持');
    data.quotes.forEach(validateQuote);
    const safePath = join(app.getPath('userData'), `quotes-before-restore-${Date.now()}.sqlite`);
    await store.db.backup(safePath);
    return { count: store.restoreBackup(data), safetyBackup: safePath };
  });
  invoke('quotes:pdf', async id => {
    const quote = store.get(id);
    if (!quote) throw new Error('报价不存在');
    const { filePath, canceled } = await dialog.showSaveDialog(window, { defaultPath: `${quote.code}.pdf`, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (canceled) return null;
    const pdf = await window.webContents.printToPDF({ printBackground: true, pageSize: 'A4' });
    await writeFile(filePath, pdf);
    return filePath;
  });
  window = new BrowserWindow({ width: 1440, height: 960, minWidth: 900, minHeight: 650,
    webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  if (process.env.VITE_DEV_SERVER_URL) await window.loadURL(process.env.VITE_DEV_SERVER_URL);
  else await window.loadFile(join(__dirname, '..', 'dist', 'renderer', 'index.html'));
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { if (store) { store.close(); store = null; } });
