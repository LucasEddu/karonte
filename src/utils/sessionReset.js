/**
 * The page is reloaded when a session ends or is swapped, so nothing from the previous
 * user survives in memory. Not during a login/sign-up attempt: a blocked account signs in
 * and out inside it, and the reload would erase the error message.
 */
export const shouldResetSession = (previousUid, nextUid, authInFlight) =>
  Boolean(previousUid) && previousUid !== nextUid && !authInFlight;

export function resetSession(win = window) {
  Object.keys(win.sessionStorage)
    .filter((key) => key.startsWith('karonte_'))
    .forEach((key) => win.sessionStorage.removeItem(key));
  // Without the hash this is a full navigation, not a fragment change.
  win.location.replace(win.location.pathname + win.location.search);
}
