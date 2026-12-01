import { auditLogService } from '../servicos/auditLogService';

export const FILE_UPLOAD_LIMITS = {
  BACKUP_JSON_MAX_BYTES: 10 * 1024 * 1024, // 10 MB
  OFX_MAX_BYTES: 5 * 1024 * 1024, // 5 MB
  DOCUMENT_PDF_MAX_BYTES: 15 * 1024 * 1024, // 15 MB
  MAX_FINANCIAL_AMOUNT: 1_000_000_000, // R$ 1 bilhão
} as const;

export interface FileValidationPolicy {
  allowedExtensions: readonly string[];
  allowedMimeTypes?: readonly string[];
  maxSizeBytes: number;
  label: string;
}

export interface FileValidationResult {
  valid: boolean;
  error?: string;
}

const DANGEROUS_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Valida extensão, MIME type e tamanho máximo de um arquivo antes do processamento.
 * Registra tentativas rejeitadas no log de auditoria de segurança.
 */
export function validateUploadedFile(
  file: Pick<File, 'name' | 'size' | 'type'>,
  policy: FileValidationPolicy
): FileValidationResult {
  const lowerName = (file.name || '').trim().toLowerCase();
  const hasAllowedExt = policy.allowedExtensions.some((ext) => lowerName.endsWith(ext.toLowerCase()));

  if (!hasAllowedExt) {
    const allowedText = policy.allowedExtensions.join(', ');
    auditLogService.logSecurityEvent(
      'warning',
      `Upload rejeitado (${policy.label}): extensão não permitida.`,
      { fileName: file.name, mimeType: file.type, size: file.size }
    );
    return {
      valid: false,
      error: `Tipo de arquivo inválido para ${policy.label}. Extensões permitidas: ${allowedText}.`,
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      error: 'O arquivo selecionado está vazio.',
    };
  }

  if (file.size > policy.maxSizeBytes) {
    const maxMb = (policy.maxSizeBytes / (1024 * 1024)).toFixed(0);
    auditLogService.logSecurityEvent(
      'warning',
      `Upload rejeitado (${policy.label}): tamanho excede o limite de ${maxMb} MB.`,
      { fileName: file.name, size: file.size, maxSizeBytes: policy.maxSizeBytes }
    );
    return {
      valid: false,
      error: `Arquivo muito grande. O limite máximo para ${policy.label} é ${maxMb} MB.`,
    };
  }

  if (
    policy.allowedMimeTypes &&
    policy.allowedMimeTypes.length > 0 &&
    file.type &&
    !policy.allowedMimeTypes.includes(file.type)
  ) {
    auditLogService.logSecurityEvent(
      'warning',
      `Upload rejeitado (${policy.label}): MIME type suspeito (${file.type}).`,
      { fileName: file.name, mimeType: file.type }
    );
    return {
      valid: false,
      error: `Formato MIME não autorizado (${file.type}) para ${policy.label}.`,
    };
  }

  return { valid: true };
}

/**
 * Verifica os magic bytes (%PDF-) no cabeçalho de um arquivo PDF para impedir arquivos disfarçados.
 */
export async function hasValidPdfSignature(file: Blob): Promise<boolean> {
  try {
    const headerSlice = file.slice(0, 5);
    const buffer = await headerSlice.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    // %PDF- em ASCII: 0x25 0x50 0x44 0x46 0x2D
    return (
      bytes.length >= 5 &&
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d
    );
  } catch {
    return false;
  }
}

/**
 * Faz JSON.parse removendo chaves perigosas (__proto__, constructor, prototype)
 * para prevenir ataques de Prototype Pollution em arquivos de backup importados.
 */
export function safeJsonParse<T>(rawText: string): T {
  return JSON.parse(rawText, (key, value: unknown) => {
    if (DANGEROUS_JSON_KEYS.has(key)) {
      return undefined;
    }
    return value;
  }) as T;
}

/**
 * Valida integridade de valores monetários/financeiros (finito, sem NaN/Infinity e dentro dos limites).
 */
export function validateFinancialAmount(
  value: unknown,
  options?: { allowZero?: boolean; allowNegative?: boolean; max?: number }
): { valid: boolean; normalized: number; error?: string } {
  const numeric = typeof value === 'number' ? value : Number(value);
  const max = options?.max ?? FILE_UPLOAD_LIMITS.MAX_FINANCIAL_AMOUNT;

  if (!Number.isFinite(numeric)) {
    return { valid: false, normalized: 0, error: 'Valor monetário inválido.' };
  }

  if (!options?.allowNegative && numeric < 0) {
    return { valid: false, normalized: 0, error: 'O valor financeiro não pode ser negativo.' };
  }

  if (!options?.allowZero && numeric === 0) {
    return { valid: false, normalized: 0, error: 'O valor financeiro deve ser maior que zero.' };
  }

  if (Math.abs(numeric) > max) {
    return { valid: false, normalized: 0, error: 'O valor excede o limite operacional permitido.' };
  }

  const rounded = Math.round(numeric * 100) / 100;
  return { valid: true, normalized: rounded };
}
