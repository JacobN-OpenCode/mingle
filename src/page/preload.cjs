// Runs in Signal's main window just before Signal's own preload, which it then loads.
const fs = require('node:fs');
const path = require('node:path');
const { ipcRenderer } = require('electron');
const { PAGE, applyPatches } = require('../patches.cjs');
const { createSettings } = require('./settings.cjs');

const { asar, safeMode } = ipcRenderer.sendSync('mingle:page');
const target = path.join(asar, PAGE);

// Signal's preload reads its main bundle as text, so patch it on the way through.
const { readFileSync } = fs;
fs.readFileSync = function (file, ...rest) {
  const source = readFileSync.call(this, file, ...rest);
  if (file !== target || typeof source !== 'string') return source;
  fs.readFileSync = readFileSync;
  const patched = applyPatches(PAGE, source, { safeMode });
  ipcRenderer.send('mingle:page-patches', patched.results);
  return patched.source;
};

globalThis.mingle = { Settings: createSettings((channel, arg) => ipcRenderer.invoke(`mingle:${channel}`, arg)) };
require(path.join(asar, 'bundles/preload/wrapper.js'));
