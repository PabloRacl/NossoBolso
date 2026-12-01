import type { UserProfile } from '../tipos';
import { auditLogService } from '../servicos/auditLogService';

export type AppPermission =
  | 'cloud_sync'
  | 'backup_export'
  | 'backup_restore'
  | 'change_password'
  | 'security_audit'
  | 'admin_panel';

type EffectiveRole = 'guest' | 'user' | 'admin';

const ROLE_PERMISSIONS: Record<EffectiveRole, ReadonlySet<AppPermission>> = {
  guest: new Set<AppPermission>([]),
  user: new Set<AppPermission>([
    'cloud_sync',
    'backup_export',
    'backup_restore',
    'change_password',
    'security_audit',
  ]),
  admin: new Set<AppPermission>([
    'cloud_sync',
    'backup_export',
    'backup_restore',
    'change_password',
    'security_audit',
    'admin_panel',
  ]),
};

export function resolveEffectiveRole(user: UserProfile | null): EffectiveRole {
  if (!user || user.role === 'guest' || user.id === 'usr_guest') {
    return 'guest';
  }
  if (user.role === 'admin') {
    return 'admin';
  }
  return 'user';
}

export function hasPermission(user: UserProfile | null, permission: AppPermission): boolean {
  const role = resolveEffectiveRole(user);
  return ROLE_PERMISSIONS[role].has(permission);
}

export function assertPermission(user: UserProfile | null, permission: AppPermission): void {
  if (!hasPermission(user, permission)) {
    const role = resolveEffectiveRole(user);
    auditLogService.logSecurityEvent(
      'warning',
      `Tentativa de acesso negado para permissão "${permission}" (perfil: ${role}).`,
      { permission, role, userId: user?.id ?? 'anonymous' }
    );
    throw new Error('Acesso negado: sua conta não possui permissão para executar esta operação.');
  }
}
