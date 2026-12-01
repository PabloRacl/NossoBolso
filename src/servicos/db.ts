import Dexie, { type Table } from 'dexie';
import { Transaction, Category, Wallet, Goal, DebtContract, Budget, RecurringTransaction, PantryItem, VehicleRecord, Vehicle, ComponentSpec } from '../tipos';
import { logger } from '../utilidades/logger';

export class NossoBolsoDB extends Dexie {
  transactions!: Table<Transaction>;
  categories!: Table<Category>;
  wallets!: Table<Wallet>;
  goals!: Table<Goal>;
  debtContracts!: Table<DebtContract>;
  budgets!: Table<Budget>;
  recurringTransactions!: Table<RecurringTransaction>;
  pantryItems!: Table<PantryItem>;
  vehicleRecords!: Table<VehicleRecord>;
  vehicles!: Table<Vehicle>;
  componentSpecs!: Table<ComponentSpec>;

  constructor(dbName: string = 'nosso-bolso-db') {
    super(dbName);
    this.version(7).stores({
      transactions: 'id, date, type, category, walletId, isRecurring, contractId',
      categories: 'id, name, type',
      wallets: 'id, name, type',
      goals: 'id, name, deadline',
      debtContracts: 'id, title, startDate, walletId',
      budgets: 'id, category',
      recurringTransactions: 'id, category, walletId, dayOfMonth',
      pantryItems: 'id, name, category',
      vehicleRecords: 'id, vehicleName, vehicleId, type, date',
      vehicles: 'id, name, isMain',
      componentSpecs: 'id, vehicleId, category',
    });
  }
}

function getInitialDbName(): string {
  try {
    const data = typeof window !== 'undefined' ? localStorage.getItem('nossobolso_auth_user') : null;
    if (data) {
      const user = JSON.parse(data);
      if (user?.role === 'guest' || user?.id === 'usr_guest') {
        return 'nosso-bolso-guest-demo';
      }
      if (user?.id) {
        return `nosso-bolso-user_${user.id}`;
      }
    }
  } catch {
    // Fallback silencioso
  }
  return 'nosso-bolso-guest-demo';
}

let activeDb: NossoBolsoDB = new NossoBolsoDB(getInitialDbName());

// Alterna a base do usuário ativa garantindo isolamento total
export function setDatabaseUser(userId: string | null, isGuest: boolean): NossoBolsoDB {
  const targetDbName = isGuest
    ? 'nosso-bolso-guest-demo'
    : (userId ? `nosso-bolso-user_${userId}` : 'nosso-bolso-guest-demo');

  if (activeDb.name !== targetDbName) {
    try {
      activeDb.close();
    } catch (e) {
      console.warn('Erro ao fechar DB anterior:', e);
    }
    activeDb = new NossoBolsoDB(targetDbName);
  }
  return activeDb;
}

export function getActiveDb(): NossoBolsoDB {
  return activeDb;
}

// Proxy transparente para manter 100% de retrocompatibilidade com componentes e useLiveQuery
export const db: NossoBolsoDB = new Proxy({} as NossoBolsoDB, {
  get(_target, prop: string | symbol) {
    const active = activeDb as unknown as Record<string | symbol, unknown>;
    const val = active[prop];
    if (typeof val === 'function') {
      return (val as (...args: unknown[]) => unknown).bind(activeDb);
    }
    return val;
  },
});

// Fechamento automático do DB para upgrade sem conflitos entre abas
activeDb.on('versionchange', () => {
  activeDb.close();
});

// Semente de dados limpos para novos usuários reais cadastrados
export async function seedCleanUserData(database: NossoBolsoDB = activeDb) {
  // 1. Carteiras padrão com saldo R$ 0,00
  const defaultWallets: Wallet[] = [
    { id: 'w1', name: 'Conta Principal', type: 'checking', balance: 0, color: '#00FF88', icon: '🏦' },
    { id: 'w2', name: 'Cartão de Crédito', type: 'credit', balance: 0, creditLimit: 5000, color: '#EF4444', icon: '💳' },
    { id: 'w3', name: 'Reserva de Emergência', type: 'savings', balance: 0, color: '#06B6D4', icon: '🐷' },
  ];

  for (const wallet of defaultWallets) {
    const exists = await database.wallets.get(wallet.id);
    if (!exists) {
      await database.wallets.add(wallet);
    }
  }

  // 2. Categorias padrão essenciais
  const defaultCategories: Category[] = [
    { id: 'c1', name: 'Salário', emoji: '💼', type: 'income' },
    { id: 'c2', name: 'Freelance', emoji: '💻', type: 'income' },
    { id: 'c3', name: 'Investimentos', emoji: '📊', type: 'income' },
    { id: 'c4', name: 'Vendas', emoji: '🛒', type: 'income' },
    { id: 'c5', name: 'Outros (Receita)', emoji: '💡', type: 'income' },
    { id: 'c6', name: 'Alimentação', emoji: '🍔', type: 'expense' },
    { id: 'c7', name: 'Moradia', emoji: '🏠', type: 'expense' },
    { id: 'c8', name: 'Transporte', emoji: '🚗', type: 'expense' },
    { id: 'c9', name: 'Saúde', emoji: '🏥', type: 'expense' },
    { id: 'c10', name: 'Educação', emoji: '📚', type: 'expense' },
    { id: 'c11', name: 'Lazer', emoji: '🎮', type: 'expense' },
    { id: 'c12', name: 'Contas & Assinaturas', emoji: '📄', type: 'expense' },
    { id: 'c13', name: 'Dívidas & Empréstimos', emoji: '💳', type: 'expense' },
    { id: 'c14', name: 'Financiamentos & Veículos', emoji: '🚗', type: 'expense' },
    { id: 'c15', name: 'Fatura de Cartão', emoji: '📉', type: 'expense' },
    { id: 'c16', name: 'Outros (Despesa)', emoji: '📦', type: 'expense' },
  ];

  for (const cat of defaultCategories) {
    const exists = await database.categories.get(cat.id);
    if (!exists) {
      await database.categories.add(cat);
    }
  }
}

// Semente de dados de demonstração para modo Convidado
export async function seedGuestDemoData(database: NossoBolsoDB = activeDb) {
  const existingWallets = await database.wallets.count();
  if (existingWallets === 0) {
    await generateFullTestDataset();
  }
}

export async function seedInitialData(currentUser?: { id: string; role?: string } | null) {
  if (!currentUser || currentUser.role === 'guest' || currentUser.id === 'usr_guest') {
    setDatabaseUser('usr_guest', true);
    await seedGuestDemoData(activeDb);
  } else {
    setDatabaseUser(currentUser.id, false);
    await seedCleanUserData(activeDb);
  }
}

export async function performSeeding(database: NossoBolsoDB = activeDb) {
  await seedCleanUserData(database);
}

export async function processRecurringTransactions() {
  if (typeof window === 'undefined') return;
  const now = new Date();
  const currentMonthKey = now.toISOString().substring(0, 7);
  const currentDay = now.getDate();

  try {
    const recurrings = await db.recurringTransactions.toArray();

    for (const item of recurrings) {
      if (item.lastGeneratedMonth !== currentMonthKey && currentDay >= item.dayOfMonth) {
        const monthStr = String(now.getMonth() + 1).padStart(2, '0');
        const dayStr = String(item.dayOfMonth).padStart(2, '0');
        const txDate = `${now.getFullYear()}-${monthStr}-${dayStr}`;

        const newTx: Transaction = {
          id: `tx_rec_${item.id}_${currentMonthKey}`,
          description: `${item.description} (Recorrente)`,
          amount: item.amount,
          date: txDate,
          type: item.type,
          category: item.category,
          walletId: item.walletId,
          isRecurring: true,
          createdAt: new Date().toISOString(),
        };

        try {
          await db.transactions.add(newTx);

          const wallet = await db.wallets.get(item.walletId);
          if (wallet) {
            const delta = item.type === 'income' ? item.amount : -item.amount;
            await db.wallets.update(item.walletId, { balance: wallet.balance + delta });
          }

          await db.recurringTransactions.update(item.id, { lastGeneratedMonth: currentMonthKey });
        } catch {
          // Transação já gerada para este mês (evita duplicatas em ambiente concorrente)
        }
      }
    }
  } catch (err) {
    console.error('Erro ao processar transações recorrentes:', err);
  }
}

export async function generateFullTestDataset() {
  // Limpar dados anteriores para simular um ambiente de testes completo
  await db.transactions.clear();
  await db.wallets.clear();
  await db.categories.clear();
  await db.goals.clear();
  await db.debtContracts.clear();
  await db.budgets.clear();
  await db.pantryItems.clear();
  await db.vehicleRecords.clear();
  await db.vehicles.clear();

  // 1. Wallets
  const testWallets: Wallet[] = [
    { id: 'w1', name: 'Conta Corrente Itaú', type: 'checking', balance: 8650.00, color: '#EC7000', icon: '🟠', bankName: 'Itaú', lastDigits: '4829' },
    { id: 'w2', name: 'Nubank Cartão de Crédito', type: 'credit', balance: -1150.00, creditLimit: 8000, color: '#8A05BE', icon: '🟣', bankName: 'Nubank', lastDigits: '9102', closingDay: 20, dueDay: 27 },
    { id: 'w3', name: 'Reserva BTG Pactual', type: 'savings', balance: 25000.00, yieldRateCdi: 100, color: '#0F223D', icon: '🌌', bankName: 'BTG Pactual' },
    { id: 'w4', name: 'Banco Inter', type: 'checking', balance: 3420.00, color: '#FF7A00', icon: '🍊', bankName: 'Inter', lastDigits: '1540' },
    { id: 'w5', name: 'Dinheiro Vivo', type: 'checking', balance: 350.00, color: '#00FF88', icon: '💵', bankName: 'Dinheiro' },
  ];
  await db.wallets.bulkAdd(testWallets);

  // 2. Categories
  const testCategories: Category[] = [
    { id: 'c1', name: 'Salário', emoji: '💼', type: 'income' },
    { id: 'c2', name: 'Freelance', emoji: '💻', type: 'income' },
    { id: 'c3', name: 'Investimentos', emoji: '📊', type: 'income' },
    { id: 'c4', name: 'Vendas', emoji: '🛒', type: 'income' },
    { id: 'c5', name: 'Outros (Receita)', emoji: '💡', type: 'income' },
    { id: 'c6', name: 'Alimentação & Mercado', emoji: '🍔', type: 'expense' },
    { id: 'c7', name: 'Moradia & Contas', emoji: '🏠', type: 'expense' },
    { id: 'c8', name: 'Transporte & Combustível', emoji: '🚗', type: 'expense' },
    { id: 'c9', name: 'Saúde & Farmácia', emoji: '🏥', type: 'expense' },
    { id: 'c10', name: 'Educação', emoji: '📚', type: 'expense' },
    { id: 'c11', name: 'Lazer & Restaurantes', emoji: '🎮', type: 'expense' },
    { id: 'c12', name: 'Impostos & Taxas', emoji: '📄', type: 'expense' },
    { id: 'c13', name: 'Financiamentos & Dívidas', emoji: '💳', type: 'expense' },
  ];
  await db.categories.bulkAdd(testCategories);

  // 3. Transactions para Mês Atual (2026-08), Mês Anterior (2026-07) e (2026-06)
  const testTransactions: Transaction[] = [
    // 2026-08 (Mês Atual)
    { id: `t_rec_1`, description: 'Salário Bruto - Polícia Militar PMPE', amount: 8659.00, date: '2026-08-31', type: 'income', category: 'Salário', walletId: 'w1', createdAt: new Date().toISOString() },
    { id: `t_desc_1`, description: 'Desconto Folha: Fund. Proteção Social (10.5%)', amount: 650.30, date: '2026-08-31', type: 'expense', category: 'Impostos & Taxas', walletId: 'w1', createdAt: new Date().toISOString() },
    { id: `t_desc_2`, description: 'Desconto Folha: IRRF Imposto de Renda', amount: 461.59, date: '2026-08-31', type: 'expense', category: 'Impostos & Taxas', walletId: 'w1', createdAt: new Date().toISOString() },
    { id: `t_desc_3`, description: 'Desconto Folha: Consignado Bradesco 01', amount: 1176.10, date: '2026-08-31', type: 'expense', category: 'Financiamentos & Dívidas', walletId: 'w1', createdAt: new Date().toISOString() },
    { id: `t_desc_4`, description: 'Desconto Folha: SISMEPE Plano Saúde', amount: 61.93, date: '2026-08-31', type: 'expense', category: 'Saúde & Farmácia', walletId: 'w1', createdAt: new Date().toISOString() },
    
    { id: `t_exp_1`, description: 'Supermercado Carrefour Semana 3', amount: 780.50, date: '2026-08-22', type: 'expense', category: 'Alimentação & Mercado', walletId: 'w2', createdAt: new Date().toISOString() },
    { id: `t_exp_2`, description: 'Abastecimento Posto Shell (42L Gasolina)', amount: 231.00, date: '2026-08-20', type: 'expense', category: 'Transporte & Combustível', walletId: 'w1', createdAt: new Date().toISOString() },
    { id: `t_exp_3`, description: 'Troca de Óleo 5w30 + Filtros (Civic)', amount: 350.00, date: '2026-08-15', type: 'expense', category: 'Transporte & Combustível', walletId: 'w1', createdAt: new Date().toISOString() },
    { id: `t_exp_4`, description: 'Plano Internet Fibra 500 Mega', amount: 120.00, date: '2026-08-10', type: 'expense', category: 'Moradia & Contas', walletId: 'w1', createdAt: new Date().toISOString() },
    { id: `t_exp_5`, description: 'Jantar Restaurante Outback', amount: 145.00, date: '2026-08-08', type: 'expense', category: 'Lazer & Restaurantes', walletId: 'w2', createdAt: new Date().toISOString() },
    { id: `t_rec_2`, description: 'Rendimento CDB 100% CDI Reserva', amount: 265.00, date: '2026-08-05', type: 'income', category: 'Investimentos', walletId: 'w3', createdAt: new Date().toISOString() },
    { id: `t_rec_3`, description: 'Venda OLX Monitor Gamer Usado', amount: 450.00, date: '2026-08-02', type: 'income', category: 'Vendas', walletId: 'w4', createdAt: new Date().toISOString() },

    // 2026-07 (Mês Anterior)
    { id: `t_rec_07_1`, description: 'Salário Bruto - Polícia Militar PMPE', amount: 8659.00, date: '2026-07-31', type: 'income', category: 'Salário', walletId: 'w1', createdAt: new Date().toISOString() },
    { id: `t_exp_07_1`, description: 'Compras Mês Atacadão', amount: 890.00, date: '2026-07-25', type: 'expense', category: 'Alimentação & Mercado', walletId: 'w1', createdAt: new Date().toISOString() },
    { id: `t_exp_07_2`, description: 'Abastecimento Posto BR', amount: 215.00, date: '2026-07-18', type: 'expense', category: 'Transporte & Combustível', walletId: 'w1', createdAt: new Date().toISOString() },
    { id: `t_exp_07_3`, description: 'Farmácia Drogasil Medicamentos', amount: 110.00, date: '2026-07-10', type: 'expense', category: 'Saúde & Farmácia', walletId: 'w2', createdAt: new Date().toISOString() },

    // 2026-06
    { id: `t_rec_06_1`, description: 'Salário Bruto - Polícia Militar PMPE', amount: 8659.00, date: '2026-06-30', type: 'income', category: 'Salário', walletId: 'w1', createdAt: new Date().toISOString() },
    { id: `t_exp_06_1`, description: 'Pousada Viagem Fim de Semana', amount: 650.00, date: '2026-06-20', type: 'expense', category: 'Lazer & Restaurantes', walletId: 'w2', createdAt: new Date().toISOString() },
    { id: `t_exp_06_2`, description: 'Feira & Mercado Semanal', amount: 720.00, date: '2026-06-15', type: 'expense', category: 'Alimentação & Mercado', walletId: 'w1', createdAt: new Date().toISOString() },
  ];
  await db.transactions.bulkAdd(testTransactions);

  // 4. Budgets (Tetos)
  const testBudgets: Budget[] = [
    { id: 'b1', category: 'Alimentação & Mercado', monthlyLimit: 1200 },
    { id: 'b2', category: 'Transporte & Combustível', monthlyLimit: 600 },
    { id: 'b3', category: 'Moradia & Contas', monthlyLimit: 1500 },
    { id: 'b4', category: 'Lazer & Restaurantes', monthlyLimit: 400 },
    { id: 'b5', category: 'Saúde & Farmácia', monthlyLimit: 300 },
  ];
  await db.budgets.bulkAdd(testBudgets);

  // 5. Metas (Goals)
  const testGoals: Goal[] = [
    { id: 'g1', name: 'Reserva de Emergência (6 Meses)', targetAmount: 30000, currentAmount: 25000, deadline: '2026-12-31', color: '#00FF88', createdAt: new Date().toISOString() },
    { id: 'g2', name: 'Troca de Veículo SUV', targetAmount: 50000, currentAmount: 12000, deadline: '2027-06-30', color: '#38BDF8', createdAt: new Date().toISOString() },
    { id: 'g3', name: 'Viagem de Férias Família', targetAmount: 6000, currentAmount: 4500, deadline: '2026-11-15', color: '#F59E0B', createdAt: new Date().toISOString() },
  ];
  await db.goals.bulkAdd(testGoals);

  // 6. Veículos & Manutenções
  const testVehicles: Vehicle[] = [
    {
      id: 'veh_civic',
      name: 'Honda Civic 2.0 EXL (2020)',
      plate: 'CVK-2020',
      yearModel: '2020/2020',
      odometerKm: 45720,
      engineSpecs: '2.0 i-VTEC Flex (155 cv) • Câmbio CVT 7S',
      recommendedOil: '0W20 Sintético API SN (3.7L)',
      tireSpecs: '215/50 R17 (32 PSI)',
      fuelType: 'flex',
      color: 'Cinza Barium',
      isMain: true,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'veh_onix',
      name: 'Chevrolet Onix 1.0 LT (2018)',
      plate: 'ONX-2018',
      yearModel: '2017/2018',
      odometerKm: 62400,
      engineSpecs: '1.0 SPE/4 Eco (80 cv) • Câmbio 6M',
      recommendedOil: '5W30 Dexos1 Gen2 (3.5L)',
      tireSpecs: '185/65 R15 (35 PSI)',
      fuelType: 'flex',
      color: 'Preto Ouro Negro',
      isMain: false,
      createdAt: new Date().toISOString(),
    },
  ];
  await db.vehicles.bulkAdd(testVehicles);

  const testVehicleRecords: VehicleRecord[] = [
    { id: 'vr_1', vehicleName: 'Honda Civic 2.0 EXL (2020)', vehicleId: 'veh_civic', type: 'refuel', date: '2026-08-20', odometerKm: 45720, totalCost: 231.00, liters: 42.0, pricePerLiter: 5.50, fuelType: 'gasoline', description: 'Abastecimento Posto Shell (V-Power)', walletId: 'w1', createdAt: new Date().toISOString() },
    { id: 'vr_2', vehicleName: 'Honda Civic 2.0 EXL (2020)', vehicleId: 'veh_civic', type: 'maintenance', date: '2026-08-15', odometerKm: 45400, totalCost: 350.00, description: 'Troca de Óleo 0w20 Sintético + Filtro de Ar e Óleo', walletId: 'w1', createdAt: new Date().toISOString() },
    { id: 'vr_3', vehicleName: 'Chevrolet Onix 1.0 LT (2018)', vehicleId: 'veh_onix', type: 'refuel', date: '2026-08-12', odometerKm: 62400, totalCost: 180.00, liters: 36.0, pricePerLiter: 5.00, fuelType: 'ethanol', description: 'Abastecimento Etanol Posto BR', walletId: 'w1', createdAt: new Date().toISOString() },
  ];
  await db.vehicleRecords.bulkAdd(testVehicleRecords);

  // 7. Estoque Doméstico (Pantry)
  const testPantryItems: PantryItem[] = [
    { id: 'pi_1', name: 'Leite Integral 1L', category: 'Laticínios', unit: 'L', idealQuantity: 12, currentQuantity: 3, lastPrice: 5.50, createdAt: new Date().toISOString() },
    { id: 'pi_2', name: 'Arroz Tipo 1 (5kg)', category: 'Alimentos', unit: 'pct', idealQuantity: 2, currentQuantity: 1, lastPrice: 28.90, createdAt: new Date().toISOString() },
    { id: 'pi_3', name: 'Feijão Carioca 1kg', category: 'Alimentos', unit: 'pct', idealQuantity: 4, currentQuantity: 2, lastPrice: 8.20, createdAt: new Date().toISOString() },
    { id: 'pi_4', name: 'Café Tradicional 500g', category: 'Alimentos', unit: 'pct', idealQuantity: 3, currentQuantity: 1, lastPrice: 16.50, createdAt: new Date().toISOString() },
    { id: 'pi_5', name: 'Sabão em Pó Omo 1kg', category: 'Limpeza', unit: 'cx', idealQuantity: 3, currentQuantity: 0, lastPrice: 14.90, createdAt: new Date().toISOString() },
  ];
  await db.pantryItems.bulkAdd(testPantryItems);

  logger.info('DB', 'Banco de Dados de demonstração gerado com sucesso.');
}

