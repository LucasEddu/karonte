import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';
import { getNotices, getNoticeHost, subscribeNotices, dismissNotice } from '../../utils/notify.js';

function Notice({ notice }) {
  const [paused, setPaused] = useState(false);
  const isError = notice.kind === 'error';

  useEffect(() => {
    if (isError || paused) return undefined;
    const timer = setTimeout(() => dismissNotice(notice.id), 8000);
    return () => clearTimeout(timer);
  }, [isError, paused, notice.id]);

  return (
    <div
      className={`notice notice--${notice.kind}`}
      role={isError ? 'alert' : 'status'}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <Icon name={isError ? 'alert' : 'check'} />
      <span>{notice.text}</span>
      {notice.action ? (
        <button type="button" className="btn-link" onClick={() => { dismissNotice(notice.id); notice.action.run(); }}>{notice.action.label}</button>
      ) : null}
      <button type="button" className="ib" aria-label="Fechar aviso" onClick={() => dismissNotice(notice.id)}><Icon name="close" small /></button>
    </div>
  );
}

export default function Notices() {
  const notices = useSyncExternalStore(subscribeNotices, getNotices);
  const host = useSyncExternalStore(subscribeNotices, getNoticeHost);
  return createPortal(<div className="notices">{notices.map((n) => <Notice key={n.id} notice={n} />)}</div>, host || document.body);
}
