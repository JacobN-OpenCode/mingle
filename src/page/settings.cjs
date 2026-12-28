// The Mingle page inside Signal's settings. `ui` holds Signal's own components.
const { NOTICE, REPO, SLICK } = require('../brand.cjs');

const TEXTAREA = {
  gridColumn: '1 / -1', // Signal's lists are grids
  boxSizing: 'border-box',
  width: '100%',
  minHeight: 220,
  padding: 12,
  border: 0,
  outline: 0,
  resize: 'vertical',
  background: 'none',
  color: 'inherit',
  font: '13px/1.5 ui-monospace, Consolas, monospace',
};

// Signal opens links like this in the browser. window.open does nothing here.
const openLink = (href) => Object.assign(document.createElement('a'), { href, target: '_blank', rel: 'noreferrer' }).click();

function pickFile(onText) {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json' });
  input.addEventListener('change', async () => input.files[0] && onText(await input.files[0].text()));
  input.click();
}

function createSettings(call) {
  // Themes follow Signal's own class on the body, so the list does too.
  const isDark = () => document.body.classList.contains('dark-theme');
  return function MingleSettings({ ui }) {
    const { React, Page, Sections, Section, Select, Row, Button } = ui;
    const h = React.createElement;
    const [state, setState] = React.useState();
    const [css, setCss] = React.useState('');
    const [error, setError] = React.useState('');
    const unsaved = React.useRef();
    const [dark, setDark] = React.useState(isDark);
    React.useEffect(() => {
      const observer = new MutationObserver(() => setDark(isDark()));
      observer.observe(document.body, { attributeFilter: ['class'] });
      setDark(isDark());
      return () => observer.disconnect();
    }, []);

    const run = async (channel, arg) => {
      setError('');
      try {
        const next = await call(channel, arg);
        setState(next);
        if (!unsaved.current) setCss(next.customCss);
      } catch (problem) {
        setError(problem.message.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, ''));
      }
    };
    const saveCss = () => {
      if (!unsaved.current) return;
      const { timer, text } = unsaved.current;
      clearTimeout(timer);
      unsaved.current = undefined;
      return run('setCss', text);
    };
    React.useEffect(() => {
      run('state');
      return () => void saveCss();
    }, []);
    if (!state) return null;

    const theme = state.themes.find(({ id }) => id === state.theme);
    const fits = ({ mode }) => !mode || (mode === 'dark') === dark;
    const themeLabel = (item) => (fits(item) ? item.name : `${item.name} (${item.mode} mode only)`);
    const { status, version, canInstall, failed } = state.update;
    const updateText = {
      idle: undefined,
      checking: 'Checking for updates…',
      current: 'You have the latest version',
      available: failed ? `Mingle ${version} didn’t download. Try again.` : `Mingle ${version} is available`,
      downloading: `Downloading Mingle ${version}. It will restart when it’s done.`,
      failed: 'Couldn’t check for updates. Try again later.',
      source: 'Started from source, so update it with git pull',
    }[status];
    const updateAction = {
      available: canInstall
        ? ['Update', () => (setState({ ...state, update: { ...state.update, status: 'downloading' } }), run('installUpdate'))]
        : ['How to update', () => openLink(`${REPO}#install`)],
      idle: ['Check for updates', () => run('checkUpdate')],
      current: ['Check again', () => run('checkUpdate')],
      failed: ['Try again', () => run('checkUpdate')],
    }[status];
    const until = state.signalExpires && new Date(state.signalExpires).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
    const signalText = [state.signalSkipped && `Signal ${state.signalSkipped} doesn’t work with this Mingle yet, so it’s using the last version that did.`, until && `This version works until ${until}.`].filter(Boolean).join(' ');
    const off = state.patches.filter(({ ok }) => !ok).map(({ id }) => id);
    return h(
      Page.Root,
      null,
      h(Page.Header, null, h(Page.Label, null, 'Mingle')),
      h(
        Page.Content,
        null,
        h(
          Sections,
          null,
          h(
            Section,
            { label: 'Themes', footerDescription: error ? h('span', { role: 'alert', style: { color: 'var(--axo-color-label-destructive)' } }, error) : undefined },
            h(Select, {
              symbol: 'palette',
              label: 'Theme',
              placeholder: '',
              value: theme?.id ?? 'none',
              description: theme && !fits(theme) ? `${theme.name} only works in ${theme.mode} mode, so it’s off for now` : undefined,
              onValueChange: (id) => {
                setState({ ...state, theme: id }); // Don't flash the old theme while saving.
                run('setTheme', id);
              },
              options: [
                { label: 'None', value: 'none' },
                ...state.themes.map((item) => ({ label: themeLabel(item), value: item.id, disabled: !fits(item) })),
              ],
            }),
            h(Row, {
              label: 'Import a theme',
              description: 'Add a theme from a JSON file',
              action: h(Button, { variant: 'subtle-secondary', onClick: () => pickFile((text) => run('importTheme', text)) }, 'Import'),
            }),
            theme?.builtIn === false &&
              h(Row, {
                label: `Remove ${theme.name}`,
                action: h(Button, { variant: 'subtle-destructive', onClick: () => run('removeTheme', theme.id) }, 'Remove'),
              })
          ),
          h(
            Section,
            { label: 'Custom CSS', footerDescription: 'Changes apply as you type.' },
            h('textarea', {
              'aria-label': 'Custom CSS',
              spellCheck: false,
              placeholder: '.NavTabs { opacity: 0.9; }',
              style: TEXTAREA,
              value: css,
              onChange: ({ target: { value } }) => {
                setCss(value);
                clearTimeout(unsaved.current?.timer);
                unsaved.current = { text: value, timer: setTimeout(saveCss, 300) };
              },
              onBlur: saveCss,
            })
          ),
          h(
            Section,
            { label: 'About' },
            h(Row, {
              label: `Mingle ${state.mingleVersion}`,
              description: updateText,
              action: updateAction && h(Button, { variant: 'subtle-secondary', onClick: updateAction[1] }, updateAction[0]),
            }),
            h(Row, { label: 'Mingle is a mod', description: NOTICE }),
            h(Row, {
              label: 'Source code',
              description: REPO.replace('https://', ''),
              action: h(Button, { variant: 'subtle-secondary', onClick: () => openLink(REPO) }, 'Open GitHub'),
            }),
            h(Row, {
              label: 'Inspired by Slick',
              description: '3kh0’s mod for Slack',
              action: h(Button, { variant: 'subtle-secondary', onClick: () => openLink(SLICK) }, 'Open Slick'),
            }),
            h(Row, { label: 'Running on Signal', description: signalText || undefined, action: state.signalVersion }),
            off.length > 0 && h(Row, { label: 'Not working with this version of Signal', description: off.join(', ') })
          )
        )
      )
    );
  };
}

module.exports = { createSettings };
