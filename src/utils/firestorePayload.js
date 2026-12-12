/**
 * Firestore rejects `undefined` field values (updateDoc/addDoc/setDoc throw
 * "Unsupported field value: undefined"). Drop them before writing; `null` is kept
 * because it is a valid value and is how a field is intentionally cleared.
 * Only the top level is cleaned (payloads here are flat).
 */
export const stripUndefined = (obj) => {
  const out = {};
  for (const [key, value] of Object.entries(obj || {})) {
    if (value !== undefined) out[key] = value;
  }
  return out;
};
