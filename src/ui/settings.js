const $ = (id) => document.getElementById(id);

const darkMode = window.matchMedia('(prefers-color-scheme: dark)');
let current;
let shown;

function show(state) {
  $('safe').hidden = !state.safeMode;
  current = state;
  const options = [
    new Option('None', 'none'),
    ...state.themes.map(({ id, name, mode }) => {
      const fits = !mode || (mode === 'dark') === darkMode.matches;
      const option = new Option(fits ? name : `${name} (${mode} mode only)`, id);
      option.disabled = !fits;
      return option;
    }),
  ];
  // Redrawing an unchanged list makes it flash.
  const list = options.map(({ outerHTML }) => outerHTML).join();
  if (list !== shown) $('theme').replaceChildren(...options);
  shown = list;
  $('theme').value = state.theme;
  $('remove').hidden = state.themes.find(({ id }) => id === state.theme)?.builtIn !== false;
  if (document.activeElement !== $('css')) $('css').value = state.customCss;
  const off = state.patches.filter(({ ok }) => !ok).map(({ id }) => id);
  $('about').textContent = `Mingle ${state.mingleVersion}, Signal ${state.signalVersion}${off.length ? `. Not working with this version: ${off.join(', ')}` : ''}`;
}

async function run(action, arg) {
  $('error').textContent = '';
  try {
    show(await window.mingle[action](arg));
  } catch (error) {
    $('error').textContent = error.message.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '');
  }
}

let timer;
const saveCss = () => {
  clearTimeout(timer);
  timer = undefined;
  return run('setCss', $('css').value);
};
$('css').addEventListener('input', () => {
  clearTimeout(timer);
  timer = setTimeout(saveCss, 300);
});
window.addEventListener('beforeunload', () => timer && saveCss());
$('theme').addEventListener('change', () => run('setTheme', $('theme').value));
$('remove').addEventListener('click', () => run('removeTheme', $('theme').value));
$('import').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async () => {
  const [file] = $('file').files;
  $('file').value = '';
  if (file) await run('importTheme', await file.text());
});
darkMode.addEventListener('change', () => current && show(current));
run('state');
