import React, { useState } from 'react';
import { PantryItem } from '../../tipos';
import { PriceCalculationMode } from './pantryTypes';
import { formatBRL } from '../../utilidades/formatters';
import { useAppStore } from '../../estado/useAppStore';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Tag,
  Flame,
  BadgePercent,
  Minus,
  Plus,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  RotateCcw,
  Check,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface ShoppingItemCardProps {
  item: PantryItem;
  isChecked: boolean;
  qtyToBuy: number;
  priceMode: PriceCalculationMode;
  cartPrice: number;
  comboTotal: number;
  discount: number;
  effectiveUnitPrice: number;
  itemSubtotal: number;
  viewMode?: 'aisle' | 'checkout';
  onToggleCheck: () => void;
  onQtyChange: (delta: number) => void;
  onPriceChange: (price: number) => void;
  onSetPriceMode: (mode: PriceCalculationMode) => void;
  onComboTotalChange: (total: number) => void;
  onDiscountChange: (discount: number) => void;
}

export const ShoppingItemCard = React.forwardRef<HTMLDivElement, ShoppingItemCardProps>((
  {
    item,
    isChecked,
    qtyToBuy,
    priceMode,
    cartPrice,
    comboTotal,
    discount,
    effectiveUnitPrice,
    itemSubtotal,
    viewMode = 'aisle',
    onToggleCheck,
    onQtyChange,
    onPriceChange,
    onSetPriceMode,
    onComboTotalChange,
    onDiscountChange,
  },
  ref
) => {
  const { isPrivacyMode } = useAppStore();
  const [isPriceOpen, setIsPriceOpen] = useState(false);

  const formatQtyDisplay = (val?: number | null) => {
    const safeVal = typeof val === 'number' && !isNaN(val) ? val : 0;
    if (Number.isInteger(safeVal)) return String(safeVal);
    return safeVal.toFixed(2).replace('.', ',');
  };

  const currentQty = typeof item.currentQuantity === 'number' && !isNaN(item.currentQuantity) ? item.currentQuantity : 0;
  const lastPrice = typeof item.lastPrice === 'number' && !isNaN(item.lastPrice) ? item.lastPrice : 0;
  const unit = item.unit || 'un';
  const category = item.category || 'Alimentos';
  const name = item.name || 'Produto';
  const effUnitPrice = typeof effectiveUnitPrice === 'number' && !isNaN(effectiveUnitPrice) ? effectiveUnitPrice : lastPrice;
  const subtotal = typeof itemSubtotal === 'number' && !isNaN(itemSubtotal) ? itemSubtotal : 0;

  const priceDiff = lastPrice > 0 ? effUnitPrice - lastPrice : 0;
  const priceDiffPct = lastPrice > 0 ? (priceDiff / lastPrice) * 100 : 0;
  const isInflationAlert = priceDiffPct > 15;
  const qtyStep = unit === 'kg' || unit === 'L' ? 0.25 : 1;

  return (
    <motion.div
      ref={ref}
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{
        opacity: 0,
        x: viewMode === 'aisle' ? 48 : -48,
        scale: 0.94,
        transition: { duration: 0.24, ease: 'easeInOut' },
      }}
      transition={{ duration: 0.2 }}
      className={`w-full rounded-2xl border transition-all backdrop-blur-xl shadow-md overflow-hidden ${
        isChecked
          ? 'bg-[#00FF88]/10 border-[#00FF88]/35'
          : 'bg-[#121A2B]/90 border-[#26334A] hover:border-[#00FF88]/40'
      }`}
    >
      {/* LINHA PRINCIPAL COMPACTA (OTIMIZADA PARA O POLEGAR NO CELULAR) */}
      <div className="p-3 sm:p-3.5 flex items-center gap-3">
        {/* Botão Tátil de Marcar / Devolver */}
        {viewMode === 'aisle' ? (
          <button
            type="button"
            onClick={onToggleCheck}
            aria-label={`Marcar ${name} como adicionado ao carrinho`}
            title="Pegar item e adicionar ao carrinho"
            className="w-11 h-11 rounded-xl bg-[#0A0F1C] border-2 border-[#00FF88]/50 hover:bg-[#00FF88] hover:border-[#00FF88] text-[#00FF88] hover:text-[#05070E] flex items-center justify-center shrink-0 transition-all active:scale-90 cursor-pointer touch-manipulation shadow-sm"
          >
            <Check className="w-5 h-5 stroke-[2.8]" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCheck}
            aria-label={`Devolver ${name} para a gôndola`}
            title="Devolver item para a lista de faltantes"
            className="w-10 h-10 rounded-xl bg-[#00FF88]/20 border border-[#00FF88]/40 hover:bg-[#FF4D6D]/20 hover:border-[#FF4D6D]/50 text-[#00FF88] hover:text-[#FF4D6D] flex items-center justify-center shrink-0 transition-all active:scale-90 cursor-pointer touch-manipulation group"
          >
            <Check className="w-5 h-5 stroke-[2.8] group-hover:hidden" />
            <RotateCcw className="w-4 h-4 hidden group-hover:block" />
          </button>
        )}

        {/* Nome, Categoria e Estimativa */}
        <div
          onClick={viewMode === 'aisle' ? onToggleCheck : undefined}
          className={`flex-1 min-w-0 ${viewMode === 'aisle' ? 'cursor-pointer' : ''}`}
        >
          <div className="flex items-center gap-1.5 flex-wrap">
            <h4 className="text-sm sm:text-base font-extrabold text-[#F8FAFC] leading-tight truncate">
              {name}
            </h4>
            {isInflationAlert && (
              <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-[#FF4D6D]/20 text-[#FF4D6D] border border-[#FF4D6D]/40 inline-flex items-center gap-0.5">
                <AlertTriangle className="w-2.5 h-2.5" />
                +{priceDiffPct.toFixed(0)}%
              </span>
            )}
          </div>

          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 mt-1 text-[11px] text-[#94A3B8]">
            <span className="font-bold text-[#06B6D4]">{category}</span>
            <span>•</span>
            <span>Em casa: {formatQtyDisplay(currentQty)} {unit}</span>
            {subtotal > 0 && (
              <>
                <span>•</span>
                <span className="font-extrabold text-[#00FF88]">
                  ~{formatBRL(subtotal, isPrivacyMode)}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Controle Rápido de Quantidade + Botão Preço */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center bg-[#090D18] border border-[#2E3B52] rounded-xl p-0.5">
            <button
              type="button"
              onClick={() => onQtyChange(-qtyStep)}
              aria-label={`Diminuir quantidade de ${name}`}
              className="w-8 h-8 rounded-lg hover:bg-[#162032] text-[#94A3B8] hover:text-white flex items-center justify-center active:scale-90 cursor-pointer touch-manipulation"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="min-w-[44px] px-1 text-center font-black text-xs sm:text-sm text-[#00FF88] tabular-nums">
              {formatQtyDisplay(qtyToBuy)}
              <span className="text-[10px] text-[#94A3B8] font-bold ml-0.5">{unit}</span>
            </span>
            <button
              type="button"
              onClick={() => onQtyChange(qtyStep)}
              aria-label={`Aumentar quantidade de ${name}`}
              className="w-8 h-8 rounded-lg hover:bg-[#162032] text-[#94A3B8] hover:text-white flex items-center justify-center active:scale-90 cursor-pointer touch-manipulation"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsPriceOpen((prev) => !prev)}
            title="Editar preço / promoção"
            aria-label={`Editar preço de ${name}`}
            className={`h-9 px-2.5 rounded-xl border text-[11px] font-extrabold flex items-center gap-1 transition-all cursor-pointer touch-manipulation ${
              isPriceOpen
                ? 'bg-[#F59E0B]/20 text-[#F59E0B] border-[#F59E0B]/50'
                : 'bg-[#090D18] text-[#94A3B8] border-[#2E3B52] hover:text-[#F59E0B] hover:border-[#F59E0B]/40'
            }`}
          >
            <span>R$</span>
            {isPriceOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {/* PAINEL EXPANSÍVEL DE PREÇO / COMBO / DESCONTO (SOB DEMANDA) */}
      <AnimatePresence initial={false}>
        {isPriceOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden border-t border-[#26334A]/80 bg-[#090D18]/90"
          >
            <div className="p-3 sm:p-4 flex flex-col gap-3">
              {/* Modo de Cálculo */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-extrabold uppercase text-[#94A3B8] flex items-center gap-1">
                  <Tag className="w-3 h-3 text-[#00FF88]" />
                  Preço na prateleira
                </span>

                <div className="flex items-center gap-1 bg-[#05070E] p-1 rounded-lg border border-[#2E3B52]">
                  <button
                    type="button"
                    onClick={() => onSetPriceMode('unit')}
                    className={`px-2 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                      priceMode === 'unit'
                        ? 'bg-[#00FF88]/20 text-[#00FF88] border border-[#00FF88]/40'
                        : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                    }`}
                  >
                    Unitário
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetPriceMode('combo')}
                    className={`px-2 py-1 rounded-md text-[11px] font-bold transition-all flex items-center gap-1 cursor-pointer ${
                      priceMode === 'combo'
                        ? 'bg-[#FF4D6D]/20 text-[#FF4D6D] border border-[#FF4D6D]/40'
                        : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                    }`}
                  >
                    <Flame className="w-3 h-3" />
                    <span>Combo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetPriceMode('discount')}
                    className={`px-2 py-1 rounded-md text-[11px] font-bold transition-all flex items-center gap-1 cursor-pointer ${
                      priceMode === 'discount'
                        ? 'bg-[#F59E0B]/20 text-[#F59E0B] border border-[#F59E0B]/40'
                        : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                    }`}
                  >
                    <BadgePercent className="w-3 h-3" />
                    <span>Desconto</span>
                  </button>
                </div>
              </div>

              {/* Inputs conforme modo */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {priceMode === 'unit' && (
                  <>
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-bold text-[#94A3B8] uppercase">
                        Valor por {unit} (R$)
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        value={cartPrice || ''}
                        onChange={(e) => onPriceChange(Math.max(parseFloat(e.target.value) || 0, 0))}
                        className="w-full h-10 px-3 bg-[#05070E] border border-[#2E3B52] rounded-xl text-sm text-[#F59E0B] font-black focus:border-[#00FF88] focus:outline-none"
                        placeholder="0,00"
                      />
                    </div>
                    <div className="flex flex-col justify-end p-2.5 rounded-xl bg-[#05070E] border border-[#1E293B] text-xs">
                      <span className="text-[10px] text-[#94A3B8] uppercase font-bold">Último preço pago</span>
                      <span className="font-black text-[#F8FAFC] mt-0.5">
                        {lastPrice > 0 ? `${formatBRL(lastPrice, isPrivacyMode)} / ${unit}` : 'Sem histórico'}
                      </span>
                    </div>
                  </>
                )}

                {priceMode === 'combo' && (
                  <div className="flex flex-col gap-1 sm:col-span-2">
                    <label className="text-[10px] font-bold text-[#FF4D6D] uppercase">
                      Valor total fechado pelas {formatQtyDisplay(qtyToBuy)} {unit} (R$)
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.10"
                      min="0"
                      value={comboTotal || ''}
                      onChange={(e) => onComboTotalChange(Math.max(parseFloat(e.target.value) || 0, 0))}
                      className="w-full h-10 px-3 bg-[#05070E] border border-[#FF4D6D]/50 rounded-xl text-sm text-[#FF4D6D] font-black focus:outline-none"
                      placeholder="Ex: Leve 3 por 10,00 → digite 10"
                    />
                  </div>
                )}

                {priceMode === 'discount' && (
                  <>
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-bold text-[#94A3B8] uppercase">Preço unitário (R$)</label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        value={cartPrice || ''}
                        onChange={(e) => onPriceChange(Math.max(parseFloat(e.target.value) || 0, 0))}
                        className="w-full h-10 px-3 bg-[#05070E] border border-[#2E3B52] rounded-xl text-sm text-[#F8FAFC] font-black focus:outline-none"
                        placeholder="0,00"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-bold text-[#F59E0B] uppercase">Desconto abatido (R$)</label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.10"
                        min="0"
                        value={discount || ''}
                        onChange={(e) => onDiscountChange(Math.max(parseFloat(e.target.value) || 0, 0))}
                        className="w-full h-10 px-3 bg-[#05070E] border border-[#F59E0B]/50 rounded-xl text-sm text-[#F59E0B] font-black focus:outline-none"
                        placeholder="0,00"
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Resumo Efetivo + Botão Confirmar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E293B] text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-[#94A3B8]">Subtotal:</span>
                  <strong className="text-[#00FF88] font-black">
                    {formatBRL(subtotal, isPrivacyMode)}
                  </strong>
                  {priceDiff !== 0 && !isNaN(priceDiff) && (
                    <span className={`inline-flex items-center gap-0.5 font-bold text-[11px] ${priceDiff > 0 ? 'text-[#FF4D6D]' : 'text-[#00FF88]'}`}>
                      {priceDiff > 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                      {priceDiff > 0 ? '+' : ''}{priceDiffPct.toFixed(0)}%
                    </span>
                  )}
                </div>

                {viewMode === 'aisle' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsPriceOpen(false);
                      onToggleCheck();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Marcar Adicionado</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setIsPriceOpen(false);
                      onToggleCheck();
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#162032] text-[#FF4D6D] border border-[#FF4D6D]/30 hover:bg-[#FF4D6D]/15 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Devolver à Lista</span>
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
});

ShoppingItemCard.displayName = 'ShoppingItemCard';
