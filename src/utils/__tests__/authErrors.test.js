import { describe, it, expect } from 'vitest';
import { getAuthErrorMessage } from '../authErrors.js';

describe('getAuthErrorMessage', () => {
  it('usa a mesma mensagem de login para conta inexistente e senha errada', () => {
    const messages = ['auth/user-not-found', 'auth/wrong-password', 'auth/invalid-credential', 'auth/user-disabled']
      .map((code) => getAuthErrorMessage({ code }, 'login'));
    expect(new Set(messages).size).toBe(1);
  });

  it('não revela no cadastro que o e-mail já existe', () => {
    const taken = getAuthErrorMessage({ code: 'auth/email-already-in-use' }, 'register');
    expect(taken).toBe(getAuthErrorMessage({ code: 'auth/internal-error' }, 'register'));
  });
});
