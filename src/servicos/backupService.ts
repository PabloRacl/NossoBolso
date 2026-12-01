import { db } from './db';
import { Transaction, Wallet, Category, Goal, DebtContract, Budget, RecurringTransaction, PantryItem, VehicleRecord, Vehicle } from '../tipos';
import { getErrorMessage } from '../utilidades/errorUtils';
import {
  FILE_UPLOAD_LIMITS,
  validateUploadedFile,
  safeJsonParse,
  validateFinancialAmount,
} from '../utilidades/fileSecurityUtils';
import { auditLogService } from './auditLogService';
import { logger } from '../utilidades/logger';

export interface BackupPayload {
  version: string;
  exportDate: string;
  data: {
    transactions: Transaction[];
    wallets: Wallet[];
    categories: Category[];
    goals: Goal[];
    debtContracts: DebtContract[];
    budgets: Budget[];
    recurringTransactions: RecurringTransaction[];
    pantryItems: PantryItem[];
    vehicleRecords: VehicleRecord[];
    vehicles: Vehicle[];
  };
}

export async function exportDatabaseJSON(): Promise<void> {
  const transactions = await db.transactions.toArray();
  const wallets = await db.wallets.toArray();
  const categories = await db.categories.toArray();
  const goals = await db.goals.toArray();
  const debtContracts = await db.debtContracts.toArray();
  const budgets = await db.budgets.toArray();
  const recurringTransactions = await db.recurringTransactions.toArray();
  const pantryItems = await db.pantryItems.toArray();
  const vehicleRecords = await db.vehicleRecords.toArray();
  const vehicles = await db.vehicles.toArray();

  const backupData: BackupPayload = {
    version: '2.0.0',
    exportDate: new Date().toISOString(),
    data: {
      transactions,
      wallets,
      categories,
      goals,
      debtContracts,
      budgets,
      recurringTransactions,
      pantryItems,
      vehicleRecords,
      vehicles,
    },
  };

  const jsonString = JSON.stringify(backupData, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const todayStr = new Date().toISOString().split('T')[0];
  const downloadLink = document.createElement('a');
  downloadLink.href = url;
  downloadLink.download = `nosso-bolso-backup-${todayStr}.json`;
  document.body.appendChild(downloadLink);
  downloadLink.click();
  document.body.removeChild(downloadLink);
  URL.revokeObjectURL(url);
}

export async function importDatabaseJSON(file: File): Promise<{ success: boolean; message: string; count: number }> {
  const fileCheck = validateUploadedFile(file, {
    allowedExtensions: ['.json'],
    allowedMimeTypes: ['application/json', 'text/json', 'text/plain'],
    maxSizeBytes: FILE_UPLOAD_LIMITS.BACKUP_JSON_MAX_BYTES,
    label: 'Backup JSON',
  });

  if (!fileCheck.valid) {
    return {
      success: false,
      message: fileCheck.error || 'Arquivo de backup inválido.',
      count: 0,
    };
  }

  return new Promise((resolve) => {
    const reader = new FileReader();

    reader.onload = async (e) => {
      try {
        const text = e.target?.result as string;
        if (!text) {
          resolve({ success: false, message: 'Arquivo vazio.', count: 0 });
          return;
        }

        const payload = safeJsonParse<BackupPayload>(text);
        if (!payload || !payload.data || typeof payload.data !== 'object' || !Array.isArray(payload.data.transactions)) {
          resolve({ success: false, message: 'Formato de arquivo de backup inválido.', count: 0 });
          return;
        }

        const { data } = payload;

        // Validação de integridade financeira dos lançamentos antes de gravar
        const sanitizedTransactions: Transaction[] = [];
        for (const tx of data.transactions) {
          if (!tx || typeof tx !== 'object' || typeof tx.id !== 'string' || typeof tx.description !== 'string') {
            continue;
          }
          const amountCheck = validateFinancialAmount(tx.amount, { allowZero: true });
          if (!amountCheck.valid || (tx.type !== 'income' && tx.type !== 'expense')) {
            continue;
          }
          sanitizedTransactions.push({
            ...tx,
            description: tx.description.trim().slice(0, 300),
            amount: amountCheck.normalized,
          });
        }

        const sanitizedWallets: Wallet[] = Array.isArray(data.wallets)
          ? data.wallets
              .filter((w) => w && typeof w.id === 'string' && typeof w.name === 'string')
              .map((w) => {
                const bal = validateFinancialAmount(w.balance, { allowZero: true, allowNegative: true });
                return {
                  ...w,
                  name: w.name.trim().slice(0, 120),
                  balance: bal.valid ? bal.normalized : 0,
                };
              })
          : [];

        // Transactional clear & re-population
        await db.transaction('rw', [
          db.transactions,
          db.wallets,
          db.categories,
          db.goals,
          db.debtContracts,
          db.budgets,
          db.recurringTransactions,
          db.pantryItems,
          db.vehicleRecords,
          db.vehicles,
        ], async () => {
          await db.transactions.clear();
          await db.wallets.clear();
          await db.categories.clear();
          await db.goals.clear();
          await db.debtContracts.clear();
          await db.budgets.clear();
          await db.recurringTransactions.clear();
          await db.pantryItems.clear();
          await db.vehicleRecords.clear();
          await db.vehicles.clear();

          if (sanitizedWallets.length) await db.wallets.bulkAdd(sanitizedWallets);
          if (Array.isArray(data.categories) && data.categories.length) await db.categories.bulkAdd(data.categories);
          if (sanitizedTransactions.length) await db.transactions.bulkAdd(sanitizedTransactions);
          if (Array.isArray(data.goals) && data.goals.length) await db.goals.bulkAdd(data.goals);
          if (Array.isArray(data.debtContracts) && data.debtContracts.length) await db.debtContracts.bulkAdd(data.debtContracts);
          if (Array.isArray(data.budgets) && data.budgets.length) await db.budgets.bulkAdd(data.budgets);
          if (Array.isArray(data.recurringTransactions) && data.recurringTransactions.length) await db.recurringTransactions.bulkAdd(data.recurringTransactions);
          if (Array.isArray(data.pantryItems) && data.pantryItems.length) await db.pantryItems.bulkAdd(data.pantryItems);
          if (Array.isArray(data.vehicleRecords) && data.vehicleRecords.length) await db.vehicleRecords.bulkAdd(data.vehicleRecords);
          if (Array.isArray(data.vehicles) && data.vehicles.length) await db.vehicles.bulkAdd(data.vehicles);
        });

        const totalItems = sanitizedTransactions.length + sanitizedWallets.length;
        auditLogService.log('backup_restore', `Backup restaurado (${totalItems} registros válidos).`, {
          fileName: file.name,
          transactions: sanitizedTransactions.length,
          wallets: sanitizedWallets.length,
        });

        resolve({
          success: true,
          message: `Restauração concluída com sucesso! ${totalItems} registros importados.`,
          count: totalItems,
        });
      } catch (err: unknown) {
        const errorMsg = getErrorMessage(err);
        logger.error('DB', 'Erro na importação do backup.', err);
        resolve({ success: false, message: `Falha ao processar backup: ${errorMsg}`, count: 0 });
      }
    };

    reader.onerror = () => {
      resolve({ success: false, message: 'Erro ao ler arquivo do disco.', count: 0 });
    };

    reader.readAsText(file);
  });
}
