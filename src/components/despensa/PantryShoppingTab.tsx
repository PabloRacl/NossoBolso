import React, { useState, useMemo, useRef, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { ProgressBar } from '../ui/ProgressBar';
import { PantryItem, Wallet } from '../../tipos';
import { ShoppingSummary, PriceCalculationMode, ShoppingSubView } from './pantryTypes';
import { ShoppingItemCard } from './ShoppingItemCard';
import { formatBRL } from '../../utilidades/formatters';
import { useAppStore } from '../../estado/useAppStore';
import {
  ShoppingCart,
  Plus,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Layers,
  Target,
  BadgePercent,
  Store,
  CreditCard,
  TrendingDown,
  TrendingUp,
  Sparkles,
  ArrowRight,
  Search,
  X,
  Undo2,
  Scale,
} from 'lucide-react';

interface PantryShoppingTabProps {
  neededItems: PantryItem[];
  itemsByAisle: [string, PantryItem[]][];
  cartChecked: Record<string, boolean>;
  cartQuantities: Record<string, number>;
  cartPrices: Record<string, number>;
  cartPriceModes: Record<string, PriceCalculationMode>;
  cartComboTotals: Record<string, number>;
  cartDiscounts: Record<string, number>;
  wallets: Wallet[];
  selectedWalletId: string;
  onSelectWalletId: (id: string) => void;
  budgetCap: string;
  onBudgetCapChange: (cap: string) => void;
  cashierDiscount: string;
  onCashierDiscountChange: (discount: string) => void;
  actualPaidAmount: string;
  onActualPaidAmountChange: (val: string) => void;
  groupByAisle: boolean;
  onToggleGroupByAisle: () => void;
  shoppingSummary: ShoppingSummary;
  isAllChecked: boolean;
  onToggleSelectAll: () => void;
  onClearCart: () => void;
  onOpenFinishModal: () => void;
  onOpenNewItemModal: () => void;
  onToggleCartItem: (id: string) => void;
  onCartQtyChange: (id: string, delta: number) => void;
  onPriceChange: (id: string, price: number) => void;
  onSetPriceMode: (id: string, mode: PriceCalculationMode, defaultQty: number, lastPrice: number) => void;
  onComboTotalChange: (id: string, total: number) => void;
  onDiscountChange: (id: string, discount: number) => void;
  getQtyToBuy: (item: PantryItem) => number;
  getEffectiveUnitPrice: (item: PantryItem) => number;
  getItemSubtotal: (item: PantryItem) => number;
  searchFilter: string;
  onSearchChange: (search: string) => void;
}

/** Normaliza texto removendo acentos e maiúsculas para busca rápida no celular (ex: "cafe" acha "Café"). */
function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export const PantryShoppingTab: React.FC<PantryShoppingTabProps> = ({
  neededItems,
  itemsByAisle,
  cartChecked,
  cartQuantities,
  cartPrices,
  cartPriceModes,
  cartComboTotals,
  cartDiscounts,
  wallets,
  selectedWalletId,
  onSelectWalletId,
  budgetCap,
  onBudgetCapChange,
  cashierDiscount,
  onCashierDiscountChange,
  actualPaidAmount,
  onActualPaidAmountChange,
  groupByAisle,
  onToggleGroupByAisle,
  shoppingSummary,
  onClearCart,
  onOpenFinishModal,
  onOpenNewItemModal,
  onToggleCartItem,
  onCartQtyChange,
  onPriceChange,
  onSetPriceMode,
  onComboTotalChange,
  onDiscountChange,
  getQtyToBuy,
  getEffectiveUnitPrice,
  getItemSubtotal,
  searchFilter,
  onSearchChange,
}) => {
  const { isPrivacyMode } = useAppStore();
  const [subView, setSubView] = useState<ShoppingSubView>('aisles');
  const [selectedAisleFilter, setSelectedAisleFilter] = useState<string>('all');
  const [lastMarkedItem, setLastMarkedItem] = useState<{ id: string; name: string } | null>(null);
  const [showAdvancedCashier, setShowAdvancedCashier] = useState(false);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    };
  }, []);

  const normalizedTerm = normalizeText(searchFilter);

  const matchesSearch = (item: PantryItem): boolean => {
    if (!normalizedTerm) return true;
    const nameMatch = normalizeText(item.name || '').includes(normalizedTerm);
    const catMatch = normalizeText(item.category || '').includes(normalizedTerm);
    return nameMatch || catMatch;
  };

  // Todos os itens pendentes (independente de busca/filtro)
  const allPendingItems = useMemo(() => {
    return neededItems.filter((item) => !cartChecked[item.id]);
  }, [neededItems, cartChecked]);

  // Categorias que ainda possuem itens faltantes (para pílulas rápidas)
  const pendingCategories = useMemo(() => {
    const counts = new Map<string, number>();
    allPendingItems.forEach((item) => {
      const cat = item.category || 'Outros';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    });
    return Array.from(counts.entries());
  }, [allPendingItems]);

  // Se a categoria selecionada ficou vazia (todos os itens dela foram pegos), volta para "Todos"
  useEffect(() => {
    if (
      selectedAisleFilter !== 'all' &&
      !pendingCategories.some(([cat]) => cat === selectedAisleFilter)
    ) {
      setSelectedAisleFilter('all');
    }
  }, [pendingCategories, selectedAisleFilter]);

  // Itens visíveis na Gôndola (filtrados por busca sem acento e categoria)
  const aisleItems = useMemo(() => {
    return allPendingItems.filter((item) => {
      const catMatch = selectedAisleFilter === 'all' || (item.category || 'Outros') === selectedAisleFilter;
      return catMatch && matchesSearch(item);
    });
  }, [allPendingItems, selectedAisleFilter, normalizedTerm]);

  // Itens da Gôndola agrupados por corredor
  const aisleItemsByAisle = useMemo(() => {
    return itemsByAisle
      .map(([category, catItems]) => {
        if (selectedAisleFilter !== 'all' && category !== selectedAisleFilter) {
          return [category, [] as PantryItem[]] as [string, PantryItem[]];
        }
        const filteredCatItems = catItems.filter((item) => !cartChecked[item.id] && matchesSearch(item));
        return [category, filteredCatItems] as [string, PantryItem[]];
      })
      .filter(([, catItems]) => catItems.length > 0);
  }, [itemsByAisle, cartChecked, selectedAisleFilter, normalizedTerm]);

  // Itens no Carrinho / Caixa (já pegos)
  const checkoutItems = useMemo(() => {
    return neededItems.filter((item) => cartChecked[item.id] && matchesSearch(item));
  }, [neededItems, cartChecked, normalizedTerm]);

  const pendingCount = allPendingItems.length;
  const checkedCount = shoppingSummary.checkedCount;
  const totalNeeded = neededItems.length;
  const isListComplete = totalNeeded > 0 && pendingCount === 0;

  // Estimativa total da lista inteira vs o que já está no carrinho
  const estimatedAllList = useMemo(() => {
    return neededItems.reduce((sum, item) => sum + getItemSubtotal(item), 0);
  }, [neededItems, cartQuantities, cartPrices, cartPriceModes, cartComboTotals, cartDiscounts]);

  // Comparativo Estimado x Valor Real Pago no Caixa
  const parsedPaidAmount = parseFloat(actualPaidAmount.replace(',', '.'));
  const hasRealPaidValue = !isNaN(parsedPaidAmount) && parsedPaidAmount > 0;
  const estimatedCartValue = shoppingSummary.netTotalSpent;
  const effectiveFinalAmount = hasRealPaidValue ? parsedPaidAmount : estimatedCartValue;
  const paidDiff = hasRealPaidValue && estimatedCartValue > 0 ? parsedPaidAmount - estimatedCartValue : 0;
  const paidDiffPct =
    hasRealPaidValue && estimatedCartValue > 0 ? (paidDiff / estimatedCartValue) * 100 : 0;

  // Ao marcar um item na Gôndola: marca, limpa a busca (para achar o próximo rapidinho) e mostra "Desfazer"
  const handleMarkItemFromAisle = (item: PantryItem) => {
    onToggleCartItem(item.id);
    if (searchFilter.trim()) {
      onSearchChange('');
    }
    setLastMarkedItem({ id: item.id, name: item.name });
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoTimerRef.current = setTimeout(() => {
      setLastMarkedItem(null);
    }, 4500);
  };

  const handleUndoLastMarked = () => {
    if (!lastMarkedItem) return;
    onToggleCartItem(lastMarkedItem.id);
    setLastMarkedItem(null);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
  };

  const renderCard = (item: PantryItem, viewMode: 'aisle' | 'checkout') => {
    const defaultNeeded = Math.max(Math.round((item.idealQuantity - item.currentQuantity) * 100) / 100, 0.01);
    const qtyToBuy = getQtyToBuy(item);
    const isChecked = cartChecked[item.id] ?? false;
    const priceMode = cartPriceModes[item.id] || 'unit';
    const effectiveUnitPrice = getEffectiveUnitPrice(item);
    const itemSubtotal = getItemSubtotal(item);
    const basePrice = cartPrices[item.id] ?? item.lastPrice;
    const comboTotal = cartComboTotals[item.id] ?? qtyToBuy * item.lastPrice;
    const discount = cartDiscounts[item.id] ?? 0;

    return (
      <ShoppingItemCard
        key={item.id}
        item={item}
        isChecked={isChecked}
        qtyToBuy={qtyToBuy}
        priceMode={priceMode}
        cartPrice={basePrice}
        comboTotal={comboTotal}
        discount={discount}
        effectiveUnitPrice={effectiveUnitPrice}
        itemSubtotal={itemSubtotal}
        viewMode={viewMode}
        onToggleCheck={() =>
          viewMode === 'aisle' ? handleMarkItemFromAisle(item) : onToggleCartItem(item.id)
        }
        onQtyChange={(delta) => onCartQtyChange(item.id, delta)}
        onPriceChange={(price) => onPriceChange(item.id, price)}
        onSetPriceMode={(mode) => onSetPriceMode(item.id, mode, defaultNeeded, item.lastPrice)}
        onComboTotalChange={(total) => onComboTotalChange(item.id, total)}
        onDiscountChange={(disc) => onDiscountChange(item.id, disc)}
      />
    );
  };

  return (
    <div className="flex flex-col gap-4 w-full animate-fadeIn">
      {/* 1. PAINEL DE PROGRESSO DIRETO (FALTAM X DE Y ITENS) */}
      <div className="p-4 bg-[#0D1424]/95 border border-[#2E3B52] rounded-2xl flex flex-col gap-3 shadow-lg">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
                isListComplete
                  ? 'bg-[#00FF88]/20 text-[#00FF88] border-[#00FF88]/40'
                  : 'bg-[#06B6D4]/15 text-[#06B6D4] border-[#06B6D4]/30'
              }`}
            >
              {isListComplete ? (
                <CheckCircle2 className="w-6 h-6" />
              ) : (
                <ShoppingCart className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-black text-[#F8FAFC] leading-tight">
                {totalNeeded === 0
                  ? 'Nenhum item pendente na lista'
                  : isListComplete
                  ? 'Lista concluída! Pronto para o caixa'
                  : pendingCount === 1
                  ? 'Falta só 1 item na gôndola'
                  : `Faltam ${pendingCount} de ${totalNeeded} itens`}
              </h3>
              <p className="text-[11px] sm:text-xs text-[#94A3B8] font-medium mt-0.5">
                {checkedCount} no carrinho
                {estimatedCartValue > 0 && (
                  <>
                    {' '}• Estimado no carrinho:{' '}
                    <strong className="text-[#00FF88]">
                      {formatBRL(estimatedCartValue, isPrivacyMode)}
                    </strong>
                  </>
                )}
              </p>
            </div>
          </div>

          <span className="text-sm font-black text-[#00FF88] bg-[#00FF88]/10 px-2.5 py-1 rounded-xl border border-[#00FF88]/30 shrink-0 tabular-nums">
            {shoppingSummary.completionPct}%
          </span>
        </div>

        <ProgressBar
          value={shoppingSummary.completionPct}
          variant={isListComplete ? 'emerald' : 'cyan'}
          size="md"
        />
      </div>

      {/* 2. BARRA STICKY DE PESQUISA + ABAS (GÔNDOLA vs CAIXA) — FICA SEMPRE À MÃO NO CELULAR */}
      <div className="sticky top-[68px] z-30 flex flex-col gap-2.5 p-2.5 bg-[#090E1B]/95 backdrop-blur-xl border border-[#2E3B52] rounded-2xl shadow-xl">
        {/* Abas Gôndola x Caixa */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setSubView('aisles')}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-black transition-all cursor-pointer ${
              subView === 'aisles'
                ? 'bg-[#06B6D4]/20 text-[#06B6D4] border border-[#06B6D4]/45 shadow-md shadow-[#06B6D4]/10'
                : 'bg-[#121A2B] text-[#94A3B8] hover:text-[#F8FAFC] border border-transparent'
            }`}
          >
            <Store className="w-4 h-4 shrink-0" />
            <span>Faltam ({pendingCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubView('checkout')}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-black transition-all cursor-pointer ${
              subView === 'checkout'
                ? 'bg-[#00FF88]/20 text-[#00FF88] border border-[#00FF88]/45 shadow-md shadow-[#00FF88]/10'
                : 'bg-[#121A2B] text-[#94A3B8] hover:text-[#F8FAFC] border border-transparent'
            }`}
          >
            <CreditCard className="w-4 h-4 shrink-0" />
            <span>Caixa ({checkedCount})</span>
          </button>
        </div>

        {/* Barra de Pesquisa Rápida (ignora acentos) + Botão Novo Item */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#00FF88] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="pantry-shopping-search-input"
              type="search"
              value={searchFilter}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={
                subView === 'aisles'
                  ? 'Buscar item na prateleira (ex: arroz, cafe, sabao)...'
                  : 'Buscar item no carrinho...'
              }
              className="w-full h-11 pl-10 pr-9 bg-[#05070E] border border-[#2E3B52] rounded-xl text-sm text-[#F8FAFC] placeholder-[#64748B] focus:outline-none focus:border-[#00FF88] transition-all"
            />
            {searchFilter && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Limpar pesquisa"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#FF4D6D] p-1.5 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {subView === 'aisles' && (
            <button
              type="button"
              onClick={onToggleGroupByAisle}
              title={groupByAisle ? 'Mudar para lista simples' : 'Agrupar por corredores'}
              className={`h-11 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-all ${
                groupByAisle
                  ? 'bg-[#06B6D4]/15 text-[#06B6D4] border-[#06B6D4]/40'
                  : 'bg-[#121A2B] text-[#94A3B8] border-[#2E3B52] hover:text-white'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span className="hidden sm:inline">{groupByAisle ? 'Corredores' : 'Simples'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenNewItemModal}
            title="Adicionar item imprevisto à lista"
            className="h-11 px-3 rounded-xl bg-[#00FF88]/15 hover:bg-[#00FF88]/25 text-[#00FF88] border border-[#00FF88]/40 text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer transition-all"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Extra</span>
          </button>
        </div>

        {/* Pílulas Rápidas de Categoria (somente na Gôndola quando houver mais de 1 categoria) */}
        {subView === 'aisles' && pendingCategories.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedAisleFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                selectedAisleFilter === 'all'
                  ? 'bg-[#00FF88]/20 text-[#00FF88] border border-[#00FF88]/40'
                  : 'bg-[#121A2B] text-[#94A3B8] hover:text-white border border-transparent'
              }`}
            >
              Todos ({pendingCount})
            </button>
            {pendingCategories.map(([cat, count]) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedAisleFilter(cat)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                  selectedAisleFilter === cat
                    ? 'bg-[#06B6D4]/20 text-[#06B6D4] border border-[#06B6D4]/40'
                    : 'bg-[#121A2B] text-[#94A3B8] hover:text-white border border-transparent'
                }`}
              >
                {cat} ({count})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* TOAST RÁPIDO DE "ADICIONADO + DESFAZER" */}
      <AnimatePresence>
        {lastMarkedItem && subView === 'aisles' && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="px-4 py-2.5 rounded-xl bg-[#00FF88]/15 border border-[#00FF88]/40 flex items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-center gap-2 text-[#F8FAFC] min-w-0">
              <CheckCircle2 className="w-4 h-4 text-[#00FF88] shrink-0" />
              <span className="truncate">
                <strong>{lastMarkedItem.name}</strong> adicionado!{' '}
                <span className="text-[#00FF88] font-bold">
                  {pendingCount === 0
                    ? 'Lista concluída!'
                    : pendingCount === 1
                    ? 'Falta só 1 item.'
                    : `Faltam ${pendingCount} itens.`}
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={handleUndoLastMarked}
              className="px-2.5 py-1 rounded-lg bg-[#090D18] text-[#00FF88] border border-[#00FF88]/40 hover:bg-[#00FF88]/20 font-black flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Desfazer</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3. SUB-VISÃO 1: GÔNDOLA (ITENS FALTANTES — SUMINDO AO MARCAR) */}
      {subView === 'aisles' && (
        <div className="flex flex-col gap-3">
          {totalNeeded === 0 ? (
            <Card className="p-8 text-center flex flex-col items-center gap-3">
              <CheckCircle2 className="w-11 h-11 text-[#00FF88]" />
              <div>
                <h4 className="text-base font-black text-[#F8FAFC]">Seu estoque está completo!</h4>
                <p className="text-xs text-[#94A3B8] max-w-sm mx-auto mt-1">
                  Atualize as quantidades na aba <strong>Estoque</strong> para os itens em falta aparecerem automaticamente aqui.
                </p>
              </div>
              <Button variant="primary" size="sm" onClick={onOpenNewItemModal}>
                <Plus className="w-4 h-4" />
                <span>Adicionar Item Avulso</span>
              </Button>
            </Card>
          ) : isListComplete ? (
            <Card className="p-8 sm:p-10 text-center flex flex-col items-center gap-4 bg-gradient-to-b from-[#00FF88]/15 to-transparent border-[#00FF88]/40">
              <div className="p-4 bg-[#00FF88]/20 text-[#00FF88] rounded-3xl border border-[#00FF88]/40 shadow-xl">
                <Sparkles className="w-10 h-10" />
              </div>
              <div>
                <h4 className="text-lg font-black text-[#F8FAFC]">Todos os {totalNeeded} itens foram pegos!</h4>
                <p className="text-xs text-[#94A3B8] max-w-md mx-auto mt-1">
                  Agora vá para o Caixa para digitar o valor final pago na maquininha/nota, comparar com a estimativa e atualizar seu estoque.
                </p>
              </div>
              <Button
                variant="primary"
                size="lg"
                onClick={() => setSubView('checkout')}
                className="bg-gradient-to-r from-[#00FF88] to-[#06B6D4] text-[#05070E] font-black shadow-xl"
              >
                <CreditCard className="w-5 h-5" />
                <span>Ir para o Caixa ({checkedCount} itens)</span>
                <ArrowRight className="w-5 h-5" />
              </Button>
            </Card>
          ) : aisleItems.length === 0 ? (
            <Card className="p-8 text-center flex flex-col items-center gap-3">
              <Search className="w-9 h-9 text-[#64748B]" />
              <div>
                <h4 className="text-sm font-bold text-[#F8FAFC]">
                  Nenhum item pendente encontrado para &ldquo;{searchFilter}&rdquo;
                </h4>
                <p className="text-xs text-[#94A3B8] mt-1">
                  Ele pode já estar no seu carrinho ({checkedCount} itens) ou ainda não foi cadastrado.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <Button variant="outline" size="sm" onClick={() => onSearchChange('')}>
                  Limpar Busca
                </Button>
                <Button variant="primary" size="sm" onClick={onOpenNewItemModal}>
                  <Plus className="w-4 h-4" />
                  <span>Cadastrar Item Extra</span>
                </Button>
              </div>
            </Card>
          ) : groupByAisle && !normalizedTerm && selectedAisleFilter === 'all' && aisleItemsByAisle.length > 0 ? (
            <div className="flex flex-col gap-5">
              {aisleItemsByAisle.map(([category, catItems]) => (
                <div key={category} className="flex flex-col gap-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[11px] font-black uppercase tracking-wider text-[#06B6D4]">
                      {category}
                    </span>
                    <span className="text-[11px] font-bold text-[#64748B]">
                      {catItems.length} {catItems.length === 1 ? 'item' : 'itens'}
                    </span>
                  </div>
                  <div className="flex flex-col gap-2">
                    <AnimatePresence mode="popLayout">
                      {catItems.map((item) => renderCard(item, 'aisle'))}
                    </AnimatePresence>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <AnimatePresence mode="popLayout">
                {aisleItems.map((item) => renderCard(item, 'aisle'))}
              </AnimatePresence>
            </div>
          )}
        </div>
      )}

      {/* 4. SUB-VISÃO 2: CAIXA & COMPARATIVO (ESTIMADO x VALOR PAGO) */}
      {subView === 'checkout' && (
        <div className="flex flex-col gap-4 animate-fadeIn">
          {/* Card Principal do Caixa */}
          <div className="p-4 sm:p-5 bg-gradient-to-br from-[#0D1424] via-[#0B1220] to-[#081018] border border-[#00FF88]/35 rounded-2xl flex flex-col gap-4 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-[#00FF88]/15 text-[#00FF88] rounded-xl border border-[#00FF88]/30">
                  <Scale className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#F8FAFC]">Conferência no Caixa</h3>
                  <p className="text-[11px] text-[#94A3B8]">
                    Digite o valor da nota/maquininha para comparar com a estimativa
                  </p>
                </div>
              </div>

              {checkedCount > 0 && (
                <button
                  type="button"
                  onClick={onClearCart}
                  className="px-2.5 py-1.5 rounded-lg bg-[#162032] text-[#94A3B8] hover:text-[#FF4D6D] border border-[#2E3B52] text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                  title="Desmarcar todos os itens do carrinho"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span className="hidden sm:inline">Esvaziar</span>
                </button>
              )}
            </div>

            {/* Comparativo Direto: Estimado x Valor Real Pago */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-[#05070E] border border-[#2E3B52] flex flex-col justify-between gap-1">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#94A3B8]">
                  Estimado dos {checkedCount} itens pegos
                </span>
                <span className="text-2xl font-black text-[#06B6D4] tabular-nums">
                  {formatBRL(estimatedCartValue, isPrivacyMode)}
                </span>
                {estimatedAllList > estimatedCartValue && (
                  <span className="text-[11px] text-[#64748B]">
                    Lista completa estimada: {formatBRL(estimatedAllList, isPrivacyMode)}
                  </span>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-[#05070E] border-2 border-[#00FF88]/50 flex flex-col gap-1">
                <label
                  htmlFor="cashier-real-paid-input"
                  className="text-[10px] font-extrabold uppercase tracking-wider text-[#00FF88]"
                >
                  Valor Real Pago no Caixa (R$)
                </label>
                <div className="flex items-center gap-1.5">
                  <span className="text-lg font-black text-[#64748B]">R$</span>
                  <input
                    id="cashier-real-paid-input"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={actualPaidAmount}
                    onChange={(e) => onActualPaidAmountChange(e.target.value)}
                    placeholder={estimatedCartValue > 0 ? estimatedCartValue.toFixed(2) : '0,00'}
                    className="w-full bg-transparent text-2xl font-black text-[#00FF88] placeholder-[#334155] focus:outline-none tabular-nums"
                  />
                  {actualPaidAmount && (
                    <button
                      type="button"
                      onClick={() => onActualPaidAmountChange('')}
                      className="p-1 text-[#64748B] hover:text-white cursor-pointer"
                      title="Usar valor estimado"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Banner de Comparativo Estimado x Pago */}
            {hasRealPaidValue && estimatedCartValue > 0 && (
              <div
                className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs font-bold ${
                  Math.abs(paidDiff) < 0.01
                    ? 'bg-[#06B6D4]/10 border-[#06B6D4]/30 text-[#06B6D4]'
                    : paidDiff < 0
                    ? 'bg-[#00FF88]/15 border-[#00FF88]/40 text-[#00FF88]'
                    : 'bg-[#FF4D6D]/15 border-[#FF4D6D]/40 text-[#FF4D6D]'
                }`}
              >
                <div className="flex items-center gap-2">
                  {paidDiff < 0 ? (
                    <TrendingDown className="w-4 h-4 shrink-0" />
                  ) : paidDiff > 0 ? (
                    <TrendingUp className="w-4 h-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {Math.abs(paidDiff) < 0.01
                      ? 'Na mosca! Você pagou exatamente o valor estimado.'
                      : paidDiff < 0
                      ? `Você economizou ${formatBRL(Math.abs(paidDiff), isPrivacyMode)} em relação à estimativa!`
                      : `Ficou ${formatBRL(paidDiff, isPrivacyMode)} acima do valor estimado.`}
                  </span>
                </div>
                {Math.abs(paidDiff) >= 0.01 && (
                  <span className="px-2 py-0.5 rounded-md bg-black/30 font-black tabular-nums shrink-0">
                    {paidDiff > 0 ? '+' : ''}
                    {paidDiffPct.toFixed(1)}%
                  </span>
                )}
              </div>
            )}

            {/* Ajustes Opcionais (Teto, Cupom e Carteira) */}
            <div>
              <button
                type="button"
                onClick={() => setShowAdvancedCashier((prev) => !prev)}
                className="text-[11px] font-bold text-[#94A3B8] hover:text-[#00FF88] transition-colors cursor-pointer"
              >
                {showAdvancedCashier
                  ? '▾ Ocultar teto de gastos, cupom e carteira'
                  : '▸ Definir teto da feira, cupom de desconto ou carteira'}
              </button>

              {showAdvancedCashier && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-3 pt-3 border-t border-[#1E293B]">
                  <div className="flex items-center gap-2 bg-[#05070E] p-2.5 rounded-xl border border-[#2E3B52]">
                    <Target className="w-4 h-4 text-[#F59E0B] shrink-0" />
                    <div className="flex flex-col flex-1 min-w-0">
                      <span className="text-[10px] font-extrabold uppercase text-[#94A3B8]">Teto (R$)</span>
                      <input
                        type="number"
                        step="10"
                        value={budgetCap}
                        onChange={(e) => onBudgetCapChange(e.target.value)}
                        className="w-full bg-transparent text-sm font-black text-[#F59E0B] focus:outline-none"
                        placeholder="500,00"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2 bg-[#05070E] p-2.5 rounded-xl border border-[#2E3B52]">
                    <BadgePercent className="w-4 h-4 text-[#00FF88] shrink-0" />
                    <div className="flex flex-col flex-1 min-w-0">
                      <span className="text-[10px] font-extrabold uppercase text-[#94A3B8]">Cupom (R$)</span>
                      <input
                        type="number"
                        step="1"
                        value={cashierDiscount}
                        onChange={(e) => onCashierDiscountChange(e.target.value)}
                        className="w-full bg-transparent text-sm font-black text-[#00FF88] focus:outline-none"
                        placeholder="0,00"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2 bg-[#05070E] p-2.5 rounded-xl border border-[#2E3B52]">
                    <select
                      value={selectedWalletId}
                      onChange={(e) => onSelectWalletId(e.target.value)}
                      className="w-full bg-transparent text-xs font-bold text-[#F8FAFC] focus:outline-none cursor-pointer"
                    >
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id} className="bg-[#0A0B0E] text-[#F8FAFC]">
                          {w.icon} {w.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* Alerta se excedeu teto */}
            {shoppingSummary.capNum > 0 && effectiveFinalAmount > shoppingSummary.capNum && (
              <div className="flex items-center gap-2 text-xs font-bold text-[#FF4D6D] bg-[#FF4D6D]/10 border border-[#FF4D6D]/30 px-3 py-2 rounded-xl">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Atenção: passou {formatBRL(effectiveFinalAmount - shoppingSummary.capNum, isPrivacyMode)} do teto de {formatBRL(shoppingSummary.capNum, isPrivacyMode)}.
                </span>
              </div>
            )}

            {/* Botão Principal de Fechar Compra */}
            <Button
              variant="primary"
              size="lg"
              onClick={onOpenFinishModal}
              disabled={checkedCount === 0}
              className="w-full py-3.5 bg-gradient-to-r from-[#00FF88] to-[#06B6D4] text-[#05070E] font-black text-sm shadow-xl"
            >
              <CheckCircle2 className="w-5 h-5" />
              <span>
                Finalizar Compra ({checkedCount} {checkedCount === 1 ? 'item' : 'itens'}
                {effectiveFinalAmount > 0 ? ` • ${formatBRL(effectiveFinalAmount, isPrivacyMode)}` : ''})
              </span>
            </Button>
          </div>

          {/* Itens já colocados no carrinho */}
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-black uppercase tracking-wider text-[#00FF88]">
              Itens no Carrinho ({checkoutItems.length})
            </span>
            <button
              type="button"
              onClick={() => setSubView('aisles')}
              className="text-xs font-bold text-[#06B6D4] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Voltar para faltantes ({pendingCount})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {checkoutItems.length === 0 ? (
            <Card className="p-8 text-center flex flex-col items-center gap-3">
              <ShoppingCart className="w-10 h-10 text-[#64748B]/60" />
              <div>
                <h4 className="text-sm font-bold text-[#F8FAFC]">Nenhum item marcado ainda</h4>
                <p className="text-xs text-[#94A3B8] mt-1">
                  Toque no botão verde dos itens na aba <strong>Faltam</strong> conforme colocar no carrinho.
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setSubView('aisles')}>
                <Store className="w-4 h-4" />
                <span>Ver Lista de Compras</span>
              </Button>
            </Card>
          ) : (
            <div className="flex flex-col gap-2">
              <AnimatePresence mode="popLayout">
                {checkoutItems.map((item) => renderCard(item, 'checkout'))}
              </AnimatePresence>
            </div>
          )}
        </div>
      )}

      {/* 5. BARRA FIXA INFERIOR NO CELULAR (POLEGAR SEMPRE ACESSÍVEL) */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 px-4 py-3 bg-[#090E1B]/95 backdrop-blur-xl border-t border-[#2E3B52] z-40 flex items-center justify-between gap-3 shadow-2xl">
        <div className="flex flex-col">
          <span className="text-[10px] text-[#94A3B8] font-extrabold uppercase tracking-wider">
            {subView === 'aisles'
              ? pendingCount === 0
                ? 'Lista completa!'
                : `Faltam ${pendingCount} de ${totalNeeded}`
              : hasRealPaidValue
              ? 'Valor Real Pago'
              : 'Estimado no Caixa'}
          </span>
          <span className="text-lg font-black text-[#00FF88] tabular-nums">
            {formatBRL(effectiveFinalAmount, isPrivacyMode)}
          </span>
        </div>

        {subView === 'aisles' ? (
          <Button
            variant="primary"
            size="sm"
            onClick={() => setSubView('checkout')}
            disabled={checkedCount === 0}
            className="px-4 py-3 text-xs bg-gradient-to-r from-[#00FF88] to-[#06B6D4] text-[#05070E] font-black"
          >
            <span>Ir ao Caixa ({checkedCount})</span>
            <ArrowRight className="w-4 h-4" />
          </Button>
        ) : (
          <Button
            variant="primary"
            size="sm"
            onClick={onOpenFinishModal}
            disabled={checkedCount === 0}
            className="px-4 py-3 text-xs bg-gradient-to-r from-[#00FF88] to-[#06B6D4] text-[#05070E] font-black"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Finalizar ({checkedCount})</span>
          </Button>
        )}
      </div>
    </div>
  );
};
