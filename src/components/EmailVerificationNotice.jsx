import { useState } from 'react';
import { auth } from '../config/firebase';
import { sendVerificationEmail, refreshEmailVerification } from '../services/authService';

/** Shown while the account e-mail is not verified (project invites depend on it). */
export default function EmailVerificationNotice({ onVerified }) {
  const [verified, setVerified] = useState(() => !!auth.currentUser?.emailVerified);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  if (verified) return null;

  const run = async (action) => {
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error) {
      setMessage(
        error.code === 'auth/too-many-requests'
          ? 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'
          : 'Não foi possível concluir agora. Tente novamente.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResend = () => run(async () => {
    await sendVerificationEmail();
    setMessage('E-mail enviado. Abra o link e depois clique em "Já confirmei".');
  });

  const handleCheck = () => run(async () => {
    if (await refreshEmailVerification()) {
      setVerified(true);
      onVerified?.();
    } else {
      setMessage('Ainda não consta a confirmação. Abra o link que enviamos por e-mail.');
    }
  });

  return (
    <div className="card" role="status" style={{ margin: '1rem' }}>
      <p>
        <strong>Confirme seu e-mail</strong> ({auth.currentUser?.email}) para receber e aceitar convites de projetos.
        Procure o link na caixa de entrada ou no spam.
      </p>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8 }}>
        <button type="button" className="submit-btn" onClick={handleResend} disabled={busy}>
          Reenviar e-mail
        </button>
        <button type="button" className="text-btn" onClick={handleCheck} disabled={busy}>
          Já confirmei
        </button>
      </div>
      {message ? <p className="settings-hint" style={{ marginTop: 8 }}>{message}</p> : null}
    </div>
  );
}
