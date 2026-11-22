-- Migration 031: Vodafone Cash & InstaPay Wallet Transfers and SMS Alert Matching

CREATE TABLE IF NOT EXISTS wallet_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'VODAFONE_CASH' CHECK (provider IN ('VODAFONE_CASH', 'INSTAPAY', 'ETISALAT_CASH', 'ORANGE_CASH', 'WE_PAY', 'BANK_WALLET')),
  merchant_phone text NOT NULL DEFAULT '01000000000',
  sender_phone text NOT NULL DEFAULT '',
  amount numeric(18,4) NOT NULL CHECK (amount > 0),
  reference_number text,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'CONFIRMED', 'REJECTED', 'EXPIRED')),
  sale_id uuid REFERENCES sales(id) ON DELETE SET NULL,
  online_order_id uuid REFERENCES online_orders(id) ON DELETE SET NULL,
  sms_raw_text text,
  receipt_image text,
  notes text,
  verified_at timestamptz,
  verified_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wallet_transfers_status ON wallet_transfers(status, merchant_phone);
CREATE INDEX IF NOT EXISTS idx_wallet_transfers_ref ON wallet_transfers(reference_number);
CREATE INDEX IF NOT EXISTS idx_wallet_transfers_sender ON wallet_transfers(sender_phone);
CREATE INDEX IF NOT EXISTS idx_wallet_transfers_sale ON wallet_transfers(sale_id);
CREATE INDEX IF NOT EXISTS idx_wallet_transfers_online ON wallet_transfers(online_order_id);

CREATE TABLE IF NOT EXISTS received_sms_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL DEFAULT '01000000000',
  sender text NOT NULL DEFAULT 'Vodafone',
  body text NOT NULL,
  extracted_amount numeric(18,4),
  extracted_sender_phone text,
  extracted_reference text,
  matched_transfer_id uuid REFERENCES wallet_transfers(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_received_sms_alerts_ref ON received_sms_alerts(extracted_reference);
CREATE INDEX IF NOT EXISTS idx_received_sms_alerts_matched ON received_sms_alerts(matched_transfer_id);
