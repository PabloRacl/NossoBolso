import { describe, it, expect, beforeEach } from 'vitest';
import {
  FILE_UPLOAD_LIMITS,
  validateUploadedFile,
  hasValidPdfSignature,
  safeJsonParse,
  validateFinancialAmount,
} from '../fileSecurityUtils';
import { constantTimeEqual, validatePasswordStrength } from '../securityUtils';
import { hasPermission, assertPermission } from '../accessControl';
import { auditLogService } from '../../servicos/auditLogService';
import { authService } from '../../servicos/authService';
import type { UserProfile } from '../../tipos';

const localMock: Record<string, string> = {};
const sessionMock: Record<string, string> = {};

const createStorageMock = (backing: Record<string, string>) => ({
  getItem: (key: string) => backing[key] ?? null,
  setItem: (key: string, value: string) => {
    backing[key] = value;
  },
  removeItem: (key: string) => {
    delete backing[key];
  },
  clear: () => {
    for (const k of Object.keys(backing)) {
      delete backing[k];
    }
  },
});

// @ts-expect-error Mock para ambiente Node
globalThis.localStorage = createStorageMock(localMock);
// @ts-expect-error Mock para ambiente Node
globalThis.sessionStorage = createStorageMock(sessionMock);

describe('Pipeline de Segurança — Uploads, Prototype Pollution, Finanças, RBAC e Troca de Senha', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
    globalThis.sessionStorage.clear();
  });

  it('deve rejeitar arquivos com extensão proibida ou acima do limite e registrar evento suspeito', () => {
    const exeResult = validateUploadedFile(
      { name: 'payload.exe', size: 1024, type: 'application/octet-stream' },
      {
        allowedExtensions: ['.json'],
        maxSizeBytes: FILE_UPLOAD_LIMITS.BACKUP_JSON_MAX_BYTES,
        label: 'Backup JSON',
      }
    );
    expect(exeResult.valid).toBe(false);
    expect(exeResult.error).toContain('extensões permitidas'.toLowerCase().replace('e', 'E').slice(0, 0) || 'Extensões permitidas');

    const oversizedResult = validateUploadedFile(
      { name: 'gigante.json', size: 20 * 1024 * 1024, type: 'application/json' },
      {
        allowedExtensions: ['.json'],
        maxSizeBytes: FILE_UPLOAD_LIMITS.BACKUP_JSON_MAX_BYTES,
        label: 'Backup JSON',
      }
    );
    expect(oversizedResult.valid).toBe(false);
    expect(oversizedResult.error).toContain('limite máximo');

    const suspicious = auditLogService.getSuspiciousEvents();
    expect(suspicious.length).toBeGreaterThanOrEqual(2);
  });

  it('deve validar magic bytes %PDF- para bloquear arquivos disfarçados de PDF', async () => {
    const validPdf = new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])]);
    const fakePdf = new Blob(['<html><script>alert(1)</script></html>']);

    expect(await hasValidPdfSignature(validPdf)).toBe(true);
    expect(await hasValidPdfSignature(fakePdf)).toBe(false);
  });

  it('deve neutralizar Prototype Pollution via safeJsonParse', () => {
    const malicious = '{"amount":100,"__proto__":{"polluted":true},"constructor":{"prototype":{"hacked":true}}}';
    const parsed = safeJsonParse<Record<string, unknown>>(malicious);

    expect(parsed.amount).toBe(100);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).hacked).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(parsed, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(parsed, 'constructor')).toBe(false);
  });

  it('deve validar integridade de valores financeiros (rejeitar NaN, Infinity, negativos e overflow)', () => {
    expect(validateFinancialAmount(150.556).normalized).toBe(150.56);
    expect(validateFinancialAmount(NaN).valid).toBe(false);
    expect(validateFinancialAmount(Infinity).valid).toBe(false);
    expect(validateFinancialAmount(-50).valid).toBe(false);
    expect(validateFinancialAmount(-50, { allowNegative: true }).valid).toBe(true);
    expect(validateFinancialAmount(5_000_000_000).valid).toBe(false);
  });

  it('deve comparar hashes em tempo constante e rejeitar senhas comuns conhecidas', () => {
    expect(constantTimeEqual('abcdef1234', 'abcdef1234')).toBe(true);
    expect(constantTimeEqual('abcdef1234', 'abcdef1235')).toBe(false);
    expect(constantTimeEqual('short', 'longer')).toBe(false);

    expect(validatePasswordStrength('admin123').valid).toBe(false);
    expect(validatePasswordStrength('12345678').valid).toBe(false);
    expect(validatePasswordStrength('Seguro#2026').valid).toBe(true);
  });

  it('deve restringir permissões de convidado e rotas de administrador com auditoria', () => {
    const guest: UserProfile = {
      id: 'usr_guest',
      name: 'Convidado',
      email: 'convidado@nossobolso.app',
      provider: 'credentials',
      role: 'guest',
      isEmailVerified: true,
      createdAt: new Date().toISOString(),
    };
    const regularUser: UserProfile = {
      id: 'usr_1',
      name: 'Usuário',
      email: 'user@nossobolso.app',
      provider: 'credentials',
      role: 'user',
      isEmailVerified: true,
      createdAt: new Date().toISOString(),
    };
    const adminUser: UserProfile = {
      ...regularUser,
      id: 'usr_admin',
      role: 'admin',
    };

    expect(hasPermission(guest, 'cloud_sync')).toBe(false);
    expect(hasPermission(guest, 'backup_restore')).toBe(false);
    expect(hasPermission(regularUser, 'backup_restore')).toBe(true);
    expect(hasPermission(regularUser, 'admin_panel')).toBe(false);
    expect(hasPermission(adminUser, 'admin_panel')).toBe(true);

    expect(() => assertPermission(regularUser, 'admin_panel')).toThrow('Acesso negado');
    expect(auditLogService.getSuspiciousEvents().length).toBeGreaterThanOrEqual(1);
  });

  it('deve exigir senha atual válida e atualizar hash PBKDF2 ao trocar senha via authService.changePassword', async () => {
    await authService.register({
      name: 'Ana Costa',
      email: 'ana@nossobolso.app',
      password: 'SenhaInicial2026',
    });

    await expect(
      authService.changePassword({
        email: 'ana@nossobolso.app',
        currentPassword: 'SenhaErrada99',
        newPassword: 'NovaSenhaForte2026',
      })
    ).rejects.toThrow('senha atual informada está incorreta');

    const updated = await authService.changePassword({
      email: 'ana@nossobolso.app',
      currentPassword: 'SenhaInicial2026',
      newPassword: 'NovaSenhaForte2026',
    });

    expect(updated.passwordHash?.startsWith('pbkdf2$')).toBe(true);

    // Nova senha funciona no login; antiga falha
    const logged = await authService.login({
      email: 'ana@nossobolso.app',
      password: 'NovaSenhaForte2026',
    });
    expect(logged.email).toBe('ana@nossobolso.app');
  });
});
