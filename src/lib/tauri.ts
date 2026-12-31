import { invoke } from '@tauri-apps/api/core';
import type {
  AppStateResponse,
  BusinessTier,
  DiscoveredHubDto,
  HubConnectionCheckDto,
  HubStatusDto,
  OwnerOnboardingPayload,
  PairedDeviceDto,
  PairingSessionDto,
  PairWithHubResultDto,
} from '@/types/app';

const BROWSER_FALLBACK_KEY = 'velora_browser_dev_state_v1';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function getBrowserFallbackState(): AppStateResponse {
  try {
    const raw = localStorage.getItem(BROWSER_FALLBACK_KEY);
    if (raw) {
      return JSON.parse(raw) as AppStateResponse;
    }
  } catch {
    // Abaikan jika storage corrupt
  }

  return {
    config: {
      isOnboarded: false,
      deviceRole: '',
      businessTier: 'lite',
      businessName: '',
      npwpd: '',
      pbjtRate: 10.0,
      pbjtMode: 'inclusive',
      govServerUrl: '',
      govPaired: false,
      hubIp: '',
      hubPort: 8420,
      deviceId: '',
      deviceName: '',
      posMode: 'fnb',
    },
    isOnboarded: false,
    deviceRole: '',
    businessTier: 'lite',
    platform: 'desktop',
    isDevMode: import.meta.env.DEV,
    isPairedWithHub: false,
    outletName: null,
    ownerName: null,
    dbPath: 'Browser Preview (localStorage — jalankan via `npm run tauri dev` untuk SQLite)',
  };
}

function saveBrowserFallbackState(state: AppStateResponse): void {
  localStorage.setItem(BROWSER_FALLBACK_KEY, JSON.stringify(state));
}

export async function ipcGetAppState(): Promise<AppStateResponse> {
  if (isTauriRuntime()) {
    return invoke<AppStateResponse>('get_app_state');
  }
  return getBrowserFallbackState();
}

export async function ipcCompleteOnboardingOwner(
  payload: OwnerOnboardingPayload
): Promise<AppStateResponse> {
  if (isTauriRuntime()) {
    return invoke<AppStateResponse>('complete_onboarding_owner', { payload });
  }

  const prev = getBrowserFallbackState();
  const next: AppStateResponse = {
    ...prev,
    isOnboarded: true,
    deviceRole: 'owner_hub',
    businessTier: payload.businessTier,
    outletName: payload.outletName.trim(),
    ownerName: payload.ownerName.trim(),
    config: {
      ...prev.config,
      isOnboarded: true,
      deviceRole: 'owner_hub',
      businessTier: payload.businessTier,
      businessName: payload.businessName.trim(),
      npwpd: payload.npwpd?.trim() ?? '',
      pbjtRate: payload.pbjtRate,
      pbjtMode: payload.pbjtMode ?? 'inclusive',
    },
  };
  saveBrowserFallbackState(next);
  return next;
}

export async function ipcCompleteOnboardingCashierInit(
  devBypass = false
): Promise<AppStateResponse> {
  if (isTauriRuntime()) {
    return invoke<AppStateResponse>('complete_onboarding_cashier_init', {
      devBypass,
    });
  }

  const prev = getBrowserFallbackState();
  if (prev.platform !== 'mobile' && !(devBypass && import.meta.env.DEV)) {
    throw new Error(
      'Peran Kasir (Client) hanya diizinkan pada perangkat Mobile/Tablet. Gunakan perangkat mobile atau aktifkan simulasi mode DEV.'
    );
  }

  const next: AppStateResponse = {
    ...prev,
    isOnboarded: true,
    deviceRole: 'cashier_client',
    config: {
      ...prev.config,
      isOnboarded: true,
      deviceRole: 'cashier_client',
    },
  };
  saveBrowserFallbackState(next);
  return next;
}

export async function ipcToggleBusinessTier(tier: BusinessTier): Promise<AppStateResponse> {
  if (isTauriRuntime()) {
    return invoke<AppStateResponse>('toggle_business_tier', { tier });
  }

  const prev = getBrowserFallbackState();
  const next: AppStateResponse = {
    ...prev,
    businessTier: tier,
    config: {
      ...prev.config,
      businessTier: tier,
    },
  };
  saveBrowserFallbackState(next);
  return next;
}

// ===== FASE 2: LOCAL HUB SERVER & PAIRING IPC =====

export async function ipcGetHubStatus(): Promise<HubStatusDto> {
  if (isTauriRuntime()) {
    return invoke<HubStatusDto>('get_hub_status');
  }
  return {
    status: 'running',
    localIp: '127.0.0.1',
    port: 8420,
    mdnsName: 'VELORA-PREVIEW._velora-hub._tcp.local.',
    activeDevicesCount: 0,
    totalDevicesCount: 0,
  };
}

export async function ipcRestartHubServer(): Promise<HubStatusDto> {
  if (isTauriRuntime()) {
    return invoke<HubStatusDto>('restart_hub_server');
  }
  return ipcGetHubStatus();
}

export async function ipcGeneratePairingSession(outletId?: string): Promise<PairingSessionDto> {
  if (isTauriRuntime()) {
    return invoke<PairingSessionDto>('generate_pairing_session', {
      outletId: outletId ?? null,
    });
  }
  const st = getBrowserFallbackState();
  return {
    ip: '127.0.0.1',
    port: 8420,
    code: 'DEMO99',
    outletId: 'preview-outlet',
    outletName: st.outletName ?? 'Outlet Pusat',
    businessName: st.config.businessName || 'Bisnis VELORA',
    expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  };
}

export async function ipcListPairedDevices(): Promise<PairedDeviceDto[]> {
  if (isTauriRuntime()) {
    return invoke<PairedDeviceDto[]>('list_paired_devices');
  }
  return [];
}

export async function ipcRevokePairedDevice(deviceId: string): Promise<PairedDeviceDto[]> {
  if (isTauriRuntime()) {
    return invoke<PairedDeviceDto[]>('revoke_paired_device', { deviceId });
  }
  return [];
}

export async function ipcDiscoverLocalHubs(): Promise<DiscoveredHubDto[]> {
  if (isTauriRuntime()) {
    return invoke<DiscoveredHubDto[]>('discover_local_hubs');
  }
  return [];
}

export async function ipcPairWithHub(params: {
  ip: string;
  port: number;
  pairingCode: string;
  deviceName: string;
}): Promise<PairWithHubResultDto> {
  if (isTauriRuntime()) {
    return invoke<PairWithHubResultDto>('pair_with_hub', {
      ip: params.ip,
      port: params.port,
      pairingCode: params.pairingCode,
      deviceName: params.deviceName,
    });
  }
  throw new Error('Pairing membutuhkan runtime Tauri (`npm run tauri dev`).');
}

export async function ipcCheckHubConnection(): Promise<HubConnectionCheckDto> {
  if (isTauriRuntime()) {
    return invoke<HubConnectionCheckDto>('check_hub_connection');
  }
  return {
    online: false,
    hubIp: '',
    hubPort: 8420,
    businessName: null,
    hubVersion: null,
    error: 'Browser preview mode',
  };
}

export async function ipcOpenExternalUrl(url: string): Promise<void> {
  if (isTauriRuntime()) {
    await invoke<void>('open_external_url', { url });
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
