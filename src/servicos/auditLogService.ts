/**
 * Serviço de Log de Auditoria para ações sensíveis do NossoBolso Finance OS.
 * Registra eventos como: restauração de backup, exclusão de conta, deleção de carteiras, redefinição de dados.
 */

import { logger } from '../utilidades/logger';

export type AuditSeverity = 'info' | 'warning' | 'critical';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action:
    | 'backup_restore'
    | 'backup_export'
    | 'wallet_delete'
    | 'wallet_transfer'
    | 'account_delete'
    | 'database_reset'
    | 'security_event';
  severity?: AuditSeverity;
  description: string;
  details?: Record<string, unknown>;
}

const STORAGE_KEY_AUDIT_LOGS = 'nossobolso_audit_logs';
const MAX_LOGS = 200;

export const auditLogService = {
  log(
    action: AuditLogEntry['action'],
    description: string,
    details?: Record<string, unknown>,
    severity: AuditSeverity = 'info'
  ): void {
    try {
      const logs = this.getLogs();
      const newEntry: AuditLogEntry = {
        id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        timestamp: new Date().toISOString(),
        action,
        severity,
        description,
        details,
      };

      logs.unshift(newEntry);
      if (logs.length > MAX_LOGS) {
        logs.length = MAX_LOGS;
      }

      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY_AUDIT_LOGS, JSON.stringify(logs));
      }
    } catch (err: unknown) {
      logger.warn('Segurança', 'Falha ao registrar log de auditoria.', err);
    }
  },

  logSecurityEvent(
    severity: AuditSeverity,
    description: string,
    details?: Record<string, unknown>
  ): void {
    this.log('security_event', description, details, severity);
    if (severity === 'critical') {
      logger.error('Segurança', description, details);
    } else if (severity === 'warning') {
      logger.warn('Segurança', description, details);
    } else {
      logger.info('Segurança', description, details);
    }
  },

  getLogs(): AuditLogEntry[] {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(STORAGE_KEY_AUDIT_LOGS);
      return raw ? (JSON.parse(raw) as AuditLogEntry[]) : [];
    } catch {
      return [];
    }
  },

  getSuspiciousEvents(): AuditLogEntry[] {
    return this.getLogs().filter(
      (entry) =>
        entry.action === 'security_event' &&
        (entry.severity === 'warning' || entry.severity === 'critical')
    );
  },

  clearLogs(): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY_AUDIT_LOGS);
    }
  },
};
