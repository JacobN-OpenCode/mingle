<img src="src/brand/icon.svg" width="72" alt="">

# Mingle

An unofficial mod for Signal Desktop, with themes and custom CSS. Inspired by [Slick](https://github.com/3kh0/slick), 3kh0's mod for Slack.

Mingle runs the Signal you already have installed inside its own app, and never changes Signal's files. It isn't made, endorsed or supported by Signal.

> [!WARNING]
> This is an early version. Signal could restrict accounts that use modified clients, so use a spare number if you can.

## Install

You need [Signal Desktop](https://signal.org/download/), [Git](https://git-scm.com) and [Node 24](https://nodejs.org).

```sh
git clone https://github.com/hippogriff101/mingle
cd mingle
npm install
npm start
```

Then scan the code with your phone to link Mingle as a new device. Your chats in the official app stay separate.

**To update:** quit Mingle, then run `git pull`, `npm install` and `npm start`. Keep the official Signal app updated too, as Mingle uses it.

## Themes

Open **Settings > Mingle**, or press `Ctrl+Alt+,` (`Cmd+Option+,` on Mac). Pick a theme, import one, or write your own CSS and see it as you type.

A theme is a JSON file. Only `name` is required:

```json
{
  "name": "Midnight",
  "mode": "dark",
  "vars": { "--axo-color-surface-primary": "#0d1020" },
  "css": ".NavTabs { opacity: 0.9; }"
}
```

`mode` limits a theme to Signal's `dark` or `light` mode. Themes can't load anything from the internet, so they can't leak your messages.

## Known issues

- On Windows, clicking a notification opens the official Signal app instead of Mingle.
- Linking and messaging have only been tested on Windows. Mingle starts and passes its checks on Mac, and Linux is untested.

## Help

- **Mingle won't start properly:** run `npm start -- --safe-mode` to turn off themes and CSS. This also happens by itself after two failed launches in a row.
- **Mingle can't find Signal:** set `MINGLE_SIGNAL_ASAR` to the path of Signal's `app.asar`.

## Development

| Command | What it does |
| --- | --- |
| `npm test` | Runs the unit tests |
| `npm run check` | Starts Mingle with a throwaway profile and tests it |
| `npm run check:signal` | Checks that Mingle still fits your version of Signal |
| `npx electron scripts/make-icons.cjs` | Redraws the logo files |

On Windows, Mingle also adds a Start menu shortcut and a registry entry (`HKCU\Software\Classes\AppUserModelId\dev.mingle.app`) for its name and icon.

## Credits

- **[Slick](https://github.com/3kh0/slick)** by [3kh0](https://github.com/3kh0) is the inspiration for Mingle.
- **[Jacob Navaratne](https://github.com/JacobNavaratne)** helped with development and tested Mingle on Mac.
- **[Signal Desktop](https://github.com/signalapp/Signal-Desktop)** is made by Signal.

Mingle is made by [Freddie Yershon](https://github.com/hippogriff101) and licensed under [AGPL-3.0](LICENSE).
