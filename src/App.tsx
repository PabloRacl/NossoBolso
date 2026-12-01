import React, { useEffect, Suspense } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, seedInitialData, processRecurringTransactions } from './servicos/db';
import { useAppStore } from './estado/useAppStore';
import { AppLayout } from './components/estrutura/AppLayout';
import { BioCyberLogo } from './components/estrutura/BioCyberLogo';
import { StatCards } from './components/painel/StatCards';
import { IncomeVsExpenseChart } from './components/painel/IncomeVsExpenseChart';
import { ExpensePieChart } from './components/painel/ExpensePieChart';
import { RecentTransactions } from './components/painel/RecentTransactions';
import { BudgetProgressWidget } from './components/painel/BudgetProgressWidget';
import { AiInsightsWidget } from './components/painel/AiInsightsWidget';
import { FinancialBadgesWidget } from './components/painel/FinancialBadgesWidget';
import { TransactionTable } from './components/transacoes/TransactionTable';
import { WalletCards } from './components/carteiras/WalletCards';
import { GoalCards } from './components/metas/GoalCards';
import { TransactionModal } from './components/transacoes/TransactionModal';
import { WalletModal } from './components/carteiras/WalletModal';
import { GoalModal } from './components/metas/GoalModal';
import { OfxImportModal } from './components/transacoes/OfxImportModal';
import { CategoryModal } from './components/categorias/CategoryModal';
import { DebtContractModal } from './components/dividas/DebtContractModal';
import { AmortizacaoModal } from './components/dividas/AmortizacaoModal';
import { AlertsModal } from './components/alertas/AlertsModal';
import { BudgetModal } from './components/orcamentos/BudgetModal';
import { TransactionParticleAnimation } from './components/estrutura/TransactionParticleAnimation';
import { HistoryDrawer } from './components/estrutura/HistoryDrawer';
import { CurrencyMarketWidget } from './components/modulos/CurrencyMarketWidget';
import { UserProfileModal } from './components/autenticacao/UserProfileModal';
import { AuthScreen } from './components/autenticacao/AuthScreen';
import { LockScreen } from './components/autenticacao/LockScreen';
import { useAutoLock } from './estado/useAutoLock';
import { authService } from './servicos/authService';
import { getSupabaseClient, isSupabaseConfigured } from './servicos/supabase';
import { notificationService } from './servicos/notificationService';
import { logger } from './utilidades/logger';
import { ConfirmModal } from './components/ui/ConfirmModal';
import { motion, AnimatePresence } from 'framer-motion';

// Code-Splitting: Views Pesadas e Módulos Secundários carregados sob demanda via React.lazy
const ReportsView = React.lazy(() =>
  import('./components/relatorios/ReportsView').then((m) => ({ default: m.ReportsView }))
);
const CalculatorView = React.lazy(() =>
  import('./components/calculadora/CalculatorView').then((m) => ({ default: m.CalculatorView }))
);
const DebtsView = React.lazy(() =>
  import('./components/dividas/DebtsView').then((m) => ({ default: m.DebtsView }))
);
const PantryView = React.lazy(() =>
  import('./components/despensa/PantryView').then((m) => ({ default: m.PantryView }))
);
const AutomotiveView = React.lazy(() =>
  import('./components/veiculos/AutomotiveView').then((m) => ({ default: m.AutomotiveView }))
);
const CashFlowCalendarView = React.lazy(() =>
  import('./components/calendario/CashFlowCalendarView').then((m) => ({ default: m.CashFlowCalendarView }))
);
const SettingsView = React.lazy(() =>
  import('./components/configuracoes/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const CommandPalette = React.lazy(() =>
  import('./components/estrutura/CommandPalette').then((m) => ({ default: m.CommandPalette }))
);

// Modais Secundários Lazy-loaded
const BackupModal = React.lazy(() =>
  import('./components/configuracoes/BackupModal').then((m) => ({ default: m.BackupModal }))
);
const ShortcutsModal = React.lazy(() =>
  import('./components/estrutura/ShortcutsModal').then((m) => ({ default: m.ShortcutsModal }))
);
const ThemeSelectorModal = React.lazy(() =>
  import('./components/tema/ThemeSelectorModal').then((m) => ({ default: m.ThemeSelectorModal }))
);
const ReceiptGeneratorModal = React.lazy(() =>
  import('./components/comprovantes/ReceiptGeneratorModal').then((m) => ({ default: m.ReceiptGeneratorModal }))
);
const VoiceCommandModal = React.lazy(() =>
  import('./components/voz/VoiceCommandModal').then((m) => ({ default: m.VoiceCommandModal }))
);
const QrCodeScannerModal = React.lazy(() =>
  import('./components/comprovantes/QrCodeScannerModal').then((m) => ({ default: m.QrCodeScannerModal }))
);
const WhatIfSimulatorModal = React.lazy(() =>
  import('./components/simulador/WhatIfSimulatorModal').then((m) => ({ default: m.WhatIfSimulatorModal }))
);
const IndependenceSimulatorModal = React.lazy(() =>
  import('./components/calculadora/IndependenceSimulatorModal').then((m) => ({ default: m.IndependenceSimulatorModal }))
);
const PmpeConsignadoSimulatorModal = React.lazy(() =>
  import('./components/calculadora/PmpeConsignadoSimulatorModal').then((m) => ({ default: m.PmpeConsignadoSimulatorModal }))
);
const InstallPwaModal = React.lazy(() =>
  import('./components/configuracoes/InstallPwaModal').then((m) => ({ default: m.InstallPwaModal }))
);
const ScoreModal = React.lazy(() =>
  import('./components/pontuacao/ScoreModal').then((m) => ({ default: m.ScoreModal }))
);
const DdcImportModal = React.lazy(() =>
  import('./components/dividas/DdcImportModal').then((m) => ({ default: m.DdcImportModal }))
);
const ContrachequeModal = React.lazy(() =>
  import('./components/transacoes/ContrachequeModal').then((m) => ({ default: m.ContrachequeModal }))
);

const ViewLoadingFallback = () => (
  <div className="w-full min-h-[350px] flex flex-col items-center justify-center p-8 rounded-2xl bg-[#0B0F19]/40 border border-[#1E293B]/40 animate-pulse">
    <div className="w-8 h-8 border-2 border-[#00FF88] border-t-transparent rounded-full animate-spin mb-3" />
    <span className="text-xs font-mono text-[#94A3B8]">Carregando módulo financeiro...</span>
  </div>
);

const pageTransitionVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.05
    }
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.15 }
  }
};

export const App: React.FC = () => {
  const {
    user,
    isCheckingAuth,
    setIsCheckingAuth,
    activePage,
    selectedMonth,
    setSelectedMonth,
    isCommandPaletteOpen,
    setCommandPaletteOpen,
    isVoiceModalOpen,
    setVoiceModalOpen,
    isQrCodeModalOpen,
    setQrCodeModalOpen,
    isWhatIfModalOpen,
    setWhatIfModalOpen,
    isFireModalOpen,
    setFireModalOpen,
    isThemeModalOpen,
    setThemeModalOpen,
    isReceiptModalOpen,
    setReceiptModalOpen,
    isShortcutsModalOpen,
    setShortcutsModalOpen,
    isPmpeConsignadoModalOpen,
    setPmpeConsignadoModalOpen,
    isPwaModalOpen,
    setPwaModalOpen,
    isScoreModalOpen,
    setScoreModalOpen,
    isDdcModalOpen,
    isContrachequeModalOpen,
  } = useAppStore();

  const { isLocked, unlock } = useAutoLock();

  // Prefetch ocioso de módulos pesados para navegação fluida
  useEffect(() => {
    const prefetchTimer = setTimeout(() => {
      import('./components/relatorios/ReportsView');
      import('./components/calculadora/CalculatorView');
      import('./components/dividas/DebtsView');
    }, 2500);

    return () => clearTimeout(prefetchTimer);
  }, []);

  // Sincronizar sessão OAuth do Supabase sem flicker inicial nem race condition
  useEffect(() => {
    let isMounted = true;
    let unsubscribeSupabase: (() => void) | undefined;

    // 1. Verifica se o provedor OAuth (ex: Google) retornou algum erro na URL
    const oauthCallbackError = authService.extractOAuthCallbackError();
    if (oauthCallbackError) {
      useAppStore.getState().setOauthError(oauthCallbackError);
    }

    if (!isSupabaseConfigured) {
      setIsCheckingAuth(false);
      return;
    }

    const initSupabaseAuth = async () => {
      try {
        const client = await getSupabaseClient();
        if (!client || !isMounted) {
          return;
        }

        // Registra listener usando diretamente session.user (sem chamar getSession() dentro do callback)
        const {
          data: { subscription },
        } = client.auth.onAuthStateChange((event, session) => {
          if (!isMounted) return;

          logger.debug('OAuth', `Evento de autenticação Supabase: ${event}`);

          if (session?.user) {
            const suUser = authService.syncSupabaseUser(session.user);
            const store = useAppStore.getState();
            store.setOauthError(null);
            store.setUser(suUser);
            authService.cleanOAuthCallbackUrl();
            setIsCheckingAuth(false);
          } else if (event === 'SIGNED_OUT') {
            const currentUser = useAppStore.getState().user;
            if (currentUser && currentUser.provider !== 'credentials' && currentUser.role !== 'guest') {
              useAppStore.getState().setUser(null);
            }
          }
        });

        unsubscribeSupabase = () => subscription.unsubscribe();

        // Sincroniza a sessão atual (suporta retorno Implicit #access_token e PKCE ?code= com erro visível)
        const { user: suUser, error: syncError } = await authService.syncSupabaseSessionWithDiagnostics();
        if (suUser && isMounted) {
          const store = useAppStore.getState();
          store.setOauthError(null);
          store.setUser(suUser);
        } else if (syncError && isMounted) {
          useAppStore.getState().setOauthError(syncError);
        }
      } catch (err: unknown) {
        logger.error('OAuth', 'Erro ao verificar sessão Supabase.', err);
      } finally {
        if (isMounted) {
          setIsCheckingAuth(false);
        }
      }
    };

    void initSupabaseAuth();

    return () => {
      isMounted = false;
      if (unsubscribeSupabase) {
        unsubscribeSupabase();
      }
    };
  }, [setIsCheckingAuth]);

  // Seeding e sincronização de saldos baseado no usuário ativo
  useEffect(() => {
    if (isCheckingAuth || !user) return;

    seedInitialData(user).then(async () => {
      processRecurringTransactions();

      // Regra Oficial NossoBolso: Folha do contracheque entra sempre no mês à frente (Setembro/2026)
      const contrachequeAugustTxs = await db.transactions
        .filter((t) => (t.description.includes('Contracheque') || t.description.includes('Desconto Folha') || t.description.includes('Salário Bruto') || t.description.includes('Salário Líquido')) && t.date.startsWith('2026-08'))
        .toArray();
      for (const tx of contrachequeAugustTxs) {
        await db.transactions.update(tx.id, {
          date: tx.date.replace('2026-08-31', '2026-09-01').replace('2026-08', '2026-09'),
        });
      }

      // Assegurar que a prestação da Caixa referente a Setembro/2026 (Parcela 68 - R$ 344,53) conste nas transações
      try {
        const caixaContract = await db.debtContracts
          .filter((c) => c.title.toLowerCase().includes('caixa') || c.id.includes('844440603285') || c.category === 'Moradia')
          .first();

        if (caixaContract) {
          const septCaixaTx = await db.transactions
            .filter((t) => (t.contractId === caixaContract.id || t.description.toLowerCase().includes('habitacional')) && t.date.startsWith('2026-09'))
            .first();

          if (!septCaixaTx) {
            await db.transactions.put({
              id: `tx_${caixaContract.id}_68`,
              description: `Caixa Econômica Federal - Financiamento Habitacional (Imóvel) (68/360)`,
              amount: 344.53,
              date: '2026-09-01',
              type: 'expense',
              category: 'Moradia',
              walletId: caixaContract.walletId || 'w1',
              contractId: caixaContract.id,
              installments: {
                current: 68,
                total: 360,
              },
              createdAt: new Date().toISOString(),
            });
          }
        }
      } catch (e) {
        console.error('Erro ao verificar parcela de Setembro da Caixa:', e);
      }

      // Sincronizar o saldo da carteira principal com as transações reais acumuladas (simétrico até a data presente)
      const allWallets = await db.wallets.toArray();
      const allTxs = await db.transactions.toArray();
      if (allWallets.length > 0 && allTxs.length > 0) {
        const w1 = allWallets.find((w) => w.id === 'w1') || allWallets[0];
        const now = new Date();
        const calcIncome = allTxs
          .filter((t) => t.type === 'income' && (t.walletId === w1.id || !t.walletId) && new Date(t.date) <= now)
          .reduce((acc, t) => acc + t.amount, 0);
        const calcExpense = allTxs
          .filter((t) => t.type === 'expense' && (t.walletId === w1.id || !t.walletId) && new Date(t.date) <= now)
          .reduce((acc, t) => acc + t.amount, 0);
        const realCalcBalance = calcIncome - calcExpense;
        if (Math.abs(w1.balance - realCalcBalance) > 0.01) {
          await db.wallets.update(w1.id, { balance: realCalcBalance });
        }
      }

      // Verificação em background de alertas de vencimento e manutenção veicular
      if (user && notificationService.isEnabled()) {
        const checkNotifications = async () => {
          try {
            notificationService.notifyUpcomingExpenses(allTxs);
            const vehicles = await db.vehicles.toArray();
            const records = await db.vehicleRecords.toArray();
            notificationService.notifyVehicleMaintenance(vehicles, records);
          } catch (err) {
            console.warn('[Notificações] Falha ao verificar alertas locais:', err);
          }
        };

        if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
          window.requestIdleCallback(() => {
            void checkNotifications();
          });
        } else {
          setTimeout(() => {
            void checkNotifications();
          }, 1500);
        }
      }
    });
  }, [isCheckingAuth, user?.id, user?.role]);

  // Ouvinte global de teclas de atalho inteligentes
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignorar se estiver digitando em um input ou textarea
      const targetTag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      const isInput = targetTag === 'input' || targetTag === 'textarea' || targetTag === 'select';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!useAppStore.getState().isCommandPaletteOpen);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        e.preventDefault();
        setShortcutsModalOpen(!useAppStore.getState().isShortcutsModalOpen);
        return;
      }

      if (!isInput && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const k = e.key.toLowerCase();
        const store = useAppStore.getState();

        if (k === 'm') {
          e.preventDefault();
          store.setVoiceModalOpen(!store.isVoiceModalOpen);
        } else if (k === 'q') {
          e.preventDefault();
          store.setQrCodeModalOpen(!store.isQrCodeModalOpen);
        } else if (k === 'e') {
          e.preventDefault();
          store.setWhatIfModalOpen(!store.isWhatIfModalOpen);
        } else if (k === 'h') {
          e.preventDefault();
          store.toggleHistoryDrawer();
        } else if (k === 'b') {
          e.preventDefault();
          store.setBackupModalOpen(!store.isBackupModalOpen);
        } else if (k === 't') {
          e.preventDefault();
          store.setThemeModalOpen(!store.isThemeModalOpen);
        } else if (k === 'r') {
          e.preventDefault();
          store.setReceiptModalOpen(!store.isReceiptModalOpen);
        } else if (k === 'p') {
          e.preventDefault();
          store.togglePrivacyMode();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setCommandPaletteOpen, setShortcutsModalOpen]);

  const transactions = useLiveQuery(() => db.transactions.toArray(), [user?.id]) || [];
  const wallets = useLiveQuery(() => db.wallets.toArray(), [user?.id]) || [];
  const goals = useLiveQuery(() => db.goals.toArray(), [user?.id]) || [];
  const debtContracts = useLiveQuery(() => db.debtContracts.toArray(), [user?.id]) || [];

  // Total Balances & Debt Calculations (Passivos Imediatos: Cartões + Parcela do Mês)
  const totalBalance = wallets.reduce((acc, w) => acc + (w.balance > 0 ? w.balance : 0), 0);
  
  const walletDebts = wallets.reduce((acc, w) => acc + (w.balance < 0 ? Math.abs(w.balance) : 0), 0);
  const todayStr = new Date().toISOString().substring(0, 10);
  const currentMonthStr = todayStr.substring(0, 7);
  
  const currentMonthContractDebt = transactions
    .filter((t) => t.contractId && t.type === 'expense' && t.date.startsWith(currentMonthStr))
    .reduce((sum, t) => sum + t.amount, 0);

  const totalDebt = walletDebts + currentMonthContractDebt;

  // Historic Totals (All Time)
  const totalIncome = transactions.filter((t) => t.type === 'income').reduce((acc, t) => acc + t.amount, 0);
  const totalExpense = transactions.filter((t) => t.type === 'expense').reduce((acc, t) => acc + t.amount, 0);

  // Period Calculations (based on selectedMonth)
  const periodTxs = selectedMonth === 'all'
    ? transactions
    : transactions.filter((t) => t.date.startsWith(selectedMonth));

  const periodIncome = periodTxs
    .filter((t) => t.type === 'income')
    .reduce((acc, t) => acc + t.amount, 0);

  const periodExpense = periodTxs
    .filter((t) => t.type === 'expense')
    .reduce((acc, t) => acc + t.amount, 0);

  const incomeCount = periodTxs.filter((t) => t.type === 'income').length;
  const expenseCount = periodTxs.filter((t) => t.type === 'expense').length;

  // Period Label Formatting
  const getPeriodLabel = () => {
    if (selectedMonth === 'all') return 'Acumulado Geral (Todos os Períodos)';
    const [y, m] = selectedMonth.split('-');
    if (!y || !m) return selectedMonth;
    const date = new Date(parseInt(y), parseInt(m) - 1, 1);
    const monthName = date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    return monthName.charAt(0).toUpperCase() + monthName.slice(1);
  };

  const periodLabel = getPeriodLabel();

  // Category Breakdown for Pie Chart
  const categoryTotals: Record<string, number> = {};
  periodTxs
    .filter((t) => t.type === 'expense')
    .forEach((t) => {
      categoryTotals[t.category] = (categoryTotals[t.category] || 0) + t.amount;
    });

  const pieChartData = Object.entries(categoryTotals).map(([name, value]) => ({
    name,
    value,
  }));

  // Historical Data for Bar Chart (Dynamic last 6 months or transaction months)
  const availableMonthKeys = Array.from(new Set(transactions.map((t) => t.date.substring(0, 7)))).sort();
  const last6Months = availableMonthKeys.length > 0 
    ? availableMonthKeys.slice(-6)
    : Array.from({ length: 6 }).map((_, i) => {
        const d = new Date();
        d.setMonth(d.getMonth() - (5 - i));
        return d.toISOString().substring(0, 7);
      });

  const sixMonthsData = last6Months.map((mKey) => {
    const [y, m] = mKey.split('-');
    const dateObj = new Date(parseInt(y), parseInt(m) - 1, 1);
    const monthName = dateObj.toLocaleDateString('pt-BR', { month: 'short' });

    const monthTxs = transactions.filter((t) => t.date.startsWith(mKey));
    const inc = monthTxs.filter((t) => t.type === 'income').reduce((acc, t) => acc + t.amount, 0);
    const exp = monthTxs.filter((t) => t.type === 'expense').reduce((acc, t) => acc + t.amount, 0);

    return {
      month: monthName,
      income: inc,
      expense: exp,
    };
  });

  const handleDeleteTransaction = async (id: string) => {
    const tx = await db.transactions.get(id);
    const hoje = new Date().toISOString().substring(0, 10);
    if (tx && tx.walletId && tx.date <= hoje) {
      const wallet = await db.wallets.get(tx.walletId);
      if (wallet) {
        const revertDelta = tx.type === 'income' ? -tx.amount : tx.amount;
        await db.wallets.update(tx.walletId, { balance: wallet.balance + revertDelta });
      }
    }
    await db.transactions.delete(id);
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen w-full bg-[#05070E] flex flex-col items-center justify-center p-6 select-none relative overflow-hidden">
        <div className="absolute inset-0 bg-radial-gradient pointer-events-none opacity-40" />
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="flex flex-col items-center gap-4 z-10"
        >
          <BioCyberLogo size="lg" />
          <div className="flex items-center gap-3 px-4 py-2 rounded-full bg-slate-900/80 border border-slate-800 backdrop-blur-md shadow-xl mt-2">
            <div className="w-3.5 h-3.5 border-2 border-[#00FF88] border-t-transparent rounded-full animate-spin" />
            <span className="text-[11px] font-mono tracking-widest text-slate-300 uppercase">
              Verificando Sessão Segura...
            </span>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <AnimatePresence mode="wait">
      {!user ? (
        <motion.div
          key="auth-screen-root"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{
            opacity: 0,
            scale: 0.98,
            filter: 'blur(10px)',
            transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] },
          }}
          className="w-full min-h-screen"
        >
          <AuthScreen />
        </motion.div>
      ) : (
        <motion.div
          key={`app-layout-${user.id || 'guest'}`}
          initial={{ opacity: 0 }}
          animate={{
            opacity: 1,
            transition: { duration: 0.4, ease: 'easeOut' },
          }}
          className="w-full min-h-screen"
        >
          <AppLayout>
            {user.role === 'guest' && (
              <div className="w-full bg-gradient-to-r from-amber-500/15 via-amber-600/10 to-slate-900/40 border border-amber-500/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs mb-5 rounded-2xl shadow-lg backdrop-blur-sm">
                <div className="flex items-center gap-2.5 text-amber-300 font-medium">
                  <span className="flex h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
                  <span>
                    <strong>Modo Convidado (Demonstração):</strong> Você está explorando dados fictícios em ambiente de teste isolado. Recursos em nuvem e backups são restritos.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    useAppStore.getState().setUser(null);
                    useAppStore.getState().setAuthMode('register');
                  }}
                  className="px-3.5 py-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold rounded-xl text-xs shadow-lg shadow-emerald-500/25 transition-all cursor-pointer"
                >
                  Criar Conta Gratuita
                </button>
              </div>
            )}
            <AnimatePresence mode="wait">
        <motion.div
          key={activePage}
          initial="hidden"
          animate="visible"
          exit="exit"
          variants={pageTransitionVariants}
          className="w-full flex flex-col gap-6"
        >
          {activePage === 'dashboard' && (
            <>
              {/* 1. Deck Central de Métricas de Saldos & Fluxos */}
              <StatCards
                totalBalance={totalBalance}
                totalDebt={totalDebt}
                periodIncome={periodIncome}
                periodExpense={periodExpense}
                totalIncome={totalIncome}
                totalExpense={totalExpense}
                periodLabel={periodLabel}
                incomeCount={incomeCount}
                expenseCount={expenseCount}
              />

              {/* 2. Análise Visual Gráfica (Entradas vs Saídas & Distribuição por Categoria) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <IncomeVsExpenseChart transactions={transactions} data={sixMonthsData} />
                <ExpensePieChart transactions={transactions} selectedMonth={selectedMonth} data={pieChartData} />
              </div>

              {/* 3. Telemetria de IA & Tetos de Orçamento por Categoria */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <AiInsightsWidget selectedMonth={selectedMonth} />
                <BudgetProgressWidget selectedMonth={selectedMonth} />
              </div>

              {/* 4. Badges de Conquistas & Indicadores de Mercado Financeiro */}
              <FinancialBadgesWidget selectedMonth={selectedMonth} />

              <CurrencyMarketWidget />
            </>
          )}

          {activePage === 'transactions' && (
            <TransactionTable
              transactions={transactions}
              selectedMonth={selectedMonth}
              onDelete={handleDeleteTransaction}
            />
          )}

          {activePage === 'calendar' && (
            <Suspense fallback={<ViewLoadingFallback />}>
              <CashFlowCalendarView />
            </Suspense>
          )}

          {activePage === 'wallets' && <WalletCards wallets={wallets} />}

          {activePage === 'debts' && (
            <Suspense fallback={<ViewLoadingFallback />}>
              <DebtsView />
            </Suspense>
          )}

          {activePage === 'goals' && <GoalCards goals={goals} />}

          {activePage === 'pantry' && (
            <Suspense fallback={<ViewLoadingFallback />}>
              <PantryView />
            </Suspense>
          )}

          {activePage === 'vehicles' && (
            <Suspense fallback={<ViewLoadingFallback />}>
              <AutomotiveView />
            </Suspense>
          )}

          {activePage === 'reports' && (
            <Suspense fallback={<ViewLoadingFallback />}>
              <ReportsView transactions={transactions} goals={goals} />
            </Suspense>
          )}

          {activePage === 'calculator' && (
            <Suspense fallback={<ViewLoadingFallback />}>
              <CalculatorView />
            </Suspense>
          )}

          {activePage === 'settings' && (
            <Suspense fallback={<ViewLoadingFallback />}>
              <SettingsView />
            </Suspense>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Global Modals & Side Drawers */}
      <HistoryDrawer />
      <Suspense fallback={null}>
        <BackupModal />
      </Suspense>

      {isShortcutsModalOpen && (
        <Suspense fallback={null}>
          <ShortcutsModal isOpen={isShortcutsModalOpen} onClose={() => setShortcutsModalOpen(false)} />
        </Suspense>
      )}

      {isThemeModalOpen && (
        <Suspense fallback={null}>
          <ThemeSelectorModal isOpen={isThemeModalOpen} onClose={() => setThemeModalOpen(false)} />
        </Suspense>
      )}

      {isReceiptModalOpen && (
        <Suspense fallback={null}>
          <ReceiptGeneratorModal isOpen={isReceiptModalOpen} onClose={() => setReceiptModalOpen(false)} />
        </Suspense>
      )}

      {isVoiceModalOpen && (
        <Suspense fallback={null}>
          <VoiceCommandModal isOpen={isVoiceModalOpen} onClose={() => setVoiceModalOpen(false)} />
        </Suspense>
      )}

      {isQrCodeModalOpen && (
        <Suspense fallback={null}>
          <QrCodeScannerModal isOpen={isQrCodeModalOpen} onClose={() => setQrCodeModalOpen(false)} />
        </Suspense>
      )}

      {isWhatIfModalOpen && (
        <Suspense fallback={null}>
          <WhatIfSimulatorModal isOpen={isWhatIfModalOpen} onClose={() => setWhatIfModalOpen(false)} />
        </Suspense>
      )}

      {isFireModalOpen && (
        <Suspense fallback={null}>
          <IndependenceSimulatorModal isOpen={isFireModalOpen} onClose={() => setFireModalOpen(false)} />
        </Suspense>
      )}

      {isPmpeConsignadoModalOpen && (
        <Suspense fallback={null}>
          <PmpeConsignadoSimulatorModal isOpen={isPmpeConsignadoModalOpen} onClose={() => setPmpeConsignadoModalOpen(false)} />
        </Suspense>
      )}

      {isPwaModalOpen && (
        <Suspense fallback={null}>
          <InstallPwaModal isOpen={isPwaModalOpen} onClose={() => setPwaModalOpen(false)} />
        </Suspense>
      )}

      <TransactionParticleAnimation />
      <TransactionModal />
      <WalletModal />
      <GoalModal />
      <OfxImportModal />
      <CategoryModal />
      <DebtContractModal />
      {isDdcModalOpen && (
        <Suspense fallback={null}>
          <DdcImportModal />
        </Suspense>
      )}
      {isContrachequeModalOpen && (
        <Suspense fallback={null}>
          <ContrachequeModal />
        </Suspense>
      )}
      <AmortizacaoModal />
      <AlertsModal />
      <BudgetModal />

      {isScoreModalOpen && (
        <Suspense fallback={null}>
          <ScoreModal isOpen={isScoreModalOpen} onClose={() => setScoreModalOpen(false)} />
        </Suspense>
      )}

      {isCommandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette isOpen={isCommandPaletteOpen} onClose={() => setCommandPaletteOpen(false)} />
        </Suspense>
      )}

      <UserProfileModal />
      <ConfirmModal />

      {/* Tela de Bloqueio por Inatividade */}
      {isLocked && user && (
        <LockScreen
          user={user}
          onUnlock={unlock}
          onLogout={() => {
            useAppStore.getState().setUser(null);
            unlock();
          }}
        />
      )}
    </AppLayout>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
