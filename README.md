<img src="src/brand/icon.svg" width="72" alt="">

# Mingle

An unofficial mod for Signal Desktop, inspired by [Slick](https://github.com/3kh0/slick), 3kh0's mod for Slack.

Mingle runs your installed Signal inside its own Electron, so Signal's files are never changed. It isn't made, endorsed or supported by Signal.

**Early days.** Linking, messaging, themes and custom CSS work. Privacy features and plugins come next.

## Run it

Install [Signal Desktop](https://signal.org/download/) and Node 24, then:

```sh
npm install
npm start
```

Scan the code with your phone to link Mingle as a new device. It keeps its own profile, separate from Signal's. Linking and messaging have only been tested on Windows so far.

## Themes

Open **Settings > Mingle** in the app, or press `Ctrl+Alt+,` (`Cmd+Option+,` on Mac). Pick a theme, import one, or write CSS that applies as you type. A theme is a JSON file:

```jsonc
{
  "name": "Midnight",
  "mode": "dark", // optional: only apply in Signal's dark or light mode
  "vars": { "--axo-color-surface-primary": "#0d1020" },
  "css": ".NavTabs { opacity: 0.9; }" // optional
}
```

Themes can't load anything from the internet, so they can't leak your messages.

## If something breaks

Mingle starts in safe mode, without themes or CSS, after two failed launches in a row. To force it: `npm start -- --safe-mode`.

## Working on it

- `npm test` runs the unit tests.
- `npm run check` boots Mingle with a throwaway profile and tests it. It never uses your account.
- `npx electron scripts/make-icons.cjs` redraws the logo files in `src/brand`.
- `npm run check:signal` checks that Mingle's patches and themes still fit your installed Signal. GitHub runs it daily on the latest release.

## Good to know

- Signal could restrict accounts that use modified clients. Use a spare number if you can.
- Mingle renames itself, not Signal: text about the Signal service, your account and safety warnings still says Signal.
- On Windows, Mingle adds a Start menu shortcut and one registry entry (`HKCU\Software\Classes\AppUserModelId\dev.mingle.app`) so the taskbar and notifications show the right name and icon.
- Signal's own updater is disabled inside Mingle. Keep the official app installed and updated.
- Set `MINGLE_SIGNAL_ASAR` if Signal is installed somewhere unusual.

## Credits

Mingle was inspired by [Slick](https://github.com/3kh0/slick) by [3kh0](https://github.com/3kh0). Signal Desktop is made by [Signal](https://github.com/signalapp/Signal-Desktop).

Licensed under AGPL-3.0.
