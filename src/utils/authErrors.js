/**
 * User-facing message for login/sign-up failures.
 * Never says whether an account exists for the e-mail.
 */
export const getAuthErrorMessage = (error, mode = 'login') => {
  if (error?.message === 'access-denied') return 'Usuário bloqueado pelo administrador.';
  if (error?.code === 'auth/too-many-requests') {
    return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
  }
  if (error?.code === 'auth/network-request-failed') return 'Sem conexão. Tente novamente.';

  if (mode === 'register') {
    if (error?.code === 'auth/weak-password') return 'A senha precisa ter pelo menos 6 caracteres.';
    return 'Não foi possível concluir o cadastro. Confira os dados ou, se já tiver conta, tente entrar.';
  }
  return 'Não foi possível entrar. Verifique o e-mail e a senha.';
};
