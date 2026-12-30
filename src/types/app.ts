export type DeviceRole = 'owner_hub' | 'cashier_client' | '';
export type BusinessTier = 'lite' | 'pro';
export type PlatformKind = 'desktop' | 'mobile';
export type PbjtMode = 'exclusive' | 'inclusive';
export type PosMode = 'fnb' | 'retail_fast' | 'hotel' | 'entertainment' | 'parking';

export interface AppConfig {
  isOnboarded: boolean;
  deviceRole: DeviceRole;
  businessTier: BusinessTier;
  businessName: string;
  npwpd: string;
  pbjtRate: number;
  pbjtMode: PbjtMode;
  govServerUrl: string;
  govPaired: boolean;
  hubIp: string;
  hubPort: number;
  deviceId: string;
  deviceName: string;
  posMode: PosMode;
}

export interface AppStateResponse {
  config: AppConfig;
  isOnboarded: boolean;
  deviceRole: DeviceRole;
  businessTier: BusinessTier;
  platform: PlatformKind;
  isDevMode: boolean;
  isPairedWithHub: boolean;
  outletName: string | null;
  ownerName: string | null;
  dbPath: string;
}

export interface OwnerOnboardingPayload {
  businessName: string;
  outletName: string;
  outletAddress?: string;
  outletPhone?: string;
  npwpd?: string;
  pbjtRate: number;
  pbjtMode?: PbjtMode;
  ownerName: string;
  ownerPin: string;
  businessTier: BusinessTier;
  posMode?: PosMode;
}

export interface HubStatusDto {
  status: 'running' | 'stopped';
  localIp: string;
  port: number;
  mdnsName: string;
  activeDevicesCount: number;
  totalDevicesCount: number;
}

export interface PairingSessionDto {
  ip: string;
  port: number;
  code: string;
  outletId: string;
  outletName: string;
  businessName: string;
  expiresAt: string;
}

export interface PairedDeviceDto {
  id: string;
  outletId: string;
  outletName: string;
  deviceName: string;
  deviceOs: string;
  lastSeenAt: string | null;
  isRevoked: boolean;
  createdAt: string;
}

export interface DiscoveredHubDto {
  name: string;
  ip: string;
  port: number;
  businessName: string;
  mdnsFullname: string;
}

export interface PairWithHubResultDto {
  deviceId: string;
  deviceName: string;
  businessName: string;
  outletId: string;
  outletName: string;
  hubIp: string;
  hubPort: number;
  syncedCategories: number;
  syncedProducts: number;
  syncedUsers: number;
  syncedQrisConfigs: number;
}

export interface HubConnectionCheckDto {
  online: boolean;
  hubIp: string;
  hubPort: number;
  businessName: string | null;
  hubVersion: string | null;
  error: string | null;
}
