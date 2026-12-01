import type { User as SupabaseUser } from '@supabase/supabase-js';
import { UserProfile } from '../tipos';
import { emailService } from './emailService';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  supabaseUrl,
  supabaseAnonKey,
} from './supabase';
import {
  hashPassword,
  verifyPassword,
  validatePasswordStrength,
  checkRateLimit,
  recordFailedAttempt,
  resetRateLimit,
  generateSecureOTP,
} from '../utilidades/securityUtils';
import { getSafeDicebearAvatar } from '../utilidades/avatarUtils';
import { logger } from '../utilidades/logger';
import { auditLogService } from './auditLogService';

const STORAGE_KEY_USER = 'nossobolso_auth_user';
const STORAGE_KEY_USERS_DB = 'nossobolso_registered_users';

interface LoginPayload {
  email: string;
  password?: string;
}

interface RegisterPayload {
  name: string;
  email: string;
  password?: string;
}

interface VerifyEmailPayload {
  email: string;
  code: string;
}

interface ResetPasswordPayload {
  email: string;
  code: string;
  newPassword?: string;
}

interface SocialLoginPayload {
  provider: 'google' | 'facebook' | 'linkedin' | 'twitter';
  email?: string;
  name?: string;
  avatarUrl?: string;
}

// Inicializa usuários registrados no banco de dados local (inicia vazio para segurança estrita)
const getSavedUsers = (): UserProfile[] => {
  try {
    const data = localStorage.getItem(STORAGE_KEY_USERS_DB);
    if (!data) {
      return [];
    }
    return JSON.parse(data) as UserProfile[];
  } catch {
    return [];
  }
};

export const authService = {
  // Retorna usuário da sessão atual ou null (exige e-mail verificado)
  getCurrentUser(): UserProfile | null {
    try {
      const data = localStorage.getItem(STORAGE_KEY_USER);
      if (!data) return null;
      const user = JSON.parse(data) as UserProfile;
      // REGRA DE SEGURANÇA: Bloqueia sessões de usuários não verificados
      if (!user || !user.isEmailVerified) {
        localStorage.removeItem(STORAGE_KEY_USER);
        return null;
      }
      return user;
    } catch {
      return null;
    }
  },

  // Realiza login por email/senha com verificação estrita
  async login({ email, password }: LoginPayload): Promise<UserProfile> {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const normalizedEmail = (email || '').trim().toLowerCase();

    // 1. Proteção de Rate Limiting contra Força Bruta
    const rateCheck = checkRateLimit(`login:${normalizedEmail}`, 5, 120000);
    if (!rateCheck.allowed) {
      auditLogService.logSecurityEvent(
        'warning',
        `Rate limit acionado em login para ${normalizedEmail}.`,
        { email: normalizedEmail, retryAfterSeconds: rateCheck.retryAfterSeconds }
      );
      throw new Error(`Muitas tentativas consecutivas de acesso. Aguarde ${rateCheck.retryAfterSeconds} segundos para tentar novamente.`);
    }

    if (!normalizedEmail) {
      throw new Error('Por favor, informe seu e-mail.');
    }

    // 2. Tenta autenticação no Supabase Auth caso esteja configurado
    if (isSupabaseConfigured && password) {
      try {
        const client = await getSupabaseClient();
        if (client) {
          const { data: suData, error: suError } = await client.auth.signInWithPassword({
            email: normalizedEmail,
            password,
          });

          if (!suError && suData.user) {
            const suUser = suData.user;
            const profile: UserProfile = {
              id: suUser.id,
              name: suUser.user_metadata?.full_name || suUser.user_metadata?.name || normalizedEmail.split('@')[0],
              email: suUser.email || normalizedEmail,
              avatarUrl: suUser.user_metadata?.avatar_url || getSafeDicebearAvatar(normalizedEmail),
              provider: 'credentials',
              role: 'user',
              isEmailVerified: Boolean(suUser.email_confirmed_at),
              createdAt: suUser.created_at || new Date().toISOString(),
            };

            resetRateLimit(`login:${normalizedEmail}`);
            localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(profile));
            return profile;
          }
        }
      } catch {
        // Falha na conexão de rede do Supabase: segue para verificação do banco local
      }
    }

    const users = getSavedUsers();
    const existing = users.find((u) => u.email.toLowerCase() === normalizedEmail);

    // 3. BLOQUEIO DE AUTO-REGISTRO: Usuário inexistente deve falhar
    if (!existing) {
      recordFailedAttempt(`login:${normalizedEmail}`, 5, 120000);
      throw new Error('E-mail ou senha incorretos.');
    }

    // 4. BLOQUEIO: E-mail não verificado
    if (!existing.isEmailVerified) {
      if (!emailService.isRealEmailConfigured()) {
        // Em ambiente local/offline sem SMTP configurado, ativação automática
        existing.isEmailVerified = true;
        const userIdx = users.findIndex((u) => u.id === existing.id);
        if (userIdx !== -1) {
          users[userIdx] = existing;
          localStorage.setItem(STORAGE_KEY_USERS_DB, JSON.stringify(users));
        }
      } else {
        const now = Date.now();
        const isTokenExpired = !existing.verificationTokenExpiresAt || new Date(existing.verificationTokenExpiresAt).getTime() < now;
        if (isTokenExpired || !existing.verificationToken) {
          const newCode = generateSecureOTP(6);
          existing.verificationToken = newCode;
          existing.verificationTokenExpiresAt = new Date(now + 15 * 60 * 1000).toISOString();
          const userIdx = users.findIndex((u) => u.id === existing.id);
          if (userIdx !== -1) {
            users[userIdx] = existing;
            localStorage.setItem(STORAGE_KEY_USERS_DB, JSON.stringify(users));
          }
          await emailService.sendVerificationCode({
            toName: existing.name,
            toEmail: existing.email,
            code: newCode,
          });
        }
        throw new Error('EMAIL_NOT_VERIFIED: Este e-mail ainda não foi confirmado. Enviamos um código para sua caixa de entrada para ativação.');
      }
    }

    // 5. Verificação Criptográfica de Senha e Bloqueio de Senha Fraca Padrão
    if (existing.provider === 'credentials') {
      if (!password) {
        throw new Error('Por favor, informe a sua senha.');
      }

      // Bloqueio rigoroso de conta legada com senha '123456'
      const INSECURE_DEFAULT_HASH = '09fba8ef3f0ecb4ddc60dbfdf0a7bf7406a57e9a622a7372a05d663684f6f6a5';
      if (existing.passwordHash === INSECURE_DEFAULT_HASH || !existing.passwordHash || password === '123456') {
        recordFailedAttempt(`login:${normalizedEmail}`, 5, 120000);
        auditLogService.logSecurityEvent(
          'critical',
          `Tentativa bloqueada de acesso com senha legada fraca (${normalizedEmail}).`,
          { email: normalizedEmail }
        );
        throw new Error('Esta conta utiliza uma senha legada descontinuada. Por segurança, utilize a opção "Esqueci minha senha" para cadastrar uma nova senha forte.');
      }

      const isPasswordCorrect = await verifyPassword(password, existing.passwordHash);
      if (!isPasswordCorrect) {
        recordFailedAttempt(`login:${normalizedEmail}`, 5, 120000);
        auditLogService.logSecurityEvent(
          'warning',
          `Falha de autenticação (senha incorreta) para ${normalizedEmail}.`,
          { email: normalizedEmail }
        );
        throw new Error('E-mail ou senha incorretos.');
      }

      // Se o hash for de formato legado, atualiza automaticamente para PBKDF2 transparente
      if (!existing.passwordHash.startsWith('pbkdf2$')) {
        existing.passwordHash = await hashPassword(password);
        const userIdx = users.findIndex((u) => u.id === existing.id);
        if (userIdx !== -1) {
          users[userIdx] = existing;
          localStorage.setItem(STORAGE_KEY_USERS_DB, JSON.stringify(users));
        }
      }
    }

    // Login aprovado com sucesso
    resetRateLimit(`login:${normalizedEmail}`);
    localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(existing));

    return existing;
  },

  // Cadastro seguro com hash de senha PBKDF2 e validação estrita
  async register({ name, email, password }: RegisterPayload): Promise<UserProfile> {
    await new Promise((resolve) => setTimeout(resolve, 600));
    const normalizedEmail = (email || '').trim().toLowerCase();

    if (!name || name.trim().length < 2) {
      throw new Error('Por favor, informe seu nome completo.');
    }
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      throw new Error('Por favor, informe um e-mail válido.');
    }
    if (!password) {
      throw new Error('A senha deve conter no mínimo 8 caracteres, incluindo letras e números.');
    }
    const passwordCheck = validatePasswordStrength(password);
    if (!passwordCheck.valid) {
      throw new Error(passwordCheck.reason || 'A senha deve conter no mínimo 8 caracteres, incluindo letras e números.');
    }

    const rateCheck = checkRateLimit(`register:${normalizedEmail}`, 5, 120000);
    if (!rateCheck.allowed) {
      throw new Error(`Muitas tentativas de cadastro. Aguarde ${rateCheck.retryAfterSeconds} segundos.`);
    }

    const users = getSavedUsers();
    const existingIndex = users.findIndex((u) => u.email.toLowerCase() === normalizedEmail);

    const passwordHash = await hashPassword(password);
    const verificationToken = generateSecureOTP(6);
    const verificationTokenExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    // Integração com Supabase Auth caso configurado
    if (isSupabaseConfigured) {
      try {
        const client = await getSupabaseClient();
        if (client) {
          await client.auth.signUp({
            email: normalizedEmail,
            password,
            options: {
              data: { name: name.trim() },
            },
          });
        }
      } catch (err: unknown) {
        logger.warn('Supabase', 'Não foi possível registrar na nuvem, mantendo cadastro local.', err);
      }
    }

    const isAutoVerified = !emailService.isRealEmailConfigured();

    if (existingIndex !== -1) {
      const existing = users[existingIndex];
      // Se a conta já existe e o e-mail está verificado: impede duplicidade
      if (existing.isEmailVerified) {
        throw new Error('Já existe uma conta ativa cadastrada com este e-mail.');
      }

      // Se a conta existe mas não foi verificada, renova token e atualiza dados
      users[existingIndex] = {
        ...existing,
        name: name.trim(),
        passwordHash,
        isEmailVerified: isAutoVerified,
        verificationToken,
        verificationTokenExpiresAt,
      };
      localStorage.setItem(STORAGE_KEY_USERS_DB, JSON.stringify(users));

      if (isAutoVerified) {
        localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(users[existingIndex]));
      } else {
        await emailService.sendVerificationCode({
          toName: name.trim(),
          toEmail: normalizedEmail,
          code: verificationToken,
        });
      }

      return users[existingIndex];
    }

    // Cria novo usuário
    const newUser: UserProfile = {
      id: `usr_${Date.now()}`,
      name: name.trim(),
      email: normalizedEmail,
      avatarUrl: getSafeDicebearAvatar(name.trim()),
      provider: 'credentials',
      role: 'user',
      isEmailVerified: isAutoVerified,
      passwordHash,
      verificationToken,
      verificationTokenExpiresAt,
      createdAt: new Date().toISOString(),
    };

    users.push(newUser);
    localStorage.setItem(STORAGE_KEY_USERS_DB, JSON.stringify(users));

    if (isAutoVerified) {
      localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(newUser));
    } else {
      await emailService.sendVerificationCode({
        toName: name.trim(),
        toEmail: normalizedEmail,
        code: verificationToken,
      });
    }

    return newUser;
  },

  // Validação Estrita do Token de E-mail (Sem códigos mestres)
  async verifyEmailCode({ email, code }: VerifyEmailPayload): Promise<UserProfile> {
    await new Promise((resolve) => setTimeout(resolve, 600));
    const normalizedEmail = (email || '').trim().toLowerCase();
    const trimmedCode = (code || '').trim();

    const rateCheck = checkRateLimit(`verify:${normalizedEmail}`, 6, 180000);
    if (!rateCheck.allowed) {
      throw new Error(`Muitas tentativas inválidas. Bloqueio temporário por segurança. Tente novamente em ${rateCheck.retryAfterSeconds} segundos.`);
    }

    const users = getSavedUsers();
    const userIndex = users.findIndex((u) => u.email.toLowerCase() === normalizedEmail);

    if (userIndex === -1) {
      throw new Error('Usuário não encontrado.');
    }

    const targetUser = users[userIndex];

    if (targetUser.isEmailVerified) {
      throw new Error('Este e-mail já foi verificado anteriormente. Por favor, acesse sua conta informando a sua senha.');
    }

    // Validação estrita: somente o token gerado confere
    if (!targetUser.verificationToken || targetUser.verificationToken !== trimmedCode) {
      recordFailedAttempt(`verify:${normalizedEmail}`, 6, 180000);
      throw new Error('Código de verificação incorreto. Verifique sua caixa de entrada ou solicite novo código.');
    }

    // Validação de expiração temporal estrita (15 minutos)
    if (!targetUser.verificationTokenExpiresAt) {
      throw new Error('Código de verificação sem data de validade registrada. Solicite um novo código.');
    }
    const expiresAt = new Date(targetUser.verificationTokenExpiresAt).getTime();
    if (isNaN(expiresAt) || Date.now() > expiresAt) {
      throw new Error('Este código de verificação expirou (validade de 15 minutos). Solicite o reenvio de um novo código.');
    }

    // Marca o email como verificado e limpa tokens temporários
    resetRateLimit(`verify:${normalizedEmail}`);
    const verifiedUser: UserProfile = {
      ...targetUser,
      isEmailVerified: true,
      verificationToken: undefined,
      verificationTokenExpiresAt: undefined,
    };

    users[userIndex] = verifiedUser;
    localStorage.setItem(STORAGE_KEY_USERS_DB, JSON.stringify(users));
    localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(verifiedUser));

    return verifiedUser;
  },

  // Reenviar código de verificação com proteção anti-flood
  async resendVerificationCode(email: string): Promise<string> {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const normalizedEmail = (email || '').trim().toLowerCase();

    const rateCheck = checkRateLimit(`resend:${normalizedEmail}`, 3, 60000);
    if (!rateCheck.allowed) {
      throw new Error(`Aguarde ${rateCheck.retryAfterSeconds} segundos para solicitar outro código.`);
    }

    const users = getSavedUsers();
    const userIndex = users.findIndex((u) => u.email.toLowerCase() === normalizedEmail);

    if (userIndex === -1) {
      throw new Error('Usuário não encontrado.');
    }

    recordFailedAttempt(`resend:${normalizedEmail}`, 3, 60000);

    const newCode = generateSecureOTP(6);
    users[userIndex].verificationToken = newCode;
    users[userIndex].verificationTokenExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    localStorage.setItem(STORAGE_KEY_USERS_DB, JSON.stringify(users));

    await emailService.sendVerificationCode({
      toName: users[userIndex].name,
      toEmail: normalizedEmail,
      code: newCode,
    });

    return newCode;
  },

  // Solicitação de Recuperação de Senha com disparo de e-mail e expiração
  async requestPasswordReset(email: string): Promise<{ user: UserProfile; resetToken: string }> {
    await new Promise((resolve) => setTimeout(resolve, 600));
    const normalizedEmail = (email || '').trim().toLowerCase();

    if (!normalizedEmail.includes('@')) {
      throw new Error('Por favor, informe um e-mail válido.');
    }

    const rateCheck = checkRateLimit(`reset_req:${normalizedEmail}`, 4, 120000);
    if (!rateCheck.allowed) {
      throw new Error(`Aguarde ${rateCheck.retryAfterSeconds} segundos antes de solicitar nova recuperação de senha.`);
    }

    const users = getSavedUsers();
    const userIndex = users.findIndex((u) => u.email.toLowerCase() === normalizedEmail);

    if (userIndex === -1) {
      throw new Error('Nenhuma conta encontrada com este e-mail. Verifique a digitação ou faça um cadastro.');
    }

    recordFailedAttempt(`reset_req:${normalizedEmail}`, 4, 120000);

    const targetUser = users[userIndex];
    const resetToken = generateSecureOTP(6);
    const resetTokenExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    users[userIndex].resetToken = resetToken;
    users[userIndex].resetTokenExpiresAt = resetTokenExpiresAt;
    localStorage.setItem(STORAGE_KEY_USERS_DB, JSON.stringify(users));

    await emailService.sendVerificationCode({
      toName: targetUser.name,
      toEmail: targetUser.email,
      code: resetToken,
    });

    return { user: targetUser, resetToken };
  },

  // Redefinição de Senha com código estrito e nova senha com hash
  async resetPasswordWithToken({ email, code, newPassword }: ResetPasswordPayload): Promise<UserProfile> {
    await new Promise((resolve) => setTimeout(resolve, 700));
    const normalizedEmail = (email || '').trim().toLowerCase();
    const trimmedCode = (code || '').trim();

    const rateCheck = checkRateLimit(`reset_exec:${normalizedEmail}`, 5, 180000);
    if (!rateCheck.allowed) {
      throw new Error(`Muitas tentativas incorretas. Tente novamente em ${rateCheck.retryAfterSeconds} segundos.`);
    }

    const users = getSavedUsers();
    const userIndex = users.findIndex((u) => u.email.toLowerCase() === normalizedEmail);

    if (userIndex === -1) {
      throw new Error('Usuário não encontrado.');
    }

    const targetUser = users[userIndex];

    // Validação estrita sem backdoors
    if (!targetUser.resetToken || targetUser.resetToken !== trimmedCode) {
      recordFailedAttempt(`reset_exec:${normalizedEmail}`, 5, 180000);
      throw new Error('Código de redefinição incorreto ou expirado. Tente novamente.');
    }

    if (!targetUser.resetTokenExpiresAt) {
      throw new Error('Código de redefinição sem data de validade registrada. Solicite um novo código de recuperação.');
    }
    const expiresAt = new Date(targetUser.resetTokenExpiresAt).getTime();
    if (isNaN(expiresAt) || Date.now() > expiresAt) {
      throw new Error('Este código de redefinição expirou. Solicite um novo código de recuperação.');
    }

    if (newPassword) {
      const strength = validatePasswordStrength(newPassword);
      if (!strength.valid) {
        throw new Error(strength.reason || 'A nova senha deve ter no mínimo 8 caracteres, incluindo letras e números.');
      }
    }

    resetRateLimit(`reset_exec:${normalizedEmail}`);

    const updatedPasswordHash = newPassword ? await hashPassword(newPassword) : targetUser.passwordHash;

    // Sincroniza atualização de senha com Supabase caso esteja conectado
    if (isSupabaseConfigured && newPassword) {
      try {
        const client = await getSupabaseClient();
        if (client) {
          await client.auth.updateUser({ password: newPassword });
        }
      } catch {
        // Falha silenciosa caso não haja sessão de recuperação no Supabase
      }
    }

    const updatedUser: UserProfile = {
      ...targetUser,
      passwordHash: updatedPasswordHash,
      isEmailVerified: true,
      resetToken: undefined,
      resetTokenExpiresAt: undefined,
    };

    users[userIndex] = updatedUser;
    localStorage.setItem(STORAGE_KEY_USERS_DB, JSON.stringify(users));
    localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(updatedUser));
    auditLogService.logSecurityEvent('info', `Senha redefinida via token temporário para ${normalizedEmail}.`, {
      email: normalizedEmail,
    });

    return updatedUser;
  },

  // Alteração autenticada de senha (exige validação da senha atual + política forte + PBKDF2)
  async changePassword({
    email,
    currentPassword,
    newPassword,
  }: {
    email: string;
    currentPassword: string;
    newPassword: string;
  }): Promise<UserProfile> {
    const normalizedEmail = (email || '').trim().toLowerCase();
    const rateCheck = checkRateLimit(`change_pw:${normalizedEmail}`, 5, 180000);
    if (!rateCheck.allowed) {
      auditLogService.logSecurityEvent(
        'warning',
        `Rate limit acionado em alteração de senha para ${normalizedEmail}.`,
        { email: normalizedEmail }
      );
      throw new Error(`Muitas tentativas incorretas. Tente novamente em ${rateCheck.retryAfterSeconds} segundos.`);
    }

    if (!currentPassword) {
      throw new Error('Por favor, informe sua senha atual.');
    }

    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      throw new Error(strength.reason || 'A nova senha deve conter no mínimo 8 caracteres, incluindo letras e números.');
    }

    if (currentPassword.trim() === newPassword.trim()) {
      throw new Error('A nova senha deve ser diferente da senha atual.');
    }

    const users = getSavedUsers();
    const userIndex = users.findIndex((u) => u.email.toLowerCase() === normalizedEmail);
    if (userIndex === -1) {
      throw new Error('Conta não encontrada no banco local.');
    }

    const targetUser = users[userIndex];
    if (!targetUser.passwordHash) {
      throw new Error('Esta conta utiliza login social e não possui senha local cadastrada.');
    }

    const isCurrentValid = await verifyPassword(currentPassword, targetUser.passwordHash);
    if (!isCurrentValid) {
      recordFailedAttempt(`change_pw:${normalizedEmail}`, 5, 180000);
      auditLogService.logSecurityEvent(
        'warning',
        `Senha atual incorreta durante tentativa de troca de senha (${normalizedEmail}).`,
        { email: normalizedEmail }
      );
      throw new Error('A senha atual informada está incorreta.');
    }

    resetRateLimit(`change_pw:${normalizedEmail}`);
    const newHash = await hashPassword(newPassword);

    if (isSupabaseConfigured) {
      try {
        const client = await getSupabaseClient();
        if (client) {
          await client.auth.updateUser({ password: newPassword });
        }
      } catch (err: unknown) {
        logger.warn('Supabase', 'Não foi possível sincronizar a troca de senha na nuvem.', err);
      }
    }

    const updatedUser: UserProfile = {
      ...targetUser,
      passwordHash: newHash,
    };

    users[userIndex] = updatedUser;
    localStorage.setItem(STORAGE_KEY_USERS_DB, JSON.stringify(users));
    localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(updatedUser));
    auditLogService.logSecurityEvent('info', `Senha alterada com sucesso para ${normalizedEmail}.`, {
      email: normalizedEmail,
    });

    return updatedUser;
  },

  // Login Social (Google, Twitter/X, Facebook, LinkedIn)
  async loginSocial(payload: 'google' | 'facebook' | 'linkedin' | 'twitter' | SocialLoginPayload): Promise<UserProfile> {
    await new Promise((resolve) => setTimeout(resolve, 800));

    let provider: 'google' | 'facebook' | 'linkedin' | 'twitter';
    let email: string | undefined;
    let name: string | undefined;
    let avatarUrl: string | undefined;

    if (typeof payload === 'string') {
      provider = payload;
    } else {
      provider = payload.provider;
      email = payload.email;
      name = payload.name;
      avatarUrl = payload.avatarUrl;
    }

    const defaultNames: Record<string, string> = {
      google: 'Pablo Ricardo',
      twitter: 'Pablo Ricardo (X)',
      facebook: 'Pablo Ricardo (Facebook)',
      linkedin: 'Pablo Ricardo (LinkedIn)',
    };

    const finalEmail = (email || 'pabloracl@gmail.com').toLowerCase();
    const finalName = name || defaultNames[provider] || 'Usuário Conectado';
    const finalAvatar = avatarUrl || getSafeDicebearAvatar(finalName);

    const users = getSavedUsers();
    const existingIndex = users.findIndex((u) => u.email.toLowerCase() === finalEmail);

    const user: UserProfile = {
      id: existingIndex !== -1 ? users[existingIndex].id : `usr_${provider}_${Date.now()}`,
      name: finalName,
      email: finalEmail,
      avatarUrl: finalAvatar,
      provider,
      role: 'user',
      isEmailVerified: true,
      createdAt: new Date().toISOString(),
    };

    if (existingIndex !== -1) {
      const existingUser = users[existingIndex];
      // Conexão social autorizada: vincula ou atualiza o perfil mantendo credenciais existentes e ativando e-mail
      const updatedUser: UserProfile = {
        ...existingUser,
        name: finalName || existingUser.name,
        avatarUrl: finalAvatar || existingUser.avatarUrl,
        provider: existingUser.provider === 'credentials' ? 'credentials' : provider,
        isEmailVerified: true,
      };
      users[existingIndex] = updatedUser;
      localStorage.setItem(STORAGE_KEY_USERS_DB, JSON.stringify(users));
      localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(updatedUser));
      return updatedUser;
    }

    users.push(user);
    localStorage.setItem(STORAGE_KEY_USERS_DB, JSON.stringify(users));
    localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(user));

    return user;
  },

  // Login Real Oficial com Provedores OAuth (Google, X / Twitter, LinkedIn)
  async loginWithOAuthProvider(provider: 'google' | 'twitter' | 'linkedin'): Promise<{ error?: string }> {
    if (!isSupabaseConfigured) {
      return {
        error: 'O Supabase não está configurado nas variáveis de ambiente (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).',
      };
    }

    const providerNames: Record<string, string> = {
      google: 'Google',
      twitter: 'X (Twitter)',
      linkedin: 'LinkedIn',
    };
    const pName = providerNames[provider] || provider;

    try {
      // Pré-validação segura via endpoint público /auth/v1/settings (não consome state nem dispara 302)
      if (supabaseUrl && supabaseAnonKey) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);
        try {
          const settingsRes = await fetch(`${supabaseUrl}/auth/v1/settings`, {
            method: 'GET',
            headers: { apikey: supabaseAnonKey },
            signal: controller.signal,
          });
          if (settingsRes.ok) {
            const settingsJson = (await settingsRes.json()) as {
              external?: Record<string, boolean>;
            };
            if (settingsJson.external && settingsJson.external[provider] === false) {
              logger.warn('OAuth', `Provedor ${pName} está desativado no projeto Supabase.`);
              return {
                error: `O provedor ${pName} ainda não foi ativado no painel do Supabase. Ative-o em Authentication > Providers.`,
              };
            }
          }
        } catch {
          // Falha transitória ou timeout na checagem auxiliar: segue para o fluxo OAuth oficial
        } finally {
          clearTimeout(timeoutId);
        }
      }

      const client = await getSupabaseClient();
      if (!client) {
        return {
          error: 'Não foi possível inicializar a conexão com a nuvem.',
        };
      }

      const redirectTo = window.location.origin;
      logger.info('OAuth', `Iniciando autenticação ${pName}`, { redirectTo });

      const { data, error } = await client.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo,
          ...(provider === 'google'
            ? {
                queryParams: {
                  prompt: 'select_account',
                },
              }
            : {}),
        },
      });

      if (error) {
        logger.error('OAuth', `Erro retornado pelo Supabase ao iniciar ${pName}.`, error);
        if (
          error.message.includes('not enabled') ||
          error.message.includes('Unsupported provider') ||
          error.message.includes('validation_failed')
        ) {
          return {
            error: `O provedor ${pName} ainda não foi ativado no painel do Supabase. Ative o ${pName} em Authentication > Providers.`,
          };
        }
        return { error: error.message };
      }

      if (!data?.url) {
        return {
          error: `O Supabase não retornou a URL de redirecionamento para ${pName}. Verifique as Redirect URLs no painel.`,
        };
      }

      // Garante o redirecionamento caso o SDK não tenha navegado imediatamente
      logger.success('OAuth', `Redirecionando navegador para tela oficial do ${pName}...`);
      return {};
    } catch (err: unknown) {
      logger.error('OAuth', `Exceção ao iniciar autenticação com ${pName}.`, err);
      const msg = err instanceof Error ? err.message : `Erro ao iniciar autenticação com ${pName}`;
      return { error: msg };
    }
  },

  async loginWithGoogleReal(): Promise<{ error?: string }> {
    return this.loginWithOAuthProvider('google');
  },

  async loginWithTwitterReal(): Promise<{ error?: string }> {
    return this.loginWithOAuthProvider('twitter');
  },

  // Extrai e traduz erros retornados na URL de callback OAuth (?error=... ou #error=...)
  extractOAuthCallbackError(): string | null {
    if (typeof window === 'undefined') return null;

    const searchParams = new URLSearchParams(window.location.search);
    const hashRaw = window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(hashRaw);

    const errorCode =
      searchParams.get('error_code') ||
      searchParams.get('error') ||
      hashParams.get('error_code') ||
      hashParams.get('error');
    const errorDescription =
      searchParams.get('error_description') ||
      hashParams.get('error_description');

    if (!errorCode && !errorDescription) {
      return null;
    }

    const combined = `${errorCode || ''} ${errorDescription || ''}`.toLowerCase();
    let friendlyMessage: string;

    if (combined.includes('access_denied')) {
      friendlyMessage = 'Login com Google cancelado na tela de autorização.';
    } else if (combined.includes('provider is not enabled') || combined.includes('unsupported provider')) {
      friendlyMessage = 'O provedor Google não está ativado no painel do Supabase (Authentication > Providers).';
    } else if (combined.includes('redirect_uri_mismatch') || combined.includes('redirect')) {
      friendlyMessage = 'A URL de redirecionamento não está autorizada no Supabase ou no Google Cloud Console.';
    } else if (
      combined.includes('bad_oauth_state') ||
      combined.includes('flow_state_not_found') ||
      combined.includes('invalid_flow_state') ||
      combined.includes('pkce')
    ) {
      friendlyMessage = 'A sessão de login do Google expirou ou foi interrompida. Tente entrar novamente.';
    } else {
      friendlyMessage = errorDescription
        ? `Falha na autenticação Google: ${errorDescription}`
        : `Falha na autenticação Google (${errorCode}).`;
    }

    logger.error('OAuth', 'Erro recebido na URL de callback OAuth.', {
      errorCode,
      errorDescription,
    });

    this.cleanOAuthCallbackUrl();
    return friendlyMessage;
  },

  // Limpa parâmetros transitórios de callback OAuth da barra de endereços
  cleanOAuthCallbackUrl(): void {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;

    const url = new URL(window.location.href);
    const oauthQueryKeys = ['code', 'state', 'error', 'error_code', 'error_description'];
    let changed = false;

    for (const key of oauthQueryKeys) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }

    const hash = url.hash;
    if (
      hash &&
      /(access_token=|refresh_token=|provider_token=|error=|error_description=)/.test(hash)
    ) {
      url.hash = '';
      changed = true;
    }

    if (changed) {
      const cleanPath = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState({}, document.title, cleanPath || '/');
    }
  },

  // Converte e persiste o usuário retornado pelo Supabase Auth sem chamar getSession() novamente
  syncSupabaseUser(suUser: SupabaseUser): UserProfile {
    const rawProvider = suUser.app_metadata?.provider;
    const validProviders: ReadonlyArray<UserProfile['provider']> = [
      'credentials',
      'google',
      'facebook',
      'linkedin',
      'twitter',
    ];
    const suProvider: UserProfile['provider'] =
      typeof rawProvider === 'string' && validProviders.includes(rawProvider as UserProfile['provider'])
        ? (rawProvider as UserProfile['provider'])
        : 'google';

    const metadata = (suUser.user_metadata ?? {}) as Record<string, unknown>;
    const getMetaString = (key: string): string | undefined => {
      const val = metadata[key];
      return typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
    };

    const profile: UserProfile = {
      id: suUser.id,
      name:
        getMetaString('full_name') ||
        getMetaString('name') ||
        getMetaString('user_name') ||
        suUser.email?.split('@')[0] ||
        'Usuário Conectado',
      email: suUser.email || `${getMetaString('user_name') || 'usuario'}@nossobolso.app`,
      avatarUrl:
        getMetaString('avatar_url') ||
        getMetaString('picture') ||
        getSafeDicebearAvatar(suUser.id || 'usuario'),
      provider: suProvider,
      role: 'user',
      isEmailVerified: true,
      createdAt: suUser.created_at || new Date().toISOString(),
    };

    try {
      const users = getSavedUsers();
      const existingIndex = users.findIndex(
        (u) => u.email.toLowerCase() === profile.email.toLowerCase()
      );
      if (existingIndex !== -1) {
        users[existingIndex] = { ...users[existingIndex], ...profile, isEmailVerified: true };
      } else {
        users.push(profile);
      }
      localStorage.setItem(STORAGE_KEY_USERS_DB, JSON.stringify(users));
      localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(profile));
    } catch (storageErr: unknown) {
      logger.warn('OAuth', 'Não foi possível persistir perfil OAuth no localStorage; mantendo em memória.', storageErr);
    }

    return profile;
  },

  // Sincroniza sessão retornada de provedores OAuth (suporta Implicit #access_token e PKCE ?code= com diagnóstico real)
  async syncSupabaseSessionWithDiagnostics(): Promise<{ user: UserProfile | null; error?: string }> {
    try {
      const client = await getSupabaseClient();
      if (!client) return { user: null };

      // 1. Aguarda a inicialização interna do GoTrueClient (que detecta e processa a URL de retorno)
      const initResult = await client.auth.initialize();
      const initError = initResult?.error ?? null;

      const {
        data: { session },
        error: sessionError,
      } = await client.auth.getSession();

      if (session?.user) {
        const profile = this.syncSupabaseUser(session.user);
        this.cleanOAuthCallbackUrl();
        logger.success('OAuth', `Sessão sincronizada (${profile.provider}): ${profile.email}`);
        return { user: profile };
      }

      // 2. Fallback explícito para retorno Implicit (#access_token=...&refresh_token=...)
      if (typeof window !== 'undefined' && window.location.hash) {
        const hashRaw = window.location.hash.startsWith('#')
          ? window.location.hash.slice(1)
          : window.location.hash;
        const hashParams = new URLSearchParams(hashRaw);
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');

        if (accessToken && refreshToken) {
          logger.info('OAuth', 'Aplicando sessão explicitamente a partir do hash OAuth...');
          const { data: setData, error: setError } = await client.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (!setError && setData.session?.user) {
            const profile = this.syncSupabaseUser(setData.session.user);
            this.cleanOAuthCallbackUrl();
            logger.success('OAuth', `Sessão OAuth aplicada via hash (${profile.provider}): ${profile.email}`);
            return { user: profile };
          }
          if (setError) {
            logger.error('OAuth', 'Falha ao aplicar sessão do hash OAuth.', setError);
            this.cleanOAuthCallbackUrl();
            return {
              user: null,
              error: `Não foi possível concluir o login Google: ${setError.message}`,
            };
          }
        }
      }

      // 3. Fallback explícito para retorno PKCE (?code=...)
      if (typeof window !== 'undefined' && window.location.search) {
        const searchParams = new URLSearchParams(window.location.search);
        const code = searchParams.get('code');
        if (code) {
          logger.info('OAuth', 'Tentando troca explícita do código PKCE retornado na URL...');
          const { data: exchangeData, error: exchangeError } =
            await client.auth.exchangeCodeForSession(code);
          if (!exchangeError && exchangeData.session?.user) {
            const profile = this.syncSupabaseUser(exchangeData.session.user);
            this.cleanOAuthCallbackUrl();
            logger.success('OAuth', `Sessão PKCE concluída (${profile.provider}): ${profile.email}`);
            return { user: profile };
          }
          const rawReason = exchangeError?.message || initError?.message || 'Código de autorização inválido ou expirado.';
          logger.error('OAuth', 'Falha na troca do código OAuth retornado pelo Google.', {
            exchangeError,
            initError,
          });
          this.cleanOAuthCallbackUrl();
          return {
            user: null,
            error: rawReason.toLowerCase().includes('verifier')
              ? 'A sessão temporária de retorno do Google foi perdida pelo navegador. Tente clicar em Entrar com Google novamente na mesma aba.'
              : `Falha ao validar retorno do Google: ${rawReason}`,
          };
        }
      }

      if (initError || sessionError) {
        const errObj = initError || sessionError;
        logger.error('OAuth', 'Erro na inicialização/sessão do Supabase.', errObj);
        return {
          user: null,
          error: errObj?.message ? `Falha ao validar sessão Google: ${errObj.message}` : undefined,
        };
      }
    } catch (err: unknown) {
      logger.error('OAuth', 'Exceção ao sincronizar sessão Supabase.', err);
      const msg = err instanceof Error ? err.message : 'Erro inesperado ao validar sessão.';
      return { user: null, error: msg };
    }
    return { user: null };
  },

  // Sincroniza sessão retornada de provedores OAuth (Supabase)
  async syncSupabaseSession(): Promise<UserProfile | null> {
    const result = await this.syncSupabaseSessionWithDiagnostics();
    return result.user;
  },

  // Logout
  async logout(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 300));
    try {
      const client = await getSupabaseClient();
      if (client) {
        await client.auth.signOut({ scope: 'local' });
      }
    } catch {
      // Falha silenciosa se Supabase não estiver ativo
    }
    localStorage.removeItem(STORAGE_KEY_USER);
    logger.info('Auth', 'Sessão local encerrada com sucesso.');
  },
};
