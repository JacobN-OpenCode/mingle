const $ = (id) => document.getElementById(id);

function show(state) {
  $('safe').hidden = !state.safeMode;
  $('theme').replaceChildren(
    new Option('None', 'none'),
    ...state.themes.map(({ id, name, mode }) => new Option(mode ? `${name} (${mode} mode only)` : name, id))
  );
  $('theme').value = state.theme;
  $('remove').hidden = state.themes.find(({ id }) => id === state.theme)?.builtIn !== false;
  if (document.activeElement !== $('css')) $('css').value = state.customCss;
  const off = state.patches.filter(({ ok }) => !ok).map(({ id }) => id);
  $('about').textContent = `Signal ${state.signalVersion}${off.length ? `. Not working with this version: ${off.join(', ')}` : ''}`;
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
run('state');
