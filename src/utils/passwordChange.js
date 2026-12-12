// Rules for changing the own password (login keeps Firebase's own rules).
export const MIN_NEW_PASSWORD = 8;

export const canSubmitPasswordChange = (current, next, confirm) =>
  current.length > 0 && next.length >= MIN_NEW_PASSWORD && next === confirm;

export function passwordChangeError(error) {
  const code = error?.code;
  if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') return 'Senha atual incorreta.';
  if (code === 'auth/too-many-requests') return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
  if (code === 'auth/network-request-failed') return 'Sem conexão. Tente novamente.';
  if (code === 'auth/weak-password') return `Escolha uma senha mais forte, com pelo menos ${MIN_NEW_PASSWORD} caracteres.`;
  return 'Não foi possível trocar a senha. Tente de novo.';
}
