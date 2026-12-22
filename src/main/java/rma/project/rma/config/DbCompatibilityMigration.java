package rma.project.rma.config;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
@Slf4j
public class DbCompatibilityMigration implements ApplicationRunner {

	private final JdbcTemplate jdbcTemplate;

	@Override
	public void run(ApplicationArguments args) {
		// Keep startup resilient: attempt compatibility changes and continue if already applied.
		try {
			// The "Mining company" (COMPANY) category was removed; only cooperative and exploration remain.
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (
					    SELECT 1 FROM information_schema.columns
					    WHERE table_name = 'members' AND column_name = 'mining_category'
					  ) THEN
					    ALTER TABLE members DROP CONSTRAINT IF EXISTS members_mining_category_check;
					    UPDATE members SET mining_category = NULL WHERE mining_category = 'COMPANY';
					    ALTER TABLE members ADD CONSTRAINT members_mining_category_check
					      CHECK (mining_category IS NULL OR mining_category IN ('COOPERATIVE', 'EXPLORATION'));
					  END IF;
					END $$;
					""");
		} catch (Exception ex) {
			log.warn("Skipped members.mining_category cleanup: {}", ex.getMessage());
		}
		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (
					    SELECT 1 FROM information_schema.columns
					    WHERE table_name = 'expenses'
					      AND column_name = 'vendor_name'
					  ) THEN
					    ALTER TABLE expenses ALTER COLUMN vendor_name DROP NOT NULL;
					  END IF;
					END $$;
					""");
		} catch (Exception ex) {
			log.warn("Skipped vendor_name compatibility migration: {}", ex.getMessage());
		}
		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (
					    SELECT 1 FROM information_schema.columns
					    WHERE table_name = 'mineral_transactions'
					      AND column_name = 'reference_code'
					  ) THEN
					    ALTER TABLE mineral_transactions ALTER COLUMN reference_code DROP NOT NULL;
					  END IF;
					END $$;
					""");
		} catch (Exception ex) {
			log.warn("Skipped mineral_transactions.reference_code compatibility migration: {}", ex.getMessage());
		}
		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (
					    SELECT 1 FROM information_schema.columns
					    WHERE table_name = 'members' AND column_name = 'member_type'
					  ) AND EXISTS (
					    SELECT 1 FROM information_schema.tables
					    WHERE table_name = 'member_roles'
					  ) THEN
					    INSERT INTO member_roles (member_id, role)
					    SELECT m.id, m.member_type
					    FROM members m
					    WHERE m.member_type IS NOT NULL
					      AND NOT EXISTS (
					        SELECT 1 FROM member_roles mr
					        WHERE mr.member_id = m.id AND mr.role = m.member_type
					      );
					    ALTER TABLE members DROP COLUMN IF EXISTS member_type;
					  END IF;
					END $$;
					""");
		} catch (Exception ex) {
			log.warn("Skipped members.member_type → member_roles migration: {}", ex.getMessage());
		}
		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (
					    SELECT 1 FROM information_schema.columns
					    WHERE table_name = 'transaction_batches' AND column_name = 'batch_date'
					  ) AND NOT EXISTS (
					    SELECT 1 FROM information_schema.columns
					    WHERE table_name = 'transaction_batches' AND column_name = 'purchase_date'
					  ) THEN
					    ALTER TABLE transaction_batches RENAME COLUMN batch_date TO purchase_date;
					  ELSIF NOT EXISTS (
					    SELECT 1 FROM information_schema.columns
					    WHERE table_name = 'transaction_batches' AND column_name = 'purchase_date'
					  ) THEN
					    ALTER TABLE transaction_batches ADD COLUMN purchase_date date NOT NULL DEFAULT CURRENT_DATE;
					  END IF;
					END $$;
					""");
			log.info("transaction_batches.purchase_date column is ready");
		} catch (Exception ex) {
			log.warn("Skipped transaction_batches.purchase_date migration: {}", ex.getMessage());
		}
		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  -- Legacy "date" column (pre-rename) is unused by JPA; purchase_date is canonical.
					  IF EXISTS (
					    SELECT 1 FROM information_schema.columns
					    WHERE table_name = 'transaction_batches' AND column_name = 'date'
					  ) AND EXISTS (
					    SELECT 1 FROM information_schema.columns
					    WHERE table_name = 'transaction_batches' AND column_name = 'purchase_date'
					  ) THEN
					    UPDATE transaction_batches
					    SET purchase_date = date
					    WHERE purchase_date IS NULL AND date IS NOT NULL;
					    ALTER TABLE transaction_batches DROP COLUMN date;
					  ELSIF EXISTS (
					    SELECT 1 FROM information_schema.columns
					    WHERE table_name = 'transaction_batches' AND column_name = 'date'
					  ) AND NOT EXISTS (
					    SELECT 1 FROM information_schema.columns
					    WHERE table_name = 'transaction_batches' AND column_name = 'purchase_date'
					  ) THEN
					    ALTER TABLE transaction_batches RENAME COLUMN date TO purchase_date;
					  END IF;
					END $$;
					""");
			log.info("transaction_batches legacy date column reconciled");
		} catch (Exception ex) {
			log.warn("Skipped transaction_batches.date column migration: {}", ex.getMessage());
		}
		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (
					    SELECT 1 FROM information_schema.tables
					    WHERE table_name = 'users'
					  ) THEN
					    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
					    ALTER TABLE users ADD CONSTRAINT users_role_check
					      CHECK (role IN ('ADMIN', 'STAFF', 'FINANCE', 'EXSEC', 'CHAIRMAN', 'MTRADER', 'MCOMPANY', 'OPMGR'));

					    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_status_check;
					    ALTER TABLE users ADD CONSTRAINT users_status_check
					      CHECK (status IN ('ACTIVE', 'INACTIVE', 'PENDING_APPROVAL', 'REJECTED'));
					  END IF;
					END $$;
					""");
			log.info("users role/status check constraints are up to date");
		} catch (Exception ex) {
			log.warn("Skipped users role/status constraint migration: {}", ex.getMessage());
		}
		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'expenses') THEN
					    ALTER TABLE expenses ADD COLUMN IF NOT EXISTS chairman_approver_id bigint;
					    ALTER TABLE expenses ADD COLUMN IF NOT EXISTS chairman_approved_at timestamptz;
					  END IF;
					END $$;
					""");
			log.info("expense chairman approval columns are ready");
		} catch (Exception ex) {
			log.warn("Skipped expense chairman approval migration: {}", ex.getMessage());
		}
		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (
					    SELECT 1 FROM information_schema.columns
					    WHERE table_name = 'expenses' AND column_name = 'currency'
					  ) THEN
					    UPDATE expenses SET currency = 'RWF' WHERE currency IS DISTINCT FROM 'RWF';
					  END IF;
					END $$;
					""");
			log.info("expenses.currency normalized to RWF");
		} catch (Exception ex) {
			log.warn("Skipped expenses.currency migration: {}", ex.getMessage());
		}
		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF NOT EXISTS (
					    SELECT 1 FROM information_schema.columns
					    WHERE table_name = 'mineral_transactions' AND column_name = 'sale_type'
					  ) THEN
					    ALTER TABLE mineral_transactions
					      ADD COLUMN sale_type varchar(20) NOT NULL DEFAULT 'PRIMARY';
					  END IF;
					  UPDATE mineral_transactions
					    SET sale_type = 'PRIMARY'
					    WHERE sale_type IS NULL OR sale_type = '';
					END $$;
					""");
			log.info("mineral_transactions.sale_type column is ready");
		} catch (Exception ex) {
			log.warn("Skipped mineral_transactions.sale_type migration: {}", ex.getMessage());
		}
		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'members') THEN
					    ALTER TABLE members ADD COLUMN IF NOT EXISTS mine_manager_phone varchar(50);
					    ALTER TABLE members ADD COLUMN IF NOT EXISTS mine_engineer_phone varchar(50);
					    ALTER TABLE members ADD COLUMN IF NOT EXISTS environmentalist_phone varchar(50);
					    ALTER TABLE members ADD COLUMN IF NOT EXISTS geologist_phone varchar(50);
					    ALTER TABLE members ADD COLUMN IF NOT EXISTS operations_manager varchar(150);
					    ALTER TABLE members ADD COLUMN IF NOT EXISTS operations_manager_contact varchar(50);
					    ALTER TABLE members ADD COLUMN IF NOT EXISTS chief_finance_officer varchar(150);
					    ALTER TABLE members ADD COLUMN IF NOT EXISTS chief_finance_officer_contact varchar(50);
					  END IF;
					END $$;
					""");
			log.info("members role-specific personnel columns are ready");
		} catch (Exception ex) {
			log.warn("Skipped members personnel columns migration: {}", ex.getMessage());
		}
		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'employees') THEN
					    CREATE TABLE employees (
					      id bigserial PRIMARY KEY,
					      full_name varchar(150) NOT NULL,
					      job_title varchar(100),
					      default_salary numeric(19, 2),
					      active boolean NOT NULL DEFAULT true,
					      created_at timestamptz NOT NULL DEFAULT now(),
					      updated_at timestamptz NOT NULL DEFAULT now()
					    );
					  END IF;
					  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'expense_items') THEN
					    CREATE TABLE expense_items (
					      id bigserial PRIMARY KEY,
					      expense_id bigint NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
					      label varchar(200) NOT NULL,
					      amount numeric(19, 2) NOT NULL,
					      employee_id bigint REFERENCES employees(id),
					      line_order int NOT NULL DEFAULT 0
					    );
					  END IF;
					END $$;
					""");
			jdbcTemplate.execute(
					"""
					INSERT INTO expense_items (expense_id, label, amount, line_order)
					SELECT e.id,
					       COALESCE(NULLIF(TRIM(e.description), ''), e.category::text),
					       e.amount,
					       0
					FROM expenses e
					WHERE NOT EXISTS (SELECT 1 FROM expense_items ei WHERE ei.expense_id = e.id)
					""");
			log.info("expense_items and employees tables are ready");
		} catch (Exception ex) {
			log.warn("Skipped expense_items/employees migration: {}", ex.getMessage());
		}
		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'invoices') THEN
					    CREATE TABLE invoices (
					      id bigserial PRIMARY KEY,
					      invoice_reference varchar(64) NOT NULL UNIQUE,
					      trader_id bigint NOT NULL REFERENCES members(id),
					      billing_month varchar(7) NOT NULL,
					      status varchar(20) NOT NULL,
					      amount_due numeric(19, 2) NOT NULL,
					      amount_paid numeric(19, 2) NOT NULL DEFAULT 0,
					      currency varchar(3) NOT NULL DEFAULT 'RWF',
					      transaction_count int NOT NULL DEFAULT 0,
					      issued_at timestamptz NOT NULL,
					      issued_by_id bigint NOT NULL REFERENCES users(id),
					      due_date date NOT NULL,
					      paid_at timestamptz,
					      notes varchar(500),
					      created_at timestamptz NOT NULL DEFAULT now(),
					      updated_at timestamptz NOT NULL DEFAULT now(),
					      CONSTRAINT uk_invoices_trader_month UNIQUE (trader_id, billing_month)
					    );
					  END IF;
					  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'invoice_line_items') THEN
					    CREATE TABLE invoice_line_items (
					      id bigserial PRIMARY KEY,
					      invoice_id bigint NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
					      transaction_id bigint,
					      transaction_date date NOT NULL,
					      mining_company varchar(200) NOT NULL,
					      mineral_name varchar(100) NOT NULL,
					      quantity_kg numeric(19, 4) NOT NULL,
					      unit_price_rwf numeric(19, 4) NOT NULL,
					      total_amount_rwf numeric(19, 2) NOT NULL,
					      transaction_status varchar(20) NOT NULL,
					      line_order int NOT NULL DEFAULT 0
					    );
					  END IF;
					  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'invoice_payments') THEN
					    CREATE TABLE invoice_payments (
					      id bigserial PRIMARY KEY,
					      invoice_id bigint NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
					      amount numeric(19, 2) NOT NULL,
					      payment_date date NOT NULL,
					      payment_method varchar(50),
					      reference_number varchar(100),
					      notes varchar(500),
					      recorded_by_id bigint NOT NULL REFERENCES users(id),
					      created_at timestamptz NOT NULL DEFAULT now()
					    );
					  END IF;
					END $$;
					""");
			log.info("invoice tracking tables are ready");
		} catch (Exception ex) {
			log.warn("Skipped invoice tables migration: {}", ex.getMessage());
		}
		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'invoice_payments') THEN
					    IF NOT EXISTS (
					      SELECT 1 FROM information_schema.columns
					      WHERE table_name = 'invoice_payments' AND column_name = 'status'
					    ) THEN
					      ALTER TABLE invoice_payments ADD COLUMN status varchar(24) NOT NULL DEFAULT 'CONFIRMED';
					    END IF;
					    IF NOT EXISTS (
					      SELECT 1 FROM information_schema.columns
					      WHERE table_name = 'invoice_payments' AND column_name = 'verified_by_id'
					    ) THEN
					      ALTER TABLE invoice_payments ADD COLUMN verified_by_id bigint REFERENCES users(id);
					    END IF;
					    IF NOT EXISTS (
					      SELECT 1 FROM information_schema.columns
					      WHERE table_name = 'invoice_payments' AND column_name = 'verified_at'
					    ) THEN
					      ALTER TABLE invoice_payments ADD COLUMN verified_at timestamptz;
					    END IF;
					    IF NOT EXISTS (
					      SELECT 1 FROM information_schema.columns
					      WHERE table_name = 'invoice_payments' AND column_name = 'rejection_reason'
					    ) THEN
					      ALTER TABLE invoice_payments ADD COLUMN rejection_reason varchar(500);
					    END IF;
					    UPDATE invoice_payments SET status = 'CONFIRMED' WHERE status IS NULL;
					  END IF;
					END $$;
					""");
			log.info("invoice payment verification columns are ready");
		} catch (Exception ex) {
			log.warn("Skipped invoice payment verification migration: {}", ex.getMessage());
		}
		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'petty_cash_wallets') THEN
					    CREATE TABLE petty_cash_wallets (
					      id bigserial PRIMARY KEY,
					      name varchar(120) NOT NULL,
					      balance numeric(19, 2) NOT NULL DEFAULT 0,
					      currency varchar(3) NOT NULL DEFAULT 'RWF',
					      active boolean NOT NULL DEFAULT true,
					      created_at timestamptz NOT NULL DEFAULT now(),
					      updated_at timestamptz NOT NULL DEFAULT now()
					    );
					    INSERT INTO petty_cash_wallets (name, balance, currency, active)
					    VALUES ('Office petty cash', 0, 'RWF', true);
					  END IF;
					  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'petty_cash_ledger_entries') THEN
					    CREATE TABLE petty_cash_ledger_entries (
					      id bigserial PRIMARY KEY,
					      wallet_id bigint NOT NULL REFERENCES petty_cash_wallets(id),
					      entry_type varchar(20) NOT NULL,
					      amount numeric(19, 2) NOT NULL,
					      balance_after numeric(19, 2) NOT NULL,
					      expense_id bigint REFERENCES expenses(id),
					      description varchar(500),
					      created_by_id bigint NOT NULL REFERENCES users(id),
					      created_at timestamptz NOT NULL DEFAULT now()
					    );
					  END IF;
					  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'expenses') THEN
					    ALTER TABLE expenses ADD COLUMN IF NOT EXISTS paid_by_id bigint REFERENCES users(id);
					  END IF;
					END $$;
					""");
			log.info("petty cash wallet and ledger tables are ready");
		} catch (Exception ex) {
			log.warn("Skipped petty cash tables migration: {}", ex.getMessage());
		}

		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'petty_cash_ledger_entries') THEN
					    ALTER TABLE petty_cash_ledger_entries ADD COLUMN IF NOT EXISTS spending_date date;
					    ALTER TABLE petty_cash_ledger_entries ADD COLUMN IF NOT EXISTS category varchar(30);
					  END IF;
					  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'petty_cash_spending_items') THEN
					    CREATE TABLE petty_cash_spending_items (
					      id bigserial PRIMARY KEY,
					      ledger_entry_id bigint NOT NULL REFERENCES petty_cash_ledger_entries(id) ON DELETE CASCADE,
					      label varchar(200) NOT NULL,
					      amount numeric(19, 2) NOT NULL,
					      line_order integer NOT NULL DEFAULT 0
					    );
					  END IF;
					END $$;
					""");
			log.info("petty cash direct spending tables are ready");
		} catch (Exception ex) {
			log.warn("Skipped petty cash spending migration: {}", ex.getMessage());
		}

		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'petty_cash_ledger_entries') THEN
					    ALTER TABLE petty_cash_ledger_entries ADD COLUMN IF NOT EXISTS mtn_charges numeric(19, 2) NOT NULL DEFAULT 0;
					  END IF;
					END $$;
					""");
			log.info("petty cash MTN charges column is ready");
		} catch (Exception ex) {
			log.warn("Skipped petty cash MTN charges migration: {}", ex.getMessage());
		}

		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'petty_cash_ledger_entries') THEN
					    ALTER TABLE petty_cash_ledger_entries ADD COLUMN IF NOT EXISTS paid_to varchar(200);
					    ALTER TABLE petty_cash_ledger_entries ADD COLUMN IF NOT EXISTS momo_code varchar(64);
					  END IF;
					END $$;
					""");
			log.info("petty cash payee columns are ready");
		} catch (Exception ex) {
			log.warn("Skipped petty cash payee columns migration: {}", ex.getMessage());
		}

		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'expenses') THEN
					    ALTER TABLE expenses ADD COLUMN IF NOT EXISTS attachment_file_name varchar(255);
					    ALTER TABLE expenses ADD COLUMN IF NOT EXISTS attachment_content_type varchar(100);
					    ALTER TABLE expenses ADD COLUMN IF NOT EXISTS attachment_data bytea;
					  END IF;
					END $$;
					""");
			log.info("expense attachment columns are ready");
		} catch (Exception ex) {
			log.warn("Skipped expense attachment migration: {}", ex.getMessage());
		}

		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'expenses') THEN
					    ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_category_check;
					    ALTER TABLE expenses ADD CONSTRAINT expenses_category_check CHECK (
					      category IN (
					        'TRANSPORT',
					        'OFFICE_SUPPLIES',
					        'INTERNET',
					        'UTILITIES',
					        'MAINTENANCE',
					        'SALARY',
					        'PETTY_CASH',
					        'OTHER'
					      )
					    );
					  END IF;
					END $$;
					""");
			log.info("expenses.category check constraint includes PETTY_CASH");
		} catch (Exception ex) {
			log.warn("Skipped expenses category check migration: {}", ex.getMessage());
		}

		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'expenses') THEN
					    ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_category_check;
					    ALTER TABLE expenses ADD CONSTRAINT expenses_category_check CHECK (
					      category IN (
					        'TRANSPORT',
					        'OFFICE_SUPPLIES',
					        'INTERNET',
					        'UTILITIES',
					        'MAINTENANCE',
					        'SALARY',
					        'PETTY_CASH',
					        'FUND',
					        'OTHER'
					      )
					    );
					  END IF;
					END $$;
					""");
			log.info("expenses.category check constraint includes FUND");
		} catch (Exception ex) {
			log.warn("Skipped expenses FUND category migration: {}", ex.getMessage());
		}

		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'users') THEN
					    ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;
					  END IF;
					END $$;
					""");
			log.info("users.must_change_password column is ready");
		} catch (Exception ex) {
			log.warn("Skipped users must_change_password migration: {}", ex.getMessage());
		}

		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'users') THEN
					    ALTER TABLE users ADD COLUMN IF NOT EXISTS staff_function varchar(32);
					    ALTER TABLE users ADD COLUMN IF NOT EXISTS assigned_province varchar(100);
					    ALTER TABLE users ADD COLUMN IF NOT EXISTS assigned_district varchar(100);
					  END IF;
					END $$;
					""");
			log.info("users staff assignment columns are ready");
		} catch (Exception ex) {
			log.warn("Skipped users staff assignment migration: {}", ex.getMessage());
		}

		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'members') THEN
					    ALTER TABLE members ADD COLUMN IF NOT EXISTS province varchar(100);
					    ALTER TABLE members ADD COLUMN IF NOT EXISTS sector varchar(100);
					    ALTER TABLE members ADD COLUMN IF NOT EXISTS cell varchar(100);
					    ALTER TABLE members ADD COLUMN IF NOT EXISTS village varchar(100);
					  END IF;
					END $$;
					""");
			log.info("members location columns are ready");
		} catch (Exception ex) {
			log.warn("Skipped members location columns migration: {}", ex.getMessage());
		}

		try {
			jdbcTemplate.execute(
					"""
					DO $$
					DECLARE
					  fk_name text;
					BEGIN
					  IF EXISTS (
					    SELECT 1 FROM information_schema.tables WHERE table_name = 'mineral_transactions'
					  ) AND EXISTS (
					    SELECT 1 FROM information_schema.tables WHERE table_name = 'minerals'
					  ) THEN
					    SELECT tc.constraint_name INTO fk_name
					    FROM information_schema.table_constraints tc
					    JOIN information_schema.key_column_usage kcu
					      ON tc.constraint_name = kcu.constraint_name
					      AND tc.table_schema = kcu.table_schema
					    WHERE tc.table_schema = current_schema()
					      AND tc.table_name = 'mineral_transactions'
					      AND tc.constraint_type = 'FOREIGN KEY'
					      AND kcu.column_name = 'mineral_id'
					    LIMIT 1;

					    IF fk_name IS NOT NULL THEN
					      EXECUTE format(
					        'ALTER TABLE mineral_transactions DROP CONSTRAINT %I',
					        fk_name
					      );
					    END IF;

					    IF NOT EXISTS (
					      SELECT 1
					      FROM information_schema.table_constraints
					      WHERE table_schema = current_schema()
					        AND table_name = 'mineral_transactions'
					        AND constraint_name = 'fk_mineral_transactions_mineral'
					    ) THEN
					      ALTER TABLE mineral_transactions
					        ADD CONSTRAINT fk_mineral_transactions_mineral
					        FOREIGN KEY (mineral_id) REFERENCES minerals(id) ON DELETE CASCADE;
					    END IF;
					  END IF;
					END $$;
					""");
			log.info("mineral_transactions.mineral_id ON DELETE CASCADE is ready");
		} catch (Exception ex) {
			log.warn("Skipped mineral_transactions mineral FK cascade migration: {}", ex.getMessage());
		}

		try {
			jdbcTemplate.execute(
					"""
					DO $$
					DECLARE
					  fk_name text;
					BEGIN
					  IF EXISTS (
					    SELECT 1 FROM information_schema.tables WHERE table_name = 'transaction_batches'
					  ) AND EXISTS (
					    SELECT 1 FROM information_schema.tables WHERE table_name = 'users'
					  ) THEN
					    IF EXISTS (
					      SELECT 1 FROM information_schema.columns
					      WHERE table_schema = current_schema()
					        AND table_name = 'transaction_batches'
					        AND column_name = 'recorded_by'
					    ) AND NOT EXISTS (
					      SELECT 1 FROM information_schema.columns
					      WHERE table_schema = current_schema()
					        AND table_name = 'transaction_batches'
					        AND column_name = 'recorded_by_id'
					    ) THEN
					      SELECT tc.constraint_name INTO fk_name
					      FROM information_schema.table_constraints tc
					      JOIN information_schema.key_column_usage kcu
					        ON tc.constraint_name = kcu.constraint_name
					        AND tc.table_schema = kcu.table_schema
					      WHERE tc.table_schema = current_schema()
					        AND tc.table_name = 'transaction_batches'
					        AND tc.constraint_type = 'FOREIGN KEY'
					        AND kcu.column_name = 'recorded_by'
					      LIMIT 1;

					      IF fk_name IS NOT NULL THEN
					        EXECUTE format(
					          'ALTER TABLE transaction_batches DROP CONSTRAINT %I',
					          fk_name
					        );
					      END IF;

					      UPDATE transaction_batches SET recorded_by = NULL WHERE recorded_by IS NOT NULL;
					      ALTER TABLE transaction_batches RENAME COLUMN recorded_by TO recorded_by_id;
					    END IF;

					    SELECT tc.constraint_name INTO fk_name
					    FROM information_schema.table_constraints tc
					    JOIN information_schema.key_column_usage kcu
					      ON tc.constraint_name = kcu.constraint_name
					      AND tc.table_schema = kcu.table_schema
					    WHERE tc.table_schema = current_schema()
					      AND tc.table_name = 'transaction_batches'
					      AND tc.constraint_type = 'FOREIGN KEY'
					      AND kcu.column_name = 'recorded_by_id'
					      AND tc.constraint_name <> 'fk_transaction_batches_recorded_by'
					    LIMIT 1;

					    IF fk_name IS NOT NULL THEN
					      EXECUTE format(
					        'ALTER TABLE transaction_batches DROP CONSTRAINT %I',
					        fk_name
					      );
					      UPDATE transaction_batches tb
					      SET recorded_by_id = NULL
					      WHERE recorded_by_id IS NOT NULL
					        AND NOT EXISTS (
					          SELECT 1 FROM users u WHERE u.id = tb.recorded_by_id
					        );
					    END IF;

					    IF NOT EXISTS (
					      SELECT 1
					      FROM information_schema.table_constraints
					      WHERE table_schema = current_schema()
					        AND table_name = 'transaction_batches'
					        AND constraint_name = 'fk_transaction_batches_recorded_by'
					    ) THEN
					      ALTER TABLE transaction_batches
					        ADD CONSTRAINT fk_transaction_batches_recorded_by
					        FOREIGN KEY (recorded_by_id) REFERENCES users(id);
					    END IF;
					  END IF;
					END $$;
					""");
			log.info("transaction_batches.recorded_by_id user FK is ready");
		} catch (Exception ex) {
			log.warn("Skipped transaction_batches recorded_by migration: {}", ex.getMessage());
		}

		try {
			jdbcTemplate.execute(
					"""
					DO $$
					DECLARE
					  fk_name text;
					BEGIN
					  IF EXISTS (
					    SELECT 1 FROM information_schema.tables WHERE table_name = 'petty_cash_ledger_entries'
					  ) AND EXISTS (
					    SELECT 1 FROM information_schema.tables WHERE table_name = 'expenses'
					  ) THEN
					    SELECT tc.constraint_name INTO fk_name
					    FROM information_schema.table_constraints tc
					    JOIN information_schema.key_column_usage kcu
					      ON tc.constraint_name = kcu.constraint_name
					      AND tc.table_schema = kcu.table_schema
					    WHERE tc.table_schema = current_schema()
					      AND tc.table_name = 'petty_cash_ledger_entries'
					      AND tc.constraint_type = 'FOREIGN KEY'
					      AND kcu.column_name = 'expense_id'
					    LIMIT 1;

					    IF fk_name IS NOT NULL AND fk_name <> 'fk_petty_cash_ledger_entries_expense' THEN
					      EXECUTE format(
					        'ALTER TABLE petty_cash_ledger_entries DROP CONSTRAINT %I',
					        fk_name
					      );
					    END IF;

					    IF EXISTS (
					      SELECT 1
					      FROM information_schema.table_constraints
					      WHERE table_schema = current_schema()
					        AND table_name = 'petty_cash_ledger_entries'
					        AND constraint_name = 'fk_petty_cash_ledger_entries_expense'
					    ) THEN
					      ALTER TABLE petty_cash_ledger_entries
					        DROP CONSTRAINT fk_petty_cash_ledger_entries_expense;
					    END IF;

					    IF NOT EXISTS (
					      SELECT 1
					      FROM information_schema.table_constraints
					      WHERE table_schema = current_schema()
					        AND table_name = 'petty_cash_ledger_entries'
					        AND constraint_name = 'fk_petty_cash_ledger_entries_expense'
					    ) THEN
					      ALTER TABLE petty_cash_ledger_entries
					        ADD CONSTRAINT fk_petty_cash_ledger_entries_expense
					        FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE SET NULL;
					    END IF;
					  END IF;
					END $$;
					""");
			log.info("petty_cash_ledger_entries.expense_id ON DELETE SET NULL is ready");
		} catch (Exception ex) {
			log.warn("Skipped petty_cash_ledger_entries expense FK migration: {}", ex.getMessage());
		}

		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'expense_items') THEN
					    ALTER TABLE expense_items ADD COLUMN IF NOT EXISTS communication_amount numeric(19, 2) NOT NULL DEFAULT 0;
					  END IF;
					END $$;
					""");
			log.info("salary communication amount column is ready");
		} catch (Exception ex) {
			log.warn("Skipped salary communication amount migration: {}", ex.getMessage());
		}

		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'expense_items') THEN
					    ALTER TABLE expense_items ADD COLUMN IF NOT EXISTS transport_amount numeric(19, 2) NOT NULL DEFAULT 0;
					  END IF;
					END $$;
					""");
			log.info("salary transport amount column is ready");
		} catch (Exception ex) {
			log.warn("Skipped salary transport amount migration: {}", ex.getMessage());
		}

		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'employees') THEN
					    ALTER TABLE employees ADD COLUMN IF NOT EXISTS default_transport numeric(19, 2);
					    ALTER TABLE employees ADD COLUMN IF NOT EXISTS default_communication numeric(19, 2);
					  END IF;
					END $$;
					""");
			log.info("employee transport and communication columns are ready");
		} catch (Exception ex) {
			log.warn("Skipped employee transport/communication migration: {}", ex.getMessage());
		}

		try {
			jdbcTemplate.execute(
					"""
					DO $$
					BEGIN
					  IF NOT EXISTS (
					    SELECT 1 FROM information_schema.tables WHERE table_name = 'trader_monthly_contribution_fees'
					  ) THEN
					    CREATE TABLE trader_monthly_contribution_fees (
					      id bigserial PRIMARY KEY,
					      trader_id bigint NOT NULL REFERENCES members(id),
					      billing_month varchar(7) NOT NULL,
					      status varchar(20) NOT NULL,
					      amount_due numeric(19, 2) NOT NULL,
					      amount_paid numeric(19, 2) NOT NULL DEFAULT 0,
					      currency varchar(3) NOT NULL DEFAULT 'RWF',
					      payment_date date,
					      payment_method varchar(50),
					      reference_number varchar(100),
					      notes varchar(500),
					      paid_at timestamptz,
					      recorded_by_id bigint REFERENCES users(id),
					      created_at timestamptz NOT NULL DEFAULT now(),
					      updated_at timestamptz NOT NULL DEFAULT now(),
					      CONSTRAINT uk_trader_monthly_contribution_trader_month UNIQUE (trader_id, billing_month)
					    );
					  END IF;
					END $$;
					""");
			log.info("trader monthly contribution fee table is ready");
		} catch (Exception ex) {
			log.warn("Skipped trader monthly contribution fee migration: {}", ex.getMessage());
		}
	}
}
