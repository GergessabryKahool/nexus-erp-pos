'use client';

import dynamic from 'next/dynamic';
import { workspaceLoading } from '@/features/retail/ui-states';

export const ServerResourcePage = dynamic(() => import('@/components/server-workspace').then(module => module.ServerResourcePage), { loading: workspaceLoading });

export const ServerWorkflowPage = dynamic(() => import('@/components/server-workspace').then(module => module.ServerWorkflowPage), { loading: workspaceLoading });

export const ServerProducts = dynamic(() => import('@/components/server-products'), { loading: workspaceLoading });

export const ServerOnline = dynamic(() => import('@/components/server-online'), { loading: workspaceLoading });

export const ServerInventory = dynamic(() => import('@/components/server-inventory'), { loading: workspaceLoading });

export const ServerPurchases = dynamic(() => import('@/components/server-purchases'), { loading: workspaceLoading });

export const ServerAccount = dynamic(() => import('@/components/server-account'), { loading: workspaceLoading });

export const ServerAction = dynamic(() => import('@/components/server-action'), { loading: workspaceLoading });

export const ServerModule = dynamic(() => import('@/components/server-module'), { loading: workspaceLoading });

export const ServerSettings = dynamic(() => import('@/components/server-settings'), { loading: workspaceLoading });

export const ServerRestaurant = dynamic(() => import('@/components/server-restaurant'), { loading: workspaceLoading });

export const ShiftWorkspace = dynamic(() => import('@/components/server-shifts'), { loading: workspaceLoading });

export const ServerInvoice = dynamic(() => import('@/components/server-invoice'), { loading: workspaceLoading });

export const ServerBackup = dynamic(() => import('@/components/server-backup'), { loading: workspaceLoading });

export const ServerLabels = dynamic(() => import('@/components/server-labels'), { loading: workspaceLoading });

export const ServerProductImport = dynamic(() => import('@/components/server-product-import'), { loading: workspaceLoading });

export const ServerTransfers = dynamic(() => import('@/components/server-transfers'), { loading: workspaceLoading });

export const SupportCenter = dynamic(() => import('@/components/support-center'), { loading: workspaceLoading });

export const WalletPaymentsPanel = dynamic(() => import('@/components/wallet-payments-panel'), { loading: workspaceLoading });

export const MobileBarcodeScanner = dynamic(() => import('@/components/mobile-barcode-scanner'), { ssr: false });
