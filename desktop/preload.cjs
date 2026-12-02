const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('freight', Object.freeze({
  list: () => ipcRenderer.invoke('quotes:list'),
  save: quote => ipcRenderer.invoke('quotes:save', quote),
  outcome: (id, value) => ipcRenderer.invoke('quotes:outcome', id, value),
  fetchRate: () => ipcRenderer.invoke('rates:fetch'),
  exportBackup: () => ipcRenderer.invoke('backup:export'),
  restoreBackup: () => ipcRenderer.invoke('backup:restore'),
  exportPdf: id => ipcRenderer.invoke('quotes:pdf', id),
}));
