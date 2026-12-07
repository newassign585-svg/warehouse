-- Migration: DO Hold, Shift Transfer, Partial Product Runs, Team Sessions & Full Lifecycle Events
-- Backwards-compatible with existing completed DOs & legacy tasks

-- 1. Extend loading_tasks.status CHECK constraint to allow 'on_hold'
DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'loading_tasks'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.loading_tasks DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE public.loading_tasks
  ADD CONSTRAINT loading_tasks_status_check
    CHECK (status IN ('planned', 'in_progress', 'on_hold', 'completed'));

-- 2. Add Hold & Handover tracking columns on loading_tasks
ALTER TABLE public.loading_tasks
  ADD COLUMN IF NOT EXISTS hold_reason TEXT NULL,
  ADD COLUMN IF NOT EXISTS held_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS held_by BIGINT NULL REFERENCES public.users(id),
  ADD COLUMN IF NOT EXISTS handover_pending BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS transferred_from_id BIGINT NULL REFERENCES public.users(id),
  ADD COLUMN IF NOT EXISTS transferred_at TIMESTAMPTZ NULL;

-- Note: uniq_active_loading_task_per_bay only indexes WHERE status = 'in_progress',
-- so moving a task to 'on_hold' automatically frees the bay for other DOs.

-- 3. Extend loading_task_products.status CHECK constraint to allow 'partial'
DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'loading_task_products'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.loading_task_products DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE public.loading_task_products
  ADD CONSTRAINT loading_task_products_status_check
    CHECK (status IN ('pending', 'in_progress', 'partial', 'completed'));

-- 4. Team Sessions (preserves every supervisor + loader + BOPT team snapshot across holds & transfers)
CREATE TABLE IF NOT EXISTS public.loading_task_team_sessions (
  id BIGSERIAL PRIMARY KEY,
  loading_task_id BIGINT NOT NULL REFERENCES public.loading_tasks(id) ON DELETE CASCADE,
  supervisor_id BIGINT NOT NULL REFERENCES public.users(id),
  bay_number TEXT NULL,
  session_type TEXT NOT NULL DEFAULT 'initial'
    CHECK (session_type IN ('initial', 'transfer_resume', 'hold_resume')),
  loader_ids BIGINT[] NOT NULL DEFAULT '{}',
  loader_names TEXT[] NOT NULL DEFAULT '{}',
  bopt_ids BIGINT[] NOT NULL DEFAULT '{}',
  bopt_names TEXT[] NOT NULL DEFAULT '{}',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ NULL,
  end_reason TEXT NULL
    CHECK (end_reason IS NULL OR end_reason IN ('completed', 'handover', 'hold')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ltts_task
  ON public.loading_task_team_sessions (loading_task_id, started_at);

CREATE INDEX IF NOT EXISTS idx_ltts_supervisor
  ON public.loading_task_team_sessions (supervisor_id, started_at);

-- 5. Product Runs (each start -> partial/complete stop segment, attributed per supervisor & shift date)
CREATE TABLE IF NOT EXISTS public.loading_task_product_runs (
  id BIGSERIAL PRIMARY KEY,
  loading_task_id BIGINT NOT NULL REFERENCES public.loading_tasks(id) ON DELETE CASCADE,
  loading_task_product_id BIGINT NOT NULL REFERENCES public.loading_task_products(id) ON DELETE CASCADE,
  product_id BIGINT NOT NULL REFERENCES public.product(id),
  supervisor_id BIGINT NOT NULL REFERENCES public.users(id),
  team_session_id BIGINT NULL REFERENCES public.loading_task_team_sessions(id) ON DELETE SET NULL,
  bay_number TEXT NULL,
  operational_date DATE NULL,
  quantity_loaded NUMERIC NOT NULL DEFAULT 0 CHECK (quantity_loaded >= 0),
  status TEXT NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'closed')),
  end_reason TEXT NULL
    CHECK (end_reason IS NULL OR end_reason IN ('completed', 'handover', 'hold')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ltpr_task
  ON public.loading_task_product_runs (loading_task_id, started_at);

CREATE INDEX IF NOT EXISTS idx_ltpr_product
  ON public.loading_task_product_runs (loading_task_product_id, started_at);

CREATE INDEX IF NOT EXISTS idx_ltpr_supervisor_date
  ON public.loading_task_product_runs (supervisor_id, operational_date);

-- Enforce max 1 open product run at a time per DO task
CREATE UNIQUE INDEX IF NOT EXISTS uniq_open_product_run_per_task
  ON public.loading_task_product_runs (loading_task_id)
  WHERE status = 'in_progress';

-- 6. DO Lifecycle Events (chronological timeline for Spectator Lifecycle view)
CREATE TABLE IF NOT EXISTS public.loading_task_events (
  id BIGSERIAL PRIMARY KEY,
  loading_task_id BIGINT NOT NULL REFERENCES public.loading_tasks(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'created',
      'started',
      'product_started',
      'product_partial_ended',
      'product_completed',
      'held',
      'resumed',
      'transferred',
      'bay_changed',
      'completed'
    )
  ),
  actor_id BIGINT NULL REFERENCES public.users(id),
  from_supervisor_id BIGINT NULL REFERENCES public.users(id),
  to_supervisor_id BIGINT NULL REFERENCES public.users(id),
  team_session_id BIGINT NULL REFERENCES public.loading_task_team_sessions(id) ON DELETE SET NULL,
  loading_task_product_id BIGINT NULL REFERENCES public.loading_task_products(id) ON DELETE SET NULL,
  product_id BIGINT NULL REFERENCES public.product(id),
  bay_number TEXT NULL,
  hold_reason TEXT NULL,
  quantity NUMERIC NULL,
  metadata JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lte_task_time
  ON public.loading_task_events (loading_task_id, created_at);

-- 7. Permissions & Realtime Publication (matches loading_task_products setup)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.loading_task_team_sessions,
  public.loading_task_product_runs,
  public.loading_task_events
TO anon, authenticated, service_role;

GRANT USAGE, SELECT ON SEQUENCE
  public.loading_task_team_sessions_id_seq,
  public.loading_task_product_runs_id_seq,
  public.loading_task_events_id_seq
TO anon, authenticated, service_role;

ALTER TABLE public.loading_task_team_sessions REPLICA IDENTITY FULL;
ALTER TABLE public.loading_task_product_runs REPLICA IDENTITY FULL;
ALTER TABLE public.loading_task_events REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'loading_task_team_sessions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.loading_task_team_sessions;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'loading_task_product_runs'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.loading_task_product_runs;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'loading_task_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.loading_task_events;
  END IF;
END $$;
