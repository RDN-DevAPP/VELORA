import { create } from 'zustand';
import type {
  AppStateResponse,
  BusinessTier,
  HubStatusDto,
  OwnerOnboardingPayload,
} from '@/types/app';
import type { OutletProDto } from '@/types/ownerPro';
import {
  ipcCompleteOnboardingCashierInit,
  ipcCompleteOnboardingOwner,
  ipcGetAppState,
  ipcGetHubStatus,
  ipcRestartHubServer,
  ipcToggleBusinessTier,
} from '@/lib/tauri';
import { ipcListOutlets } from '@/lib/ownerProTauri';

interface AppStoreState {
  appState: AppStateResponse | null;
  hubStatus: HubStatusDto | null;
  outlets: OutletProDto[];
  /** 'all' = Konsolidasi Semua Outlet (khusus Mode Pro), atau UUID outlet spesifik */
  selectedOutletId: string;
  isLoading: boolean;
  isMutating: boolean;
  error: string | null;
  /** Preferensi tampilan menu Manajemen Pro saat berada di tier Lite */
  hideLockedProMenus: boolean;

  hydrate: () => Promise<void>;
  refreshHubStatus: () => Promise<void>;
  refreshOutlets: () => Promise<void>;
  setSelectedOutletId: (outletId: string) => void;
  restartHub: () => Promise<void>;
  completeOwnerOnboarding: (payload: OwnerOnboardingPayload) => Promise<void>;
  completeCashierOnboarding: (devBypass?: boolean) => Promise<void>;
  setBusinessTier: (tier: BusinessTier) => Promise<void>;
  setHideLockedProMenus: (hide: boolean) => void;
  clearError: () => void;
}

export const useAppStore = create<AppStoreState>((set) => ({
  appState: null,
  hubStatus: null,
  outlets: [],
  selectedOutletId: 'all',
  isLoading: true,
  isMutating: false,
  error: null,
  hideLockedProMenus: false,

  hydrate: async () => {
    set({ isLoading: true, error: null });
    try {
      const data = await ipcGetAppState();
      set({ appState: data, isLoading: false });
      if (data.isOnboarded && data.deviceRole === 'owner_hub') {
        const hub = await ipcGetHubStatus().catch(() => null);
        if (hub) set({ hubStatus: hub });
        if (data.businessTier === 'pro') {
          const list = await ipcListOutlets().catch(() => []);
          set({ outlets: list });
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message, isLoading: false });
    }
  },

  refreshHubStatus: async () => {
    try {
      const hub = await ipcGetHubStatus();
      set({ hubStatus: hub });
    } catch {
      // Abaikan jika gagal sementara
    }
  },

  refreshOutlets: async () => {
    try {
      const list = await ipcListOutlets();
      set({ outlets: list });
    } catch {
      // Abaikan jika masih tier Lite
    }
  },

  setSelectedOutletId: (outletId) => set({ selectedOutletId: outletId }),

  restartHub: async () => {
    set({ isMutating: true, error: null });
    try {
      const hub = await ipcRestartHubServer();
      set({ hubStatus: hub, isMutating: false });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message, isMutating: false });
      throw err;
    }
  },

  completeOwnerOnboarding: async (payload) => {
    set({ isMutating: true, error: null });
    try {
      const data = await ipcCompleteOnboardingOwner(payload);
      const hub = await ipcGetHubStatus().catch(() => null);
      set({ appState: data, hubStatus: hub, isMutating: false });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message, isMutating: false });
      throw err;
    }
  },

  completeCashierOnboarding: async (devBypass = false) => {
    set({ isMutating: true, error: null });
    try {
      const data = await ipcCompleteOnboardingCashierInit(devBypass);
      set({ appState: data, isMutating: false });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message, isMutating: false });
      throw err;
    }
  },

  setBusinessTier: async (tier) => {
    set({ isMutating: true, error: null });
    try {
      const data = await ipcToggleBusinessTier(tier);
      const list = tier === 'pro' ? await ipcListOutlets().catch(() => []) : [];
      set({
        appState: data,
        outlets: list,
        selectedOutletId: 'all',
        isMutating: false,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message, isMutating: false });
      throw err;
    }
  },

  setHideLockedProMenus: (hide) => set({ hideLockedProMenus: hide }),
  clearError: () => set({ error: null }),
}));
