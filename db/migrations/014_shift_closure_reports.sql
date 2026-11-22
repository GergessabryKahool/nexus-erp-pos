CREATE TABLE shift_closure_reports (
  shift_id uuid PRIMARY KEY REFERENCES shifts(id) ON DELETE RESTRICT,
  report jsonb NOT NULL CHECK (jsonb_typeof(report) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);
