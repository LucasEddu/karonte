import { PROJECT_TYPE_OPTIONS } from '../constants/projectTypes.js';
import { roleLabel } from '../utils/permissions.js';

export default function ProjectSettingsView({
  project,
  currentUser,
  renameProjectValue,
  projectTypeValue,
  familyConfigValue,
  inviteEmailInput,
  inviteRoleInput,
  inviteSending,
  canManageProject = false,
  canLeaveProject = false,
  onLeaveProject,
  onRenameValueChange,
  onProjectTypeChange,
  onFamilyConfigChange,
  onSaveProjectType,
  onSaveName,
  onSaveCollaboratorName,
  onUpdateCollaboratorRole,
  onRemoveCollaborator,
  onInviteEmailChange,
  onInviteRoleChange,
  onSendInvite,
  onDeleteProject,
  onBack,
}) {
  if (!project) {
    return (
      <div className="main-content">
        <div className="card list-section">
          <div className="list-header">
            <h2>Projeto não encontrado</h2>
          </div>
          <button type="button" className="btn btn-secondary" onClick={onBack}>Voltar</button>
        </div>
      </div>
    );
  }

  const rolesMap = project.collaboratorRoles || {};
  const namesMap = project.collaboratorNames || {};
  const collaboratorIds = project.collaborators || [];
  const selfName = currentUser.username || currentUser.displayName || currentUser.email;
  const typeValue = projectTypeValue || project.projectType || 'default';
  const personName = (uid) => (uid === currentUser.uid ? `${selfName} (você)` : namesMap[uid] || 'Participante sem nome');

  return (
    <div className="main-content">
      <div className="card list-section">
        <div className="list-header">
          <h2>{project.name}</h2>
        </div>
        {!canManageProject ? (
          <p className="settings-hint">Tipo: {PROJECT_TYPE_OPTIONS.find((o) => o.id === typeValue)?.label || typeValue}. Só o dono altera o projeto.</p>
        ) : null}

        {canManageProject ? (<>
        <section className="settings-block">
          <h3>Informações básicas</h3>
          <div className="form-group">
            <label htmlFor="project-name">Nome do projeto</label>
            <input id="project-name" type="text" value={renameProjectValue || project.name} onChange={(e) => onRenameValueChange(e.target.value)} />
          </div>
          <button type="button" className="submit-btn" onClick={onSaveName}>Salvar nome</button>
        </section>

        <section className="settings-block">
          <h3>Tipo do projeto</h3>
          <p className="settings-hint">Apenas o dono pode alterar o tipo e configurações familiares.</p>
          <div className="form-group">
            <label htmlFor="project-type">Tipo</label>
            <select
              id="project-type"
              value={projectTypeValue || project.projectType || 'default'}
              onChange={(e) => onProjectTypeChange?.(e.target.value)}
              disabled={!canManageProject}
            >
              {PROJECT_TYPE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>
          </div>
          {(projectTypeValue || project.projectType) === 'family' ? (
            <div className="family-config-toggles">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={familyConfigValue?.showMemberContribution !== false}
                  disabled={!canManageProject}
                  onChange={(e) => onFamilyConfigChange?.({ showMemberContribution: e.target.checked })}
                />
                <span>Mostrar contribuição por membro</span>
              </label>
            </div>
          ) : null}
          {canManageProject ? (
            <button type="button" className="submit-btn" onClick={onSaveProjectType} style={{ marginTop: 12 }}>
              Salvar tipo e configurações
            </button>
          ) : null}
        </section>

        </>) : null}

        <section className="settings-block">
          <h3>Pessoas</h3>
          <div className="participants-list">
            <div className="participant-row">
              <div className="participant-main">
                <span className="participant-name">{project.userId === currentUser.uid ? personName(project.userId) : 'Dono do projeto'}</span>
                <span className="participant-role-tag">Dono</span>
              </div>
            </div>
            {collaboratorIds.map((uid) => (
              <div key={uid} className="participant-row">
                <div className="participant-main">
                  <span className="participant-name">{personName(uid)}</span>
                  {!canManageProject ? <span className="participant-role-tag">{roleLabel(rolesMap[uid])}</span> : null}
                  {canManageProject && !namesMap[uid] ? (
                    <div className="participant-name-edit">
                      <input
                        className="participant-name-input"
                        type="text"
                        aria-label="Nome do participante"
                        placeholder="Nome do participante"
                        onKeyDown={(e) => {
                          if (e.key !== 'Enter') return;
                          const val = e.currentTarget.value.trim();
                          if (!val) return;
                          onSaveCollaboratorName(uid, val);
                          e.currentTarget.value = '';
                        }}
                      />
                      <span className="participant-name-hint">Pressione Enter para salvar</span>
                    </div>
                  ) : null}
                </div>
                {canManageProject ? (
                  <div className="participant-actions">
                    <select
                      className="participant-role-select"
                      aria-label={`Papel de ${personName(uid)}`}
                      value={rolesMap[uid] || 'view'}
                      onChange={(e) => onUpdateCollaboratorRole(uid, e.target.value)}
                    >
                      <option value="view">Só ver</option>
                      <option value="add">Pode adicionar</option>
                      <option value="manage">Gerente</option>
                    </select>
                    <button type="button" className="text-btn danger" onClick={() => onRemoveCollaborator(uid)}>Remover</button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </section>

        {canLeaveProject ? (
          <section className="settings-block">
            <h3>Sair do projeto</h3>
            <p className="settings-hint">Você perde o acesso aos dados. Os lançamentos que você registrou continuam no projeto.</p>
            <button type="button" className="submit-btn" style={{ background: 'var(--danger)' }} onClick={onLeaveProject}>
              Sair do projeto
            </button>
          </section>
        ) : null}

        {canManageProject ? (<>
        <section className="settings-block">
          <h3>Convidar novo participante</h3>
          <div className="form-group">
            <label htmlFor="invite-email">E-mail</label>
            <input id="invite-email" type="email" value={inviteEmailInput} onChange={(e) => onInviteEmailChange(e.target.value)} placeholder="email@exemplo.com" />
          </div>
          <div className="form-group">
            <label htmlFor="invite-role">Nível de acesso</label>
            <select id="invite-role" value={inviteRoleInput} onChange={(e) => onInviteRoleChange(e.target.value)}>
              <option value="view">Só ver</option>
              <option value="add">Pode adicionar</option>
              <option value="manage">Gerente</option>
            </select>
          </div>
          <button type="button" className="submit-btn" onClick={onSendInvite} disabled={inviteSending || !inviteEmailInput.trim()}>
            {inviteSending ? 'Enviando...' : 'Enviar convite'}
          </button>
        </section>

        <section className="settings-block">
          <h3>Zona perigosa</h3>
          <p className="settings-hint">Excluir o projeto remove também seus dados associados para você.</p>
          <button type="button" className="submit-btn" style={{ background: 'var(--danger)' }} onClick={onDeleteProject}>
            Excluir projeto
          </button>
        </section>

        </>) : null}
      </div>
    </div>
  );
}
