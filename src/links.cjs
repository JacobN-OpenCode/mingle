// On Windows, clicking a notification opens a link. Signal's sgnl:// links open the official app,
// so Mingle's notifications use mingle:// instead.
// Websites can open mingle:// links too, so only the ones notifications need are accepted.
const ACTIONS = ['show-conversation', 'start-call-lobby', 'show-window', 'cancel-presenting'];
const swap = (from, to) => {
  const link = new RegExp(`^${from}(?=://(?:${ACTIONS.join('|')})/?(?:\\?|$))`);
  return (text) => text.replace(link, to);
};
const toMingle = swap('sgnl', 'mingle');
const toSignal = swap('mingle', 'sgnl');

module.exports = { toMingle, toSignal };
