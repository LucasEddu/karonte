import { useEffect, useRef } from 'react';
import Icon from '../components/ui/Icon';
import Layer from '../components/ui/Layer';
import RouteLink from '../components/ui/RouteLink';
import NotificationsPanel from '../components/NotificationsDropdown';
import ProjectSelector from '../components/ProjectSelectorDropdown';
import { DESTINATIONS, tabsFor, headingFor, documentTitle, shiftMonth } from '../router/routes.js';
import { roleLabel } from '../utils/permissions.js';
import { badgeCount, badgeText } from '../utils/notificationText.js';
import { THEME_OPTIONS } from '../utils/theme.js';
import '../styles/shell.css';

const monthName = (p, month = 'long') => new Date(p.year, p.month - 1, 1).toLocaleDateString('pt-BR', { month, year: 'numeric' }).replace('.', '');

function MonthNav({ period, onChange }) {
  const now = new Date();
  return (
    <div className="month-nav" role="group" aria-label="Mês">
      <button type="button" className="ib" aria-label="Mês anterior" onClick={() => onChange(shiftMonth(period, -1))}><Icon name="left" /></button>
      <button type="button" className="month-current" title="Voltar ao mês atual" onClick={() => onChange({ month: now.getMonth() + 1, year: now.getFullYear() })}>
        <span className="month-long">{monthName(period)}</span>
        <span className="month-short" aria-hidden="true">{monthName(period, 'short').replace(' de ', ' ')}</span>
      </button>
      <button type="button" className="ib" aria-label="Próximo mês" onClick={() => onChange(shiftMonth(period, 1))}><Icon name="right" /></button>
    </div>
  );
}

export default function MainShell({
  route, ctx, caps, navigate, goBack, layer, openLayer, closeLayer,
  period, onPeriodChange,
  currentUser, projects, activeProjectId, activeProjectName,
  onSelectProject, onNewProject,
  themePref, onThemeChange, onLogout,
  invites, notifications, onAcceptInvite, onRejectInvite, onMarkAllRead,
  onAddTransaction, onOpenAssistant, banner, children,
}) {
  const headingRef = useRef(null);
  const firstRender = useRef(true);
  const lastDest = useRef(route.dest || route.path);
  const userLabel = currentUser.username || currentUser.displayName || currentUser.email || '?';
  const initial = userLabel.charAt(0).toUpperCase();
  const projectLabel = activeProjectId ? (activeProjectName || '…') : 'Pessoal';
  const tabs = route.tab ? tabsFor(route.dest, ctx) : [];
  const showTabs = tabs.length > 1;
  const count = badgeCount(invites, notifications);
  const bellLabel = count ? `Avisos, ${badgeText(count)} ${count === 1 ? 'novo' : 'novos'}` : 'Avisos';

  // Title on every screen change; focus moves to the h1 only when the destination changes.
  useEffect(() => {
    document.title = documentTitle(route);
    const dest = route.dest || route.path;
    if (!firstRender.current && lastDest.current !== dest) headingRef.current?.focus();
    firstRender.current = false;
    lastDest.current = dest;
  }, [route]);

  useEffect(() => {
    document.querySelector('.tabs a[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [route.path]);

  // Desktop shortcut: N opens a new entry when no field is focused.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey || !caps.canAdd || layer) return;
      if (e.target.closest?.('input, select, textarea, [contenteditable], dialog, .modal-overlay')) return;
      e.preventDefault();
      onAddTransaction();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [caps.canAdd, layer, onAddTransaction]);

  const navLink = (dest, className) => (
    <RouteLink
      key={dest.key}
      to={dest.path}
      navigate={navigate}
      className={className}
      aria-current={route.dest === dest.key ? 'page' : undefined}
      aria-label={dest.label}
    >
      <span className="nav-pill"><Icon name={dest.icon} /></span>
      <span className="nav-label">{dest.label}</span>
    </RouteLink>
  );

  const bell = (
    <button type="button" className="ib bell" aria-label={bellLabel} aria-haspopup="dialog" onClick={() => openLayer('bell')}>
      <Icon name="bell" />
      {count ? <span className="badge" aria-hidden="true">{badgeText(count)}</span> : null}
    </button>
  );

  const projectButton = (
    <button type="button" className="project-btn" aria-haspopup="dialog" onClick={() => openLayer('projects')}>
      <span className="avatar" aria-hidden="true">{projectLabel.charAt(0).toUpperCase()}</span>
      <span className="project-text">
        <b>{projectLabel}</b>
        <small>{roleLabel(caps.role)}</small>
      </span>
      <Icon name="down" />
    </button>
  );

  return (
    <div className="shell">
      <a className="skip-link" href="#conteudo" onClick={(e) => { e.preventDefault(); document.getElementById('conteudo')?.focus(); }}>Pular para o conteúdo</a>

      <header className="shell-mobile-head">
        {projectButton}
        <div className="shell-head-actions">
          {bell}
          <button type="button" className="ib" aria-label={`Conta de ${userLabel}`} aria-haspopup="dialog" onClick={() => openLayer('account')}>
            <span className="avatar" aria-hidden="true">{initial}</span>
          </button>
        </div>
      </header>

      <aside className="shell-side">
        <span className="brand" translate="no">Karonte</span>
        {projectButton}
        {caps.canAdd ? (
          <button type="button" className="btn btn-primary" aria-haspopup="dialog" onClick={() => openLayer('add')}>
            <Icon name="plus" /> Novo
          </button>
        ) : null}
        <nav className="side-nav" aria-label="Principal">{DESTINATIONS.map((d) => navLink(d, 'side-link'))}</nav>
        <div className="side-foot">
          {ctx.hasProject ? (
            <nav className="side-nav" aria-label="Projeto">
              <RouteLink to="/projeto" navigate={navigate} className="side-link" aria-current={route.view === 'project' ? 'page' : undefined}>
                <span className="nav-pill"><Icon name="users" /></span> Projeto e pessoas
              </RouteLink>
            </nav>
          ) : null}
          <button type="button" className="account-btn" aria-haspopup="dialog" onClick={() => openLayer('account')}>
            <span className="avatar" aria-hidden="true">{initial}</span>
            <span className="project-text"><b>{userLabel}</b><small>{currentUser.email}</small></span>
          </button>
        </div>
      </aside>

      <main className="shell-main" id="conteudo" tabIndex={-1}>
        <div className="shell-content">
          {!route.tab && route.back ? (
            <button type="button" className="btn-link back-link" onClick={() => goBack(route.back)}><Icon name="left" small /> Voltar</button>
          ) : null}
          <header className="page-head">
            <h1 ref={headingRef} tabIndex={-1}>{headingFor(route)}</h1>
            {route.month ? <MonthNav period={period} onChange={onPeriodChange} /> : null}
            <span className="page-head-bell">{bell}</span>
          </header>
          {showTabs ? (
            <nav className="tabs" aria-label={`Seções de ${headingFor(route)}`}>
              {tabs.map((t) => (
                <RouteLink key={t.path} to={t.path} navigate={navigate} aria-current={t.path === route.path ? 'page' : undefined}>{t.tab}</RouteLink>
              ))}
            </nav>
          ) : null}
          {banner}
          <div className="page-body">{children}</div>
        </div>
      </main>

      <nav className={`shell-bottom${caps.canAdd ? '' : ' shell-bottom--four'}`} aria-label="Principal no celular">
        {DESTINATIONS.slice(0, 2).map((d) => navLink(d, 'bottom-link'))}
        {caps.canAdd ? (
          <button type="button" className="fab" aria-label="Novo lançamento ou importação" aria-haspopup="dialog" onClick={() => openLayer('add')}>
            <Icon name="plus" />
          </button>
        ) : null}
        {DESTINATIONS.slice(2).map((d) => navLink(d, 'bottom-link'))}
      </nav>

      {layer === 'add' && caps.canAdd ? (
        <Layer variant="add" title="Novo" onClose={closeLayer}>
          <button type="button" className="menu-option" onClick={onAddTransaction}>
            <span className="menu-ico"><Icon name="pen" /></span>
            <span><b>Digitar lançamento</b><small>Registre um gasto ou ganho</small></span>
            <kbd aria-label="atalho N">N</kbd>
          </button>
          <button type="button" className="menu-option" onClick={onOpenAssistant}>
            <span className="menu-ico"><Icon name="chat" /></span>
            <span><b>Assistente</b><small>Escreva e ele registra para você</small></span>
          </button>
          <button type="button" className="menu-option" onClick={() => navigate('/importar/extrato')}>
            <span className="menu-ico"><Icon name="import" /></span>
            <span><b>Importar arquivo</b><small>Extrato do banco ou nota fiscal</small></span>
          </button>
        </Layer>
      ) : null}

      {layer === 'bell' ? (
        <Layer variant="bell" title="Avisos" onClose={closeLayer}>
          <NotificationsPanel
            invites={invites}
            notifications={notifications}
            currentUser={currentUser}
            activeProjectId={activeProjectId}
            navigate={navigate}
            onAcceptInvite={onAcceptInvite}
            onRejectInvite={onRejectInvite}
            onMarkAllRead={onMarkAllRead}
          />
        </Layer>
      ) : null}

      {layer === 'projects' ? (
        <Layer variant="projects" title="Projetos" onClose={closeLayer}>
          <ProjectSelector
            projects={projects}
            activeProjectId={activeProjectId}
            currentUserId={currentUser.uid}
            navigate={navigate}
            onSelectProject={(id) => { onSelectProject(id); closeLayer(); }}
            onNewProject={onNewProject}
          />
        </Layer>
      ) : null}

      {layer === 'account' ? (
        <Layer variant="account" title="Conta" onClose={closeLayer}>
          <div className="account-id"><b>{userLabel}</b><small>{currentUser.email}</small></div>
          <RouteLink to="/conta" navigate={navigate} className="menu-row">Minha conta</RouteLink>
          {caps.canEditCategories ? <RouteLink to="/conta/categorias" navigate={navigate} className="menu-row">Categorias</RouteLink> : null}
          <fieldset className="theme-choice">
            <legend>Tema</legend>
            {THEME_OPTIONS.map((o) => (
              <label key={o.value}>
                <input type="radio" name="theme" value={o.value} checked={themePref === o.value} onChange={() => onThemeChange(o.value)} />
                <span>{o.label}</span>
              </label>
            ))}
          </fieldset>
          <button type="button" className="menu-row" onClick={onLogout}>Sair</button>
        </Layer>
      ) : null}
    </div>
  );
}
