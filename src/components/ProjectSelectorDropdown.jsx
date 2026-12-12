import Icon from './ui/Icon';
import RouteLink from './ui/RouteLink';
import { getProjectRole } from '../services/projectService';
import { roleLabel } from '../utils/permissions.js';

export default function ProjectSelector({ projects = [], activeProjectId, currentUserId, navigate, onSelectProject, onNewProject }) {
  const item = (id, name, role) => (
    <li key={id || 'personal'}>
      <button type="button" className="menu-option" aria-current={activeProjectId === id ? 'true' : undefined} onClick={() => onSelectProject(id)}>
        <span className="avatar" aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
        <span><b>{name}</b><small>{roleLabel(role)}</small></span>
        {activeProjectId === id ? <Icon name="check" /> : null}
      </button>
    </li>
  );

  return (
    <div>
      <ul>
        {item(null, 'Pessoal', 'owner')}
        {projects.map((p) => item(p.id, p.name || 'Projeto', getProjectRole(p, currentUserId)))}
      </ul>
      {activeProjectId ? (
        <RouteLink to="/projeto" navigate={navigate} className="menu-row"><Icon name="users" /> Projeto e pessoas</RouteLink>
      ) : null}
      <button type="button" className="menu-row" onClick={onNewProject}><Icon name="plus" /> Novo projeto</button>
    </div>
  );
}
