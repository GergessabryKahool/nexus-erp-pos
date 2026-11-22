CREATE TABLE operation_requests (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  request_key uuid NOT NULL,
  operation text NOT NULL,
  request_hash text NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, request_key)
);

CREATE TABLE hr_applicants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  name text NOT NULL,
  email text,
  phone text,
  position text NOT NULL,
  status text NOT NULL DEFAULT 'APPLIED' CHECK (status IN ('APPLIED','SCREENING','INTERVIEW','HIRED','REJECTED')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE hr_interviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id uuid NOT NULL REFERENCES hr_applicants(id) ON DELETE RESTRICT,
  scheduled_at timestamptz NOT NULL,
  interviewer text NOT NULL,
  status text NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED','COMPLETED','CANCELLED')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE hr_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  title text NOT NULL,
  due_date date NOT NULL,
  progress numeric(5,2) NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE hr_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  review_date date NOT NULL,
  score numeric(4,2) NOT NULL CHECK (score BETWEEN 0 AND 5),
  notes text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE hr_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  contract_number text NOT NULL UNIQUE,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on >= starts_on)
);
ALTER TABLE reservations ADD COLUMN ends_at timestamptz;
UPDATE reservations SET ends_at=reserved_at+interval '2 hours' WHERE ends_at IS NULL;
ALTER TABLE reservations ALTER COLUMN ends_at SET NOT NULL;
ALTER TABLE reservations ADD CONSTRAINT reservation_window CHECK (ends_at>reserved_at);
