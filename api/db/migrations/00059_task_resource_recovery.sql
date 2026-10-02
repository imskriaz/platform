-- +migrate Up
-- Claims, rather than caught errors alone, consume attempts. Account for the
-- in-flight/successful attempt from the previous ledger convention at cutover.
UPDATE background_tasks SET attempt_count = LEAST(20, attempt_count + 1)
WHERE status IN ('running', 'completed');

CREATE INDEX background_tasks_capacity_idx ON background_tasks (queue_key, status, id);
CREATE INDEX background_tasks_retention_idx ON background_tasks (queue_key, updated_at, id)
WHERE status IN ('completed', 'failed');

-- Producers remain write-only under forced RLS. This trigger exposes only an
-- admission decision, never queue payloads. All insert/retry paths share the
-- same per-queue transaction lock and fail closed without validated limits.
CREATE FUNCTION enforce_background_task_capacity()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
DECLARE
  active_limit INTEGER;
  stored_limit INTEGER;
  previous_worker TEXT;
  observed INTEGER;
BEGIN
  IF TG_OP = 'UPDATE' AND (OLD.status IN ('pending', 'running') OR NEW.status NOT IN ('pending', 'running')) THEN
    RETURN NEW;
  END IF;
  active_limit := NULLIF(current_setting('app.task_active_capacity', true), '')::integer;
  stored_limit := NULLIF(current_setting('app.task_stored_capacity', true), '')::integer;
  IF active_limit IS NULL OR stored_limit IS NULL OR active_limit NOT BETWEEN 1 AND 1000000
    OR stored_limit NOT BETWEEN active_limit AND 1000000 THEN
    RAISE EXCEPTION 'Task admission limits are not configured' USING ERRCODE = 'PQT02';
  END IF;
  PERFORM pg_advisory_xact_lock(59321, hashtext(NEW.queue_key));
  previous_worker := current_setting('app.task_worker', true);
  PERFORM set_config('app.task_worker', 'true', true);
  -- The unique index handles duplicates even when the queue is full. A
  -- producer can safely retry the same durable key without capacity errors.
  IF TG_OP = 'INSERT' AND NEW.deduplication_key IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.background_tasks WHERE deduplication_key = NEW.deduplication_key) THEN
    PERFORM set_config('app.task_worker', COALESCE(previous_worker, 'false'), true);
    RETURN NEW;
  END IF;
  SELECT count(*) INTO observed FROM (
    SELECT 1 FROM public.background_tasks WHERE queue_key = NEW.queue_key AND status IN ('pending', 'running') LIMIT active_limit
  ) bounded;
  IF observed >= active_limit THEN
    RAISE EXCEPTION 'Task queue active capacity reached' USING ERRCODE = 'PQT01';
  END IF;
  IF TG_OP = 'INSERT' THEN
    SELECT count(*) INTO observed FROM (
      SELECT 1 FROM public.background_tasks WHERE queue_key = NEW.queue_key LIMIT stored_limit
    ) bounded;
    IF observed >= stored_limit THEN
      RAISE EXCEPTION 'Task queue storage capacity reached' USING ERRCODE = 'PQT01';
    END IF;
  END IF;
  PERFORM set_config('app.task_worker', COALESCE(previous_worker, 'false'), true);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION enforce_background_task_capacity() FROM PUBLIC;
CREATE TRIGGER background_tasks_capacity BEFORE INSERT OR UPDATE OF status ON background_tasks
FOR EACH ROW EXECUTE FUNCTION enforce_background_task_capacity();
GRANT DELETE ON background_tasks TO app_runtime;

-- +migrate Down
REVOKE DELETE ON background_tasks FROM app_runtime;
DROP TRIGGER background_tasks_capacity ON background_tasks;
DROP FUNCTION enforce_background_task_capacity();
DROP INDEX background_tasks_retention_idx;
DROP INDEX background_tasks_capacity_idx;
UPDATE background_tasks SET attempt_count = GREATEST(0, attempt_count - 1)
WHERE status IN ('running', 'completed');
