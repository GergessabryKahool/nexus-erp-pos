import { receiveCarrierWebhook } from '@/lib/server/carrier-webhook';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  return receiveCarrierWebhook(request);
}
