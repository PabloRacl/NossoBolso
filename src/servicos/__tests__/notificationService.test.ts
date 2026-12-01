import { describe, it, expect, beforeEach, vi } from 'vitest';
import { notificationService } from '../notificationService';
import { Transaction } from '../../tipos';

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

function formatDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

describe('notificationService — Gerenciador de Notificações Locais', () => {
  beforeEach(() => {
    mockLocalStorage.clear();
    vi.restoreAllMocks();
  });

  it('deve identificar corretamente contas a vencer nos próximos 3 dias e ignorar receitas', () => {
    const today = new Date();
    const todayStr = formatDate(today);

    const inTwoDays = new Date();
    inTwoDays.setDate(today.getDate() + 2);
    const inTwoDaysStr = formatDate(inTwoDays);

    const inTenDays = new Date();
    inTenDays.setDate(today.getDate() + 10);
    const inTenDaysStr = formatDate(inTenDays);

    const pastDate = new Date();
    pastDate.setDate(today.getDate() - 5);
    const pastDateStr = formatDate(pastDate);

    const transactions: Transaction[] = [
      {
        id: 'tx-1',
        description: 'Energia Elétrica',
        amount: 250,
        type: 'expense',
        category: 'Moradia',
        date: todayStr,
        walletId: 'w1',
        createdAt: '2026-09-01T00:00:00.000Z',
      },
      {
        id: 'tx-2',
        description: 'Internet Fibra',
        amount: 120,
        type: 'expense',
        category: 'Serviços',
        date: inTwoDaysStr,
        walletId: 'w1',
        createdAt: '2026-09-01T00:00:00.000Z',
      },
      {
        id: 'tx-3',
        description: 'Salário Mensal',
        amount: 5000,
        type: 'income',
        category: 'Renda',
        date: todayStr, // Deve ser ignorado por ser income
        walletId: 'w1',
        createdAt: '2026-09-01T00:00:00.000Z',
      },
      {
        id: 'tx-4',
        description: 'Curso Online Futuro',
        amount: 80,
        type: 'expense',
        category: 'Educação',
        date: inTenDaysStr, // Deve ser ignorado por estar longe
        walletId: 'w1',
        createdAt: '2026-09-01T00:00:00.000Z',
      },
      {
        id: 'tx-5',
        description: 'Mercado Passado',
        amount: 300,
        type: 'expense',
        category: 'Alimentação',
        date: pastDateStr, // Deve ser ignorado por já ter passado
        walletId: 'w1',
        createdAt: '2026-09-01T00:00:00.000Z',
      },
    ];

    const pending = notificationService.findPendingExpenses(transactions);

    expect(pending.length).toBe(2);
    expect(pending[0].description).toBe('Energia Elétrica');
    expect(pending[0].daysRemaining).toBe(0);
    expect(pending[1].description).toBe('Internet Fibra');
    expect(pending[1].daysRemaining).toBe(2);
  });

  it('deve gerenciar preferências de notificação do usuário no localStorage', () => {
    expect(notificationService.isEnabled()).toBe(false);

    notificationService.setEnabledPreference(true);
    expect(notificationService.isEnabled()).toBe(true);

    notificationService.setEnabledPreference(false);
    expect(notificationService.isEnabled()).toBe(false);
  });
});
