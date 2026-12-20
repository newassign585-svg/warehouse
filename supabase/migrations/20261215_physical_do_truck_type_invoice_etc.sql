-- ============================================================================
-- Migration: Physical DO UI, Truck Type, Invoice Sign-off, Linked Unloading,
--            and Product ETC / Delay Reason
-- Run once in Supabase SQL Editor. Idempotent.
-- ============================================================================

-- 1. loading_tasks additions
ALTER TABLE public.loading_tasks
  ADD COLUMN IF NOT EXISTS truck_type text,
  ADD COLUMN IF NOT EXISTS invoice_signed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS invoice_signed_at timestamptz,
  ADD COLUMN IF NOT EXISTS invoice_signed_by integer REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS unload_reason text,
  ADD COLUMN IF NOT EXISTS source_task_id integer REFERENCES public.loading_tasks(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_loading_tasks_source_task_id
  ON public.loading_tasks (source_task_id)
  WHERE source_task_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_loading_tasks_invoice_signed
  ON public.loading_tasks (invoice_signed, status, task_type);

-- 2. loading_task_products additions (ETC & Delay Reason)
ALTER TABLE public.loading_task_products
  ADD COLUMN IF NOT EXISTS etc_minutes numeric(10, 2),
  ADD COLUMN IF NOT EXISTS delay_reason text;

-- 3. Backfill historical completed loading tasks as invoice-signed
--    so existing historical Dispatched stats remain intact.
UPDATE public.loading_tasks
SET
  invoice_signed = true,
  invoice_signed_at = COALESCE(completed_at, created_at, now())
WHERE status = 'completed'
  AND COALESCE(task_type, 'loading') = 'loading'
  AND invoice_signed = false;
