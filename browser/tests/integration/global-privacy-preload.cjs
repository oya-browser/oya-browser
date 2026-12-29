/** Only the local Settings fixture receives these guarded methods. The HTTPS page has no preload. */
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('privacyFixture', {
  getUiPreferences: () => ipcRenderer.invoke('get-ui-preferences'),
  saveUiPreferences: (payload) => ipcRenderer.invoke('save-ui-preferences', payload),
  changed: (callback) => ipcRenderer.on('privacy-preference', (_event, value) => callback(value)),
});
