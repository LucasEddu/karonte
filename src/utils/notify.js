// Tiny store for on-screen notices (replaces alert()). Errors stay until dismissed.
let items = [];
let seq = 0;
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());

// Open modal dialog, if any: notices render inside it, otherwise the top layer would cover them.
let host = null;
export const getNoticeHost = () => host;
export const setNoticeHost = (element) => { host = element; emit(); };

export const getNotices = () => items;
export const subscribeNotices = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
export const dismissNotice = (id) => { items = items.filter((n) => n.id !== id); emit(); };

function push(kind, text, action) {
  seq += 1;
  items = [...items.filter((n) => n.text !== text), { id: seq, kind, text, action }];
  emit();
  return seq;
}

export const notify = (text, action) => push('info', text, action);
export const notifyError = (text, action) => push('error', text, action);
