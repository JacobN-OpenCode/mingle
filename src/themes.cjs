const fs = require('node:fs');
const path = require('node:path');

function parseTheme(text) {
  const theme = JSON.parse(text);
  if (typeof theme?.name !== 'string' || !theme.name.trim()) throw new Error('A theme needs a "name"');
  if (![undefined, 'dark', 'light'].includes(theme.mode)) throw new Error('"mode" must be "dark" or "light"');
  const vars = theme.vars ?? {};
  for (const [key, value] of Object.entries(vars)) {
    if (!/^--[\w-]+$/.test(key)) throw new Error(`"${key}" is not a CSS variable name`);
    if (typeof value !== 'string' || /[;{}]/.test(value)) throw new Error(`"${key}" has an invalid value`);
  }
  const css = [theme.css ?? ''].flat();
  if (css.some((part) => typeof part !== 'string')) throw new Error('"css" must be text or a list of text');
  return { name: theme.name.trim(), mode: theme.mode, vars, css: css.join('\n') };
}

function themeToCss({ mode, vars, css }) {
  // Signal puts .dark-theme or .light-theme on the body, so a dark theme steps aside in light mode.
  const scope = mode ? `body.${mode}-theme` : ':root, body';
  const lines = Object.entries(vars).map(([key, value]) => `  ${key}: ${value} !important;`);
  return [lines.length ? `${scope} {\n${lines.join('\n')}\n}` : '', css].filter(Boolean).join('\n');
}

function openThemes(userDir) {
  const read = (dir, builtIn) =>
    !fs.existsSync(dir)
      ? []
      : fs
          .readdirSync(dir)
          .filter((file) => file.endsWith('.json'))
          .flatMap((file) => {
            try {
              const theme = parseTheme(fs.readFileSync(path.join(dir, file), 'utf8'));
              return [{ ...theme, id: (builtIn ? '' : 'user-') + path.basename(file, '.json'), builtIn, file: path.join(dir, file) }];
            } catch (error) {
              console.error(`[mingle] skipped theme ${file}: ${error.message}`);
              return [];
            }
          });
  const list = () => [...read(path.join(__dirname, 'themes'), true), ...read(userDir, false)];
  return {
    list,
    find: (id) => list().find((theme) => theme.id === id),
    add(text) {
      const theme = parseTheme(text);
      const slug = theme.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'theme';
      fs.mkdirSync(userDir, { recursive: true });
      fs.writeFileSync(path.join(userDir, `${slug}.json`), JSON.stringify(theme, null, 2));
      return `user-${slug}`;
    },
    remove(id) {
      const theme = list().find((item) => item.id === id && !item.builtIn);
      if (theme) fs.rmSync(theme.file);
    },
  };
}

module.exports = { parseTheme, themeToCss, openThemes };
