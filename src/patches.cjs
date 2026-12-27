// Edits made to Signal's code in memory. Each must match exactly once.
// If a required patch stops matching, Mingle refuses to start; others just switch off.
const patches = [
  {
    // Signal's updater would run its own installer from inside Mingle.
    id: 'disable-updater',
    file: 'bundles/main.js',
    required: true,
    find: /return!\w+\.app\.isPackaged\|\|!\w+\.default\.get\(`updatesEnabled`\)/g,
    replace: 'return!0',
  },
];

function applyPatches(file, source, { safeMode = false, list = patches } = {}) {
  const results = [];
  for (const patch of list) {
    if (patch.file !== file || (safeMode && !patch.required)) continue;
    const hits = source.match(patch.find)?.length ?? 0;
    const ok = hits === 1;
    if (ok) source = source.replace(patch.find, () => patch.replace);
    else if (patch.required) throw new Error(`Required patch "${patch.id}" matched ${hits} times, expected 1`);
    results.push({ id: patch.id, ok, hits });
  }
  return { source, results };
}

module.exports = { patches, applyPatches };
