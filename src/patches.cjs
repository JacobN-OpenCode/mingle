// Edits made to Signal's code in memory. Each must match exactly once.
// If a required patch stops matching, Mingle refuses to start; others just switch off.
const PAGE = 'bundles/preload/main.js';
const patches = [
  {
    // Signal's updater would run its own installer from inside Mingle.
    id: 'disable-updater',
    file: 'bundles/main.js',
    required: true,
    find: /return!\w+\.app\.isPackaged\|\|!\w+\.default\.get\(`updatesEnabled`\)/g,
    replace: 'return!0',
  },
  // Branding. `mingle` is the global set by brand.cjs.
  {
    id: 'brand-text',
    file: 'bundles/main.js',
    find: /(\w+\[(\w+)\]=\{messageformat:)(\w+\[\w+\]\?\?\w+\[\w+\]\?\?void 0)\}/g,
    replace: ([, start, key, text]) => `${start}mingle.text(${key},${text})}`,
  },
  {
    id: 'brand-title',
    file: 'bundles/main.js',
    find: /name:\w+\.productName,(?=resolvedTranslationsLocale:)/g,
    replace: 'name:`Mingle`,',
  },
  {
    id: 'brand-files',
    file: 'bundles/main.js',
    find: /interceptFileProtocol\(`file`,(\w+\(\{[^{}]*\}\))\)/g,
    replace: ([, handler]) => `interceptFileProtocol(\`file\`,mingle.files(${handler}))`,
  },
  {
    id: 'brand-tray',
    file: 'bundles/main.js',
    find: /\(0,\w+\.join\)\(\w+\.\w+\(\),`images`,`tray-icons`,\w+,(\w+)\)/g,
    replace: ([, name]) => `mingle.tray(${name})`,
  },
  {
    id: 'brand-icon',
    file: 'bundles/main.js',
    find: /=(?=\w+\.\w+\.isWindows\(\)\?\(0,\w+\.join\)\(\$,`build`,`icons`,`win`,`icon\.ico`\))/g,
    replace: '=mingle.icon?mingle.icon:',
  },
  {
    // Without its own ID, Windows files Mingle under Signal in the taskbar and notifications.
    id: 'brand-app-id',
    file: 'bundles/main.js',
    find: /`org\.whispersystems\.\$\{\w+\.name\}`/g,
    replace: 'mingle.appId',
  },

  // Notification clicks on Windows. See links.cjs.
  {
    id: 'notification-links',
    file: 'bundles/main.js',
    find: /launch:(\w+\.href)(?=,activationType:`protocol`)/g,
    replace: ([, link]) => `launch:mingle.notificationLink(${link})`,
  },
  {
    id: 'notification-clicks',
    file: 'bundles/main.js',
    find: /(function \w+\((\w+)\)\{for\(let (\w+) of )\2(?=\)\{let (\w+)=\w+\.\w+\(\3\);if\(\4!=null\)return \4\}return null\})/g,
    replace: ([, start, args]) => `${start}mingle.clickedLinks(${args})`,
  },

  // The Mingle page in Signal's settings, built from Signal's own components.
  {
    id: 'page-preload',
    file: 'bundles/main.js',
    find: /\(0,\w+\.join\)\(\$,`bundles`,`preload`,`wrapper\.js`\)/g,
    replace: 'mingle.preload',
  },
  {
    id: 'settings-page',
    file: PAGE,
    find: /(let (\w+);)(if\((\w+)\.page===\w+\.Profile\)\2=\w+\(\);else)/g,
    names: {
      layout: /=\(0,(\w+)\.jsxs\)\((\w+)\.Root,\{children:\[\(0,\1\.jsx\)\(\2\.Header,\{children:\(0,\1\.jsx\)\(\2\.Label,\{children:\w+\(`icu:Preferences__button--appearance`\)/g,
      react: /\((\w+)\.Fragment,\{children:\w+\},\w+\.page\)/g,
      select: /\(0,\w+\.jsx\)\((\w+)\.Root,\{symbol:`contrast`,label:\w+\(`icu:Preferences--theme`\)/g,
      section: /\(0,\w+\.jsx\)\((\w+)\.Group,\{children:\(0,\w+\.jsxs\)\((\w+),\{children:\[\(0,\w+\.jsx\)\(\w+\.Root,\{symbol:`globe`/g,
      row: /\(0,\w+\.jsx\)\((\w+),\{label:\w+\(`icu:deleteAccountHeader`\),description:\w+\(`icu:deleteAccountExplanation`\),action:\(0,\w+\.jsx\)\((\w+)\.Action,/g,
    },
    replace: ([, declare, content, rest, location], { layout: [, jsx, Page], react: [, React], select: [, Select], section: [, Sections, Section], row: [, Row, Button] }) =>
      `${declare}if(${location}.page===\`Mingle\`)${content}=(0,${jsx}.jsx)(mingle.Settings,{ui:{React:${React},Page:${Page},Sections:${Sections}.Group,Section:${Section},Select:${Select}.Root,Row:${Row},Button:${Button}.Action}});else ${rest}`,
  },
  {
    id: 'settings-link',
    file: PAGE,
    find: /\w+\?\(0,(\w+)\.jsx\)\((\w+),\{symbol:`bolt`,label:\w+\(`icu:Preferences__button--internal`\),current:(\w+)\.page===\w+\.Internal,onClick:\(\)=>(\w+)\(\{page:\w+\.Internal\}\)\}\):null/g,
    replace: ([all, jsx, Link, location, go]) =>
      `${all},(0,${jsx}.jsx)(\`div\`,{className:\`mingle-link\`,children:(0,${jsx}.jsx)(${Link},{symbol:\`palette\`,label:\`Mingle\`,current:${location}.page===\`Mingle\`,onClick:()=>${go}({page:\`Mingle\`})})})`,
  },
  {
    // Mingle leaves login startup to the official app, so this switch would do nothing.
    id: 'hide-login-switch',
    file: PAGE,
    find: /\w+&&(?=\(0,\w+\.jsx\)\(\w+\.Root,\{label:\w+\(`icu:autoLaunchDescription`\))/g,
    replace: '!1&&',
  },
];

function applyPatches(file, source, { safeMode = false, list = patches } = {}) {
  const results = [];
  for (const { id, file: target, required, find, names = {}, replace } of list) {
    if (target !== file || (safeMode && !required)) continue;
    // `names` finds the minified names a patch needs from elsewhere in the file.
    const matches = Object.fromEntries(Object.entries({ ...names, find }).map(([key, regex]) => [key, [...source.matchAll(regex)]]));
    const off = Object.keys(matches).filter((key) => matches[key].length !== 1);
    const ok = off.length === 0;
    if (ok) {
      const found = Object.fromEntries(Object.entries(matches).map(([key, [match]]) => [key, match]));
      const text = typeof replace === 'function' ? replace(found.find, found) : replace;
      source = source.slice(0, found.find.index) + text + source.slice(found.find.index + found.find[0].length);
    } else if (required) throw new Error(`Required patch "${id}" matched ${matches.find.length} times, expected 1`);
    results.push({ id, ok, ...(ok ? {} : { off: off.map((key) => `${key}: ${matches[key].length} matches`).join(', ') }) });
  }
  return { source, results };
}

module.exports = { PAGE, patches, applyPatches };
