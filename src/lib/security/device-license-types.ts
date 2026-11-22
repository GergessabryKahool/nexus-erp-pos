export type DeviceStatus = 'pending' | 'active' | 'blocked' | 'expired';
export type DeviceListStatus = DeviceStatus | 'all';
export type DeviceEnforcement = 'off' | 'required';

export interface AuthorizedDevice {
  id: string;
  deviceFingerprint: string;
  deviceName: string;
  browser: string | null;
  os: string | null;
  ipAddress: string | null;
  status: DeviceStatus;
  durationDays: number;
  activatedAt: string | null;
  expiresAt: string | null;
  lastSeenAt: string;
  createdAt: string;
  updatedAt: string;
  lastUserUsername?: string | null;
  lastUserDisplayName?: string | null;
  lastUserRole?: string | null;
}

export interface DeviceListQuery { page: number; limit: number; status: DeviceListStatus }
export interface DevicePagination extends DeviceListQuery {
  totalCount: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}
export interface DeviceListResult {
  devices: AuthorizedDevice[];
  enforcement: DeviceEnforcement;
  pendingCount: number;
  registeredCount: number;
  pagination: DevicePagination;
}

export type DeviceManagementAction =
  | { action: 'approve'; deviceId: string; durationDays: number }
  | { action: 'block' | 'delete'; deviceId: string }
  | { action: 'rename'; deviceId: string; name: string }
  | { action: 'toggle_enforcement'; mode: DeviceEnforcement };
