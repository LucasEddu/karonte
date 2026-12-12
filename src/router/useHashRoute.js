import { useCallback, useEffect, useRef, useState } from 'react';
import { parseHash, buildHash, shouldReplace, historyEntry } from './routes.js';
import { createLayerExit } from './layerExit.js';

const read = () => parseHash(window.location.hash);

/**
 * Hash router plus the single "layer" (add menu, transaction dialog, assistant, bell,
 * account, project selector). A layer owns one history entry, so Back closes it (D4).
 */
export function useHashRoute() {
  const [location, setLocation] = useState(read);
  const [layer, setLayer] = useState(null);
  const openerRef = useRef(null);
  const depthRef = useRef(Number(window.history.state?.depth) || 0);
  const [layerExit] = useState(() => createLayerExit(window.history));

  useEffect(() => {
    const sync = () => {
      layerExit.settle();
      depthRef.current = Number(window.history.state?.depth) || 0;
      setLocation(read());
      if (!window.history.state?.layer) setLayer(null);
    };
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, [layerExit]);

  // Focus goes back to whoever opened the layer.
  useEffect(() => {
    if (layer || !openerRef.current) return;
    const el = openerRef.current;
    openerRef.current = null;
    if (el.isConnected) el.focus();
  }, [layer]);

  const openLayer = useCallback((name) => {
    if (!window.history.state?.layer) {
      openerRef.current = document.activeElement;
      window.history.pushState({ ...window.history.state, layer: true }, '');
    }
    setLayer(name);
  }, []);

  const closeLayer = useCallback(() => {
    setLayer(null);
    layerExit.leave();
  }, [layerExit]);

  const navigate = useCallback((path, { period, replace } = {}) => {
    const current = read();
    const hash = buildHash(path, period === undefined ? current.month : period);
    const onLayer = Boolean(window.history.state?.layer);
    const useReplace = onLayer || (replace ?? shouldReplace(current.path, path));
    if (!useReplace && hash === window.location.hash) return;
    const entry = historyEntry({ onLayer, replace: useReplace, depth: depthRef.current });
    depthRef.current = entry.depth;
    window.history[entry.method]({ depth: entry.depth }, '', hash);
    if (onLayer) {
      openerRef.current = null;
      setLayer(null);
    }
    setLocation(read());
  }, []);

  /** "‹ Voltar": uses history when there is one inside the app. */
  const goBack = useCallback((fallback) => {
    if (depthRef.current > 0) window.history.back();
    else navigate(fallback, { replace: true });
  }, [navigate]);

  return { path: location.path, period: location.month, layer, openLayer, closeLayer, navigate, goBack };
}
