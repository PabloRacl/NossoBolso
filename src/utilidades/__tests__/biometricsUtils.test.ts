import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  bufferToBase64Url,
  base64UrlToBuffer,
  isBiometricsConfiguredForUser,
  removeBiometricCredential,
  isBiometricsSupported,
} from '../biometricsUtils';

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

// @ts-expect-error Mock de localStorage para ambiente Node
globalThis.localStorage = mockLocalStorage;

describe('biometricsUtils — Autenticação Biométrica WebAuthn', () => {
  beforeEach(() => {
    mockLocalStorage.clear();
    vi.restoreAllMocks();
  });

  it('deve codificar ArrayBuffer para Base64Url e decodificar de volta sem perdas', () => {
    const originalBytes = new Uint8Array([1, 2, 3, 255, 128, 64, 32, 16, 8, 4, 2, 0]);
    const base64Url = bufferToBase64Url(originalBytes.buffer);

    expect(typeof base64Url).toBe('string');
    expect(base64Url).not.toContain('+');
    expect(base64Url).not.toContain('/');
    expect(base64Url).not.toContain('=');

    const decodedBytes = base64UrlToBuffer(base64Url);
    expect(Array.from(decodedBytes)).toEqual(Array.from(originalBytes));
  });

  it('deve verificar e remover credencial biométrica do usuário no localStorage', () => {
    const userId = 'usuario-teste-123';
    expect(isBiometricsConfiguredForUser(userId)).toBe(false);

    localStorage.setItem(`nossobolso_biometrics_${userId}`, 'credencial-valida-teste-base64');
    expect(isBiometricsConfiguredForUser(userId)).toBe(true);

    removeBiometricCredential(userId);
    expect(isBiometricsConfiguredForUser(userId)).toBe(false);
  });

  it('deve retornar falso para suporte biométrico quando PublicKeyCredential não estiver disponível', async () => {
    // No ambiente node do Vitest, window.PublicKeyCredential não está definido por padrão
    const supported = await isBiometricsSupported();
    expect(supported).toBe(false);
  });
});
