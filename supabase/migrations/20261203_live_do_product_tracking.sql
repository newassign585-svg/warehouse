-- Migration: Live DO & Per-Product Start/End Tracking
-- Safe & backwards-compatible with existing completed loading_tasks

-- 1. Extend do_master with optional physical DO number
ALTER TABLE public.do_master
  ADD COLUMN IF NOT EXISTS physical_do_number TEXT NULL;

-- 2. Extend loading_tasks for planned -> in_progress -> completed lifecycle
ALTER TABLE public.loading_tasks
  ALTER COLUMN planned_start_time DROP NOT NULL,
  ALTER COLUMN planned_end_time DROP NOT NULL;

ALTER TABLE public.loading_tasks
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'completed'
    CHECK (status IN ('planned', 'in_progress', 'completed')),
  ADD COLUMN IF NOT EXISTS task_type TEXT NOT NULL DEFAULT 'loading'
    CHECK (task_type IN ('loading', 'unloading')),
  ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ NULL;

-- Backfill task_type for existing unloading rows
UPDATE public.loading_tasks
SET task_type = 'unloading'
WHERE description LIKE 'UNLOADING:%'
  AND task_type <> 'unloading';

-- Enforce max 1 active (in_progress) DO per bay at the DB level
CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_loading_task_per_bay
  ON public.loading_tasks (bay_number)
  WHERE status = 'in_progress' AND bay_number IS NOT NULL;

-- 2. Per-product start/end tracking table
CREATE TABLE IF NOT EXISTS public.loading_task_products (
  id BIGSERIAL PRIMARY KEY,
  loading_task_id BIGINT NOT NULL REFERENCES public.loading_tasks(id) ON DELETE CASCADE,
  product_id BIGINT NOT NULL REFERENCES public.product(id),
  planned_quantity NUMERIC NOT NULL,
  actual_quantity NUMERIC NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_progress', 'completed')),
  started_at TIMESTAMPTZ NULL,
  completed_at TIMESTAMPTZ NULL,
  started_by BIGINT NULL REFERENCES public.users(id),
  ended_by BIGINT NULL REFERENCES public.users(id),
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_loading_task_products_task
  ON public.loading_task_products (loading_task_id, sort_order);

-- Enforce max 1 active (in_progress) product at a time per DO task
CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_product_per_task
  ON public.loading_task_products (loading_task_id)
  WHERE status = 'in_progress';

-- 3. Enable Realtime for Live Bay UI
ALTER TABLE public.loading_tasks REPLICA IDENTITY FULL;
ALTER TABLE public.loading_task_products REPLICA IDENTITY FULL;
ALTER TABLE public.loaders REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'loading_tasks'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.loading_tasks;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'loading_task_products'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.loading_task_products;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'loaders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.loaders;
  END IF;
END $$;
