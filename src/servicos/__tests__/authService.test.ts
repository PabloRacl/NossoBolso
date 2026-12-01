import { describe, it, expect, beforeEach } from 'vitest';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { authService } from '../authService';

const storageMock: Record<string, string> = {};

const mockLocalStorage = {
  getItem: (key: string) => storageMock[key] ?? null,
  setItem: (key: string, value: string) => {
    storageMock[key] = value;
  },
  removeItem: (key: string) => {
    delete storageMock[key];
  },
  clear: () => {
    for (const key of Object.keys(storageMock)) {
      delete storageMock[key];
    }
  },
};

// @ts-expect-error Mock para ambiente Node
globalThis.localStorage = mockLocalStorage;

describe('authService — Segurança e Autenticação', () => {
  beforeEach(() => {
    mockLocalStorage.clear();
  });

  it('não deve semear credenciais fracas ou padrão em banco limpo', () => {
    const user = authService.getCurrentUser();
    expect(user).toBeNull();
    const stored = localStorage.getItem('nossobolso_registered_users');
    expect(stored).toBeNull();
  });

  it('deve rejeitar cadastro com senha fraca (menos de 8 caracteres ou sem letras/números)', async () => {
    await expect(
      authService.register({
        name: 'Usuário Teste',
        email: 'teste@nossobolso.app',
        password: '123',
      })
    ).rejects.toThrow('A senha deve conter no mínimo 8 caracteres');

    await expect(
      authService.register({
        name: 'Usuário Teste',
        email: 'teste@nossobolso.app',
        password: 'apenasletras',
      })
    ).rejects.toThrow('incluindo letras e números');
  });

  it('deve rejeitar login com senha padrão legada "123456"', async () => {
    // Simula uma conta legada inserida no storage
    const legacyUser = {
      id: 'usr_legado',
      name: 'Legado',
      email: 'legado@nossobolso.app',
      provider: 'credentials',
      role: 'user',
      isEmailVerified: true,
      passwordHash: '09fba8ef3f0ecb4ddc60dbfdf0a7bf7406a57e9a622a7372a05d663684f6f6a5', // Hash de '123456'
      createdAt: new Date().toISOString(),
    };
    localStorage.setItem('nossobolso_registered_users', JSON.stringify([legacyUser]));

    await expect(
      authService.login({
        email: 'legado@nossobolso.app',
        password: '123456',
      })
    ).rejects.toThrow('Esta conta utiliza uma senha legada descontinuada');
  });

  it('deve realizar login social criando nova conta com e-mail verificado', async () => {
    const user = await authService.loginSocial({
      provider: 'google',
      name: 'Pablo Ricardo',
      email: 'pablo.novo@nossobolso.app',
    });

    expect(user.id).toBeDefined();
    expect(user.email).toBe('pablo.novo@nossobolso.app');
    expect(user.provider).toBe('google');
    expect(user.isEmailVerified).toBe(true);
  });

  it('deve permitir login social mesmo se o e-mail já foi registrado via credenciais', async () => {
    // Registra conta prévia
    const priorUser = {
      id: 'usr_preexistente',
      name: 'Pablo Preexistente',
      email: 'pablo.existente@nossobolso.app',
      provider: 'credentials',
      role: 'user',
      isEmailVerified: true,
      passwordHash: 'pbkdf2$hashvalido123',
      createdAt: new Date().toISOString(),
    };
    localStorage.setItem('nossobolso_registered_users', JSON.stringify([priorUser]));

    // Conecta via Google com o mesmo e-mail
    const user = await authService.loginSocial({
      provider: 'google',
      name: 'Pablo Atualizado',
      email: 'pablo.existente@nossobolso.app',
    });

    expect(user.id).toBe('usr_preexistente');
    expect(user.email).toBe('pablo.existente@nossobolso.app');
    expect(user.isEmailVerified).toBe(true);
    // Senha pré-existente preservada
    expect(user.passwordHash).toBe('pbkdf2$hashvalido123');
  });

  it('deve sincronizar corretamente um usuário OAuth Google retornado pelo Supabase', () => {
    const fakeSupabaseUser = {
      id: 'supa-uuid-google-123',
      email: 'usuario.google@gmail.com',
      app_metadata: { provider: 'google' },
      user_metadata: {
        full_name: 'Maria Silva',
        avatar_url: 'https://lh3.googleusercontent.com/a/avatar-teste',
      },
      created_at: '2026-09-01T10:00:00.000Z',
    } as unknown as SupabaseUser;

    const profile = authService.syncSupabaseUser(fakeSupabaseUser);

    expect(profile.id).toBe('supa-uuid-google-123');
    expect(profile.email).toBe('usuario.google@gmail.com');
    expect(profile.name).toBe('Maria Silva');
    expect(profile.provider).toBe('google');
    expect(profile.isEmailVerified).toBe(true);
    expect(authService.getCurrentUser()?.email).toBe('usuario.google@gmail.com');
  });

  it('deve extrair e traduzir erros de callback OAuth da URL e limpar parâmetros', () => {
    const replaceCalls: string[] = [];
    const originalWindow = globalThis.window;

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: {
          href: 'http://localhost:3000/?error=access_denied&error_description=User+denied+access',
          search: '?error=access_denied&error_description=User+denied+access',
          hash: '',
          pathname: '/',
        },
        history: {
          replaceState: (_state: unknown, _title: string, url?: string | URL | null) => {
            if (typeof url === 'string') {
              replaceCalls.push(url);
            }
          },
        },
      },
    });
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { title: 'NossoBolso' },
    });

    try {
      const msg = authService.extractOAuthCallbackError();
      expect(msg).toBe('Login com Google cancelado na tela de autorização.');
      expect(replaceCalls).toContain('/');
    } finally {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: originalWindow,
      });
    }
  });
});
