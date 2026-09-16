-- Review workflow columns for staff field reports.
-- Safe to re-run: each ADD is guarded by IF NOT EXISTS (PostgreSQL 9.1+ via DO blocks).

DO $$
BEGIN
  -- mining_incidents
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'mining_incidents' AND column_name = 'submission_status') THEN
    ALTER TABLE mining_incidents ADD COLUMN submission_status VARCHAR(20) NOT NULL DEFAULT 'PENDING';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'mining_incidents' AND column_name = 'reviewer_id') THEN
    ALTER TABLE mining_incidents ADD COLUMN reviewer_id BIGINT NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'mining_incidents' AND column_name = 'reviewed_at') THEN
    ALTER TABLE mining_incidents ADD COLUMN reviewed_at TIMESTAMPTZ NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'mining_incidents' AND column_name = 'rejection_reason') THEN
    ALTER TABLE mining_incidents ADD COLUMN rejection_reason VARCHAR(500) NULL;
  END IF;

  -- field_visits
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'field_visits' AND column_name = 'submission_status') THEN
    ALTER TABLE field_visits ADD COLUMN submission_status VARCHAR(20) NOT NULL DEFAULT 'PENDING';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'field_visits' AND column_name = 'reviewer_id') THEN
    ALTER TABLE field_visits ADD COLUMN reviewer_id BIGINT NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'field_visits' AND column_name = 'reviewed_at') THEN
    ALTER TABLE field_visits ADD COLUMN reviewed_at TIMESTAMPTZ NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'field_visits' AND column_name = 'rejection_reason') THEN
    ALTER TABLE field_visits ADD COLUMN rejection_reason VARCHAR(500) NULL;
  END IF;

  -- environmental_inspections
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'environmental_inspections' AND column_name = 'submission_status') THEN
    ALTER TABLE environmental_inspections ADD COLUMN submission_status VARCHAR(20) NOT NULL DEFAULT 'PENDING';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'environmental_inspections' AND column_name = 'reviewer_id') THEN
    ALTER TABLE environmental_inspections ADD COLUMN reviewer_id BIGINT NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'environmental_inspections' AND column_name = 'reviewed_at') THEN
    ALTER TABLE environmental_inspections ADD COLUMN reviewed_at TIMESTAMPTZ NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'environmental_inspections' AND column_name = 'rejection_reason') THEN
    ALTER TABLE environmental_inspections ADD COLUMN rejection_reason VARCHAR(500) NULL;
  END IF;

  -- recovery_cases
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'recovery_cases' AND column_name = 'submission_status') THEN
    ALTER TABLE recovery_cases ADD COLUMN submission_status VARCHAR(20) NOT NULL DEFAULT 'PENDING';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'recovery_cases' AND column_name = 'reviewer_id') THEN
    ALTER TABLE recovery_cases ADD COLUMN reviewer_id BIGINT NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'recovery_cases' AND column_name = 'reviewed_at') THEN
    ALTER TABLE recovery_cases ADD COLUMN reviewed_at TIMESTAMPTZ NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'recovery_cases' AND column_name = 'rejection_reason') THEN
    ALTER TABLE recovery_cases ADD COLUMN rejection_reason VARCHAR(500) NULL;
  END IF;

  -- staff_weekly_reports
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'staff_weekly_reports' AND column_name = 'submission_status') THEN
    ALTER TABLE staff_weekly_reports ADD COLUMN submission_status VARCHAR(20) NOT NULL DEFAULT 'PENDING';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'staff_weekly_reports' AND column_name = 'reviewer_id') THEN
    ALTER TABLE staff_weekly_reports ADD COLUMN reviewer_id BIGINT NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'staff_weekly_reports' AND column_name = 'reviewed_at') THEN
    ALTER TABLE staff_weekly_reports ADD COLUMN reviewed_at TIMESTAMPTZ NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'staff_weekly_reports' AND column_name = 'rejection_reason') THEN
    ALTER TABLE staff_weekly_reports ADD COLUMN rejection_reason VARCHAR(500) NULL;
  END IF;
END $$;
