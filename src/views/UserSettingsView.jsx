import { useState } from 'react';
import { MIN_NEW_PASSWORD, canSubmitPasswordChange } from '../utils/passwordChange.js';

export default function UserSettingsView({ currentUser, onSaveUsername, onChangePassword }) {
  const [username, setUsername] = useState(currentUser.username || '');
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const mismatch = confirm.length > 0 && password !== confirm;

  const run = async (event, action) => {
    event.preventDefault();
    setBusy(true);
    try { await action(); } finally { setBusy(false); }
  };

  return (
    <div className="stack narrow">
      <form className="panel form" onSubmit={(e) => run(e, () => onSaveUsername(username.trim()))}>
        <h2>Perfil</h2>
        <label><span>Nome de usuário</span><input type="text" autoComplete="username" maxLength={60} value={username} onChange={(e) => setUsername(e.target.value)} required /></label>
        <label><span>E-mail</span><input type="email" value={currentUser.email || ''} readOnly /></label>
        <button type="submit" className="btn btn-primary" disabled={busy || !username.trim() || username.trim() === currentUser.username}>Salvar nome</button>
      </form>
      <form className="panel form" onSubmit={(e) => run(e, async () => { if (await onChangePassword(current, password)) { setCurrent(''); setPassword(''); setConfirm(''); } })}>
        <h2>Trocar senha</h2>
        <label><span>Senha atual</span><input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required /></label>
        <label><span>Nova senha (mínimo de {MIN_NEW_PASSWORD} caracteres)</span><input type="password" autoComplete="new-password" minLength={MIN_NEW_PASSWORD} value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        <label><span>Repita a nova senha</span><input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={mismatch} required /></label>
        {mismatch ? <p className="field-error">As senhas não coincidem.</p> : null}
        <button type="submit" className="btn btn-secondary" disabled={busy || !canSubmitPasswordChange(current, password, confirm)}>Trocar senha</button>
      </form>
    </div>
  );
}
