// Ignores a second submit of the same form while the first one is still being saved.
export function createSubmitLock() {
  const busy = new Set();
  return async (key, task) => {
    if (busy.has(key)) return undefined;
    busy.add(key);
    try {
      return await task();
    } finally {
      busy.delete(key);
    }
  };
}
