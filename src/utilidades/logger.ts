/**
 * logger.ts
 * Sistema centralizado de logs estruturados para o console do navegador (Frontend)
 * com badges visuais por nível/domínio, horário local e proteção contra vazamento de segredos.
 */

export type LogLevel = 'debug' | 'info' | 'success' | 'warn' | 'error';

export type LogModule =
  | 'App'
  | 'Auth'
  | 'OAuth'
  | 'Supabase'
  | 'DB'
  | 'PWA'
  | 'Sync'
  | 'Notificações'
  | 'Segurança';

interface BadgeStyle {
  label: string;
  css: string;
}

const BADGE_STYLES: Record<LogLevel, BadgeStyle> = {
  debug: {
    label: 'DEBUG',
    css: 'background:#334155;color:#cbd5e1;font-weight:700;padding:1px 6px;border-radius:4px;',
  },
  info: {
    label: 'INFO',
    css: 'background:#0369a1;color:#e0f2fe;font-weight:700;padding:1px 6px;border-radius:4px;',
  },
  success: {
    label: 'OK',
    css: 'background:#047857;color:#d1fae5;font-weight:700;padding:1px 6px;border-radius:4px;',
  },
  warn: {
    label: 'AVISO',
    css: 'background:#b45309;color:#fef3c7;font-weight:700;padding:1px 6px;border-radius:4px;',
  },
  error: {
    label: 'ERRO',
    css: 'background:#be123c;color:#ffe4e6;font-weight:700;padding:1px 6px;border-radius:4px;',
  },
};

const MODULE_STYLE =
  'background:#0f172a;color:#34d399;border:1px solid #1e293b;font-weight:700;padding:1px 6px;border-radius:4px;';
const TIME_STYLE = 'color:#64748b;font-weight:500;';
const TEXT_STYLE = 'color:inherit;font-weight:500;';

const SENSITIVE_KEY_PATTERN = /(password|senha|token|secret|apikey|anon_key|authorization|code_verifier)/i;

function isProductionEnv(): boolean {
  try {
    return Boolean(import.meta.env?.PROD);
  } catch {
    return false;
  }
}

function isBrowserConsole(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function formatTimestamp(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  const s = String(now.getSeconds()).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function sanitizeDetails(details: unknown): unknown {
  if (details === null || details === undefined) return undefined;
  if (details instanceof Error) {
    return { name: details.name, message: details.message };
  }
  if (typeof details !== 'object') {
    return details;
  }
  if (Array.isArray(details)) {
    return details.map((item) => sanitizeDetails(item));
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = '[PROTEGIDO]';
    } else if (typeof value === 'object' && value !== null && !(value instanceof Date)) {
      sanitized[key] = sanitizeDetails(value);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

function emitLog(level: LogLevel, module: LogModule, message: string, details?: unknown): void {
  // Em produção, suprime logs verbosos (debug/info/success) mantendo avisos e erros
  if (isProductionEnv() && (level === 'debug' || level === 'info' || level === 'success')) {
    return;
  }

  const time = formatTimestamp();
  const badge = BADGE_STYLES[level];
  const safeDetails = details !== undefined ? sanitizeDetails(details) : undefined;

  const consoleMethod =
    level === 'error'
      ? console.error
      : level === 'warn'
        ? console.warn
        : level === 'debug'
          ? console.debug
          : console.log;

  if (isBrowserConsole()) {
    const format = `%c${time}%c %c${badge.label}%c %c${module}%c ${message}`;
    if (safeDetails !== undefined) {
      consoleMethod(format, TIME_STYLE, '', badge.css, '', MODULE_STYLE, TEXT_STYLE, safeDetails);
    } else {
      consoleMethod(format, TIME_STYLE, '', badge.css, '', MODULE_STYLE, TEXT_STYLE);
    }
    return;
  }

  // Fallback limpo para ambiente Node/Vitest
  const plain = `[${time}] [${badge.label}] [${module}] ${message}`;
  if (safeDetails !== undefined) {
    consoleMethod(plain, safeDetails);
  } else {
    consoleMethod(plain);
  }
}

export const logger = {
  debug(module: LogModule, message: string, details?: unknown): void {
    emitLog('debug', module, message, details);
  },
  info(module: LogModule, message: string, details?: unknown): void {
    emitLog('info', module, message, details);
  },
  success(module: LogModule, message: string, details?: unknown): void {
    emitLog('success', module, message, details);
  },
  warn(module: LogModule, message: string, details?: unknown): void {
    emitLog('warn', module, message, details);
  },
  error(module: LogModule, message: string, details?: unknown): void {
    emitLog('error', module, message, details);
  },
  /**
   * Exibe o cabeçalho organizado do aplicativo no console do navegador (somente dev).
   */
  printBootBanner(options: {
    version: string;
    supabaseConfigured: boolean;
    supabaseHost?: string;
    origin: string;
  }): void {
    if (isProductionEnv() || !isBrowserConsole()) return;

    const envLabel = options.supabaseConfigured
      ? `Supabase Online (${options.supabaseHost || 'configurado'})`
      : 'Modo Local-First (Offline)';

    console.log(
      '%c NOSSO BOLSO %c Finance OS v' + options.version + ' %c ' + envLabel + ' ',
      'background:linear-gradient(90deg,#059669,#0d9488);color:#ffffff;font-weight:900;padding:4px 10px;border-radius:6px 0 0 6px;font-size:12px;',
      'background:#0f172a;color:#34d399;font-weight:700;padding:4px 10px;border-top:1px solid #1e293b;border-bottom:1px solid #1e293b;font-size:12px;',
      'background:#1e293b;color:#e2e8f0;font-weight:600;padding:4px 10px;border-radius:0 6px 6px 0;font-size:12px;'
    );
    emitLog('info', 'App', `Origem ativa: ${options.origin}`);
  },
};
