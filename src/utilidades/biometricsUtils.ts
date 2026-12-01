/**
 * biometricsUtils.ts - Suporte a Autenticação Biométrica via WebAuthn (Touch ID, Face ID, Windows Hello, Android Biometrics)
 * Diretrizes: TypeScript Estrito (Zero any), Português do Brasil, Local-First e Seguro.
 */

const STORAGE_PREFIX = 'nossobolso_biometrics_';

export interface BiometricStatus {
  isSupported: boolean;
  isConfigured: boolean;
}

/**
 * Converte ArrayBuffer para string Base64Url
 */
export function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64url');
  }
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

/**
 * Converte string Base64Url para Uint8Array
 */
export function base64UrlToBuffer(base64Url: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64Url, 'base64url'));
  }
  let base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getLocalStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
  } catch {
    return null;
  }
  return null;
}

/**
 * Verifica se o dispositivo e o navegador possuem suporte a autenticador de plataforma (biometria)
 */
export async function isBiometricsSupported(): Promise<boolean> {
  try {
    if (
      typeof window === 'undefined' ||
      !window.PublicKeyCredential ||
      typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function'
    ) {
      return false;
    }

    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/**
 * Verifica se a biometria já foi habilitada/configurada para um determinado usuário
 */
export function isBiometricsConfiguredForUser(userId: string): boolean {
  if (!userId) return false;
  const storage = getLocalStorage();
  if (!storage) return false;
  const credentialId = storage.getItem(`${STORAGE_PREFIX}${userId}`);
  return Boolean(credentialId && credentialId.length > 10);
}

/**
 * Obtém o status completo de biometria para o usuário ativo
 */
export async function getBiometricStatus(userId: string): Promise<BiometricStatus> {
  const isSupported = await isBiometricsSupported();
  const isConfigured = isSupported && isBiometricsConfiguredForUser(userId);
  return { isSupported, isConfigured };
}

/**
 * Registra a credencial biométrica do usuário no dispositivo local
 */
export async function registerBiometricCredential(user: {
  id: string;
  name: string;
  email: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const isSupported = await isBiometricsSupported();
    if (!isSupported) {
      return { success: false, error: 'O seu dispositivo ou navegador não suporta autenticação biométrica.' };
    }

    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);

    // Converte userId para bytes
    const encoder = new TextEncoder();
    const userHandle = encoder.encode(user.id);

    const creationOptions: PublicKeyCredentialCreationOptions = {
      challenge,
      rp: {
        name: 'NossoBolso Finance OS',
        id: window.location.hostname === 'localhost' ? 'localhost' : window.location.hostname,
      },
      user: {
        id: userHandle,
        name: user.email,
        displayName: user.name,
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },  // ES256
        { alg: -257, type: 'public-key' }, // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60000,
      attestation: 'none',
    };

    const credential = await navigator.credentials.create({
      publicKey: creationOptions,
    }) as PublicKeyCredential | null;

    if (!credential) {
      return { success: false, error: 'Não foi possível registrar a biometria.' };
    }

    const rawIdBase64 = bufferToBase64Url(credential.rawId);
    localStorage.setItem(`${STORAGE_PREFIX}${user.id}`, rawIdBase64);

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Falha ao registrar biometria.';
    if (msg.includes('NotAllowedError') || msg.includes('cancel')) {
      return { success: false, error: 'O cadastro biométrico foi cancelado pelo usuário.' };
    }
    return { success: false, error: msg };
  }
}

/**
 * Autentica o usuário utilizando o leitor biométrico do dispositivo
 */
export async function authenticateWithBiometrics(userId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const isSupported = await isBiometricsSupported();
    if (!isSupported) {
      return { success: false, error: 'Biometria indisponível neste dispositivo.' };
    }

    const savedCredentialId = localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    if (!savedCredentialId) {
      return { success: false, error: 'Nenhuma biometria cadastrada para este usuário.' };
    }

    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);

    const credentialBuffer = base64UrlToBuffer(savedCredentialId);

    const requestOptions: PublicKeyCredentialRequestOptions = {
      challenge,
      timeout: 60000,
      rpId: window.location.hostname === 'localhost' ? 'localhost' : window.location.hostname,
      userVerification: 'required',
      allowCredentials: [
        {
          id: credentialBuffer as unknown as BufferSource,
          type: 'public-key',
          transports: ['internal'],
        },
      ],
    };

    const assertion = await navigator.credentials.get({
      publicKey: requestOptions,
    }) as PublicKeyCredential | null;

    if (!assertion) {
      return { success: false, error: 'Desbloqueio biométrico não concluído.' };
    }

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro na leitura biométrica.';
    if (msg.includes('NotAllowedError') || msg.includes('cancel')) {
      return { success: false, error: 'Leitura biométrica cancelada.' };
    }
    return { success: false, error: msg };
  }
}

/**
 * Remove a credencial biométrica do usuário localmente
 */
export function removeBiometricCredential(userId: string): void {
  if (!userId) return;
  const storage = getLocalStorage();
  if (storage) {
    storage.removeItem(`${STORAGE_PREFIX}${userId}`);
  }
}
