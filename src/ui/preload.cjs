const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => (arg) => ipcRenderer.invoke(`mingle:${channel}`, arg);
contextBridge.exposeInMainWorld('mingle', {
  state: call('state'),
  setTheme: call('setTheme'),
  setCss: call('setCss'),
  importTheme: call('importTheme'),
  removeTheme: call('removeTheme'),
});
