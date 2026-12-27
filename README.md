# Mingle

A client mod for Signal Desktop. It runs your installed Signal inside its own Electron, so Signal's files are never changed. Not affiliated with Signal.

**Early proof of concept.** It boots, links as its own device, sends and receives messages, and injects CSS. Themes, plugins and privacy features come next.

## Run it

Install [Signal Desktop](https://signal.org/download/) and Node 24, then:

```sh
npm install
npm start
```

Scan the code with your phone to link Mingle as a new device. It keeps its own profile, separate from Signal's. Linking and messaging have only been tested on Windows so far.

## Good to know

- Signal could restrict accounts that use modified clients. Use a spare number if you can.
- Signal's own updater is disabled inside Mingle. Keep the official app installed and updated.
- Set `MINGLE_SIGNAL_ASAR` if Signal is installed somewhere unusual.

AGPL-3.0. Inspired by [Slick](https://github.com/3kh0/slick).
