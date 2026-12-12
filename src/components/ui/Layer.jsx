import { useEffect, useRef } from 'react';
import Icon from './Icon';
import { setNoticeHost } from '../../utils/notify.js';

/**
 * Modal layer on a native <dialog>: focus trap and Esc come from the browser.
 * Mobile: bottom sheet. Desktop: position given by `variant`. Back button: see useHashRoute.
 */
export default function Layer({ variant = 'modal', title, onClose, dirty = false, children }) {
  const ref = useRef(null);
  const titleId = `layer-${variant}`;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    // Forms start on the first field, not on the close button.
    if (variant === 'modal' || variant === 'side') {
      dialog?.querySelector('.layer-body :is(input, select, textarea):not(:disabled)')?.focus();
    }
    setNoticeHost(dialog);
    return () => {
      setNoticeHost(null);
      if (dialog?.open) dialog.close();
    };
  }, [variant]);

  // With typed data, leaving asks first.
  const requestClose = () => {
    if (dirty && !window.confirm('Descartar o que você digitou?')) return;
    onClose();
  };

  return (
    <dialog
      ref={ref}
      className={`layer layer--${variant}`}
      aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); requestClose(); }}
      onClick={(e) => { if (e.target === ref.current) requestClose(); }}
    >
      <div className="layer-box">
        <div className="layer-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="ib" aria-label="Fechar" onClick={requestClose}><Icon name="close" /></button>
        </div>
        <div className="layer-body">{children}</div>
      </div>
    </dialog>
  );
}
