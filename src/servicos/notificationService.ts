/**
 * notificationService.ts - Gerenciador Inteligente de Notificações Locais
 * Notifica o usuário sobre vencimento de contas e manutenções veiculares preventivas.
 * Diretrizes: TypeScript Estrito (Zero any), Respeito à Privacidade e Anti-Spam (Cooldown diário).
 */

import { Transaction, VehicleRecord, Vehicle } from '../tipos';
import { formatBRL } from '../utilidades/formatters';

const STORAGE_NOTIFIED_PREFIX = 'nossobolso_notified_';
const STORAGE_PREF_NOTIFICATIONS = 'nossobolso_pref_notifications_enabled';

export interface PendingExpenseAlert {
  id: string;
  description: string;
  amount: number;
  dueDate: string;
  daysRemaining: number;
}

export interface VehicleMaintenanceAlertItem {
  vehicleId: string;
  vehicleName: string;
  componentName: string;
  kmRemaining: number;
}

function getTodayString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const notificationService = {
  /**
   * Verifica se o navegador possui suporte à API de Notificações
   */
  isSupported(): boolean {
    return typeof window !== 'undefined' && 'Notification' in window;
  },

  /**
   * Retorna o status atual de permissão de notificações
   */
  getPermissionStatus(): NotificationPermission | 'unsupported' {
    if (!this.isSupported()) return 'unsupported';
    return Notification.permission;
  },

  /**
   * Solicita permissão ao usuário para emitir notificações
   */
  async requestPermission(): Promise<boolean> {
    if (!this.isSupported()) return false;
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        this.setEnabledPreference(true);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  },

  /**
   * Verifica se o usuário ativou o recurso nas preferências
   */
  isEnabled(): boolean {
    if (typeof localStorage === 'undefined') return false;
    const pref = localStorage.getItem(STORAGE_PREF_NOTIFICATIONS);
    // Por padrão é habilitado caso a permissão do sistema já seja concedida
    if (pref === null) {
      return this.getPermissionStatus() === 'granted';
    }
    return pref === 'true';
  },

  /**
   * Salva a preferência de notificações
   */
  setEnabledPreference(enabled: boolean): void {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_PREF_NOTIFICATIONS, enabled ? 'true' : 'false');
  },

  /**
   * Envia uma notificação local se permitido
   */
  sendNotification(title: string, options?: NotificationOptions): boolean {
    if (!this.isSupported() || Notification.permission !== 'granted' || !this.isEnabled()) {
      return false;
    }

    try {
      new Notification(title, {
        icon: '/pwa-192x192.png',
        badge: '/favicon.svg',
        ...options,
      });
      return true;
    } catch (err) {
      console.warn('[NotificationService] Falha ao instanciar notificação:', err);
      return false;
    }
  },

  /**
   * Identifica despesas que vencem entre hoje e os próximos 3 dias
   */
  findPendingExpenses(transactions: Transaction[]): PendingExpenseAlert[] {
    const todayStr = getTodayString();
    const todayDate = new Date(`${todayStr}T00:00:00`);

    const alerts: PendingExpenseAlert[] = [];

    for (const tx of transactions) {
      if (tx.type !== 'expense') continue;

      // Se já passou a data, não é vencimento futuro imediato
      const txDate = new Date(`${tx.date}T00:00:00`);
      const diffMs = txDate.getTime() - todayDate.getTime();
      const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

      // Considera contas a vencer hoje (0) ou nos próximos 3 dias (1, 2, 3)
      if (diffDays >= 0 && diffDays <= 3) {
        alerts.push({
          id: tx.id,
          description: tx.description,
          amount: Math.abs(tx.amount),
          dueDate: tx.date,
          daysRemaining: diffDays,
        });
      }
    }

    return alerts;
  },

  /**
   * Dispara alertas para despesas a vencer com proteção contra notificações duplicadas no mesmo dia
   */
  notifyUpcomingExpenses(transactions: Transaction[]): number {
    if (!this.isEnabled() || Notification.permission !== 'granted') return 0;

    const pending = this.findPendingExpenses(transactions);
    const todayStr = getTodayString();
    let notifiedCount = 0;

    for (const alert of pending) {
      const notifyKey = `${STORAGE_NOTIFIED_PREFIX}tx_${alert.id}_${todayStr}`;
      if (localStorage.getItem(notifyKey)) {
        continue; // Já notificado hoje
      }

      const whenText = alert.daysRemaining === 0 ? 'vence HOJE!' : `vence em ${alert.daysRemaining} dia(s)`;
      const title = `⚠️ Conta a Vencer: ${alert.description}`;
      const body = `O lançamento de ${formatBRL(alert.amount)} ${whenText}. Acesse o NossoBolso para gerenciar.`;

      const sent = this.sendNotification(title, { body, tag: `tx-${alert.id}` });
      if (sent) {
        localStorage.setItem(notifyKey, 'true');
        notifiedCount++;
      }
    }

    return notifiedCount;
  },

  /**
   * Dispara alerta de manutenção veicular preventiva quando odômetro atinge margem crítica (<= 500 km)
   */
  notifyVehicleMaintenance(
    vehicles: Vehicle[],
    records: VehicleRecord[]
  ): number {
    if (!this.isEnabled() || Notification.permission !== 'granted') return 0;

    const todayStr = getTodayString();
    let notifiedCount = 0;

    for (const vehicle of vehicles) {
      const vehicleRecords = records.filter((r) => r.vehicleId === vehicle.id);
      const currentOdometer = vehicleRecords.length > 0
        ? Math.max(...vehicleRecords.map((r) => r.odometerKm || 0), vehicle.odometerKm || 0)
        : (vehicle.odometerKm || 0);

      if (currentOdometer <= 0) continue;

      // Verifica manutenções de troca de óleo (intervalo típico de 10.000 km)
      const oilRecords = vehicleRecords.filter(
        (r) => r.type === 'maintenance' && (r.description?.toLowerCase().includes('óleo') || r.description?.toLowerCase().includes('oleo'))
      );
      const lastOilKm = oilRecords.length > 0 ? Math.max(...oilRecords.map((r) => r.odometerKm || 0)) : 0;
      const nextOilKm = lastOilKm > 0 ? lastOilKm + 10000 : (Math.floor(currentOdometer / 10000) + 1) * 10000;
      const kmRemaining = nextOilKm - currentOdometer;

      if (kmRemaining >= 0 && kmRemaining <= 500) {
        const notifyKey = `${STORAGE_NOTIFIED_PREFIX}veh_${vehicle.id}_oil_${todayStr}`;
        if (!localStorage.getItem(notifyKey)) {
          const title = `🚗 Manutenção Veicular: ${vehicle.name}`;
          const body = `Troca de óleo próxima! Faltam apenas ${kmRemaining} km para a revisão ideal.`;

          const sent = this.sendNotification(title, { body, tag: `veh-${vehicle.id}` });
          if (sent) {
            localStorage.setItem(notifyKey, 'true');
            notifiedCount++;
          }
        }
      }
    }

    return notifiedCount;
  },
};

/**
 * Função utilitária exportada de forma nomeada para interoperabilidade
 */
export const requestNotificationPermission = (): Promise<boolean> => {
  return notificationService.requestPermission();
};
