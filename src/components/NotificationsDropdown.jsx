import { useEffect, useState } from 'react';
import RouteLink from './ui/RouteLink';
import { getActivityLogsByScope } from '../services/activityService';
import { notificationText, notificationTarget } from '../utils/notificationText.js';

// Bell panel content: invites, news (unread) and recent activity. Opening it marks nothing as read.
export default function NotificationsPanel({
  invites = [], notifications = [], currentUser, activeProjectId, navigate,
  onAcceptInvite, onRejectInvite, onMarkAllRead,
}) {
  const [activities, setActivities] = useState([]);
  const unread = notifications.filter((n) => !n.read);

  useEffect(() => {
    let alive = true;
    getActivityLogsByScope(currentUser.uid, activeProjectId, 5)
      .then((list) => { if (alive) setActivities((list || []).slice(0, 5)); })
      .catch((err) => console.error(err));
    return () => { alive = false; };
  }, [currentUser.uid, activeProjectId]);

  const nothing = !invites.length && !unread.length && !activities.length;

  return (
    <div className="bell-panel">
      {invites.length ? (
        <section>
          <h3>Convites</h3>
          <ul>
            {invites.map((inv) => (
              <li key={inv.id}>
                <span>Você foi convidado para {inv.projectName || 'um projeto'}</span>
                <span className="row-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onAcceptInvite(inv)}>Aceitar</button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onRejectInvite(inv.id)}>Recusar</button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {unread.length ? (
        <section>
          <h3>Novidades</h3>
          <ul>
            {unread.map((n) => {
              const to = notificationTarget(n);
              return (
                <li key={n.id}>
                  {to ? <RouteLink to={to} navigate={navigate} className="menu-row">{notificationText(n)}</RouteLink> : <span>{notificationText(n)}</span>}
                </li>
              );
            })}
          </ul>
          <button type="button" className="btn-link" onClick={onMarkAllRead}>Marcar todas como lidas</button>
        </section>
      ) : null}
      {activities.length ? (
        <section>
          <h3>Atividade recente</h3>
          <ul>
            {activities.map((a) => (
              <li key={a.id}>
                <span>{a.message}</span>
                <small>{a.actorName ? `${a.actorName}, ` : ''}{new Date(a.createdAt).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</small>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {nothing ? <p className="muted">Nada novo por aqui</p> : null}
      <RouteLink to="/atividade" navigate={navigate} className="btn-link">Ver toda a atividade</RouteLink>
    </div>
  );
}
