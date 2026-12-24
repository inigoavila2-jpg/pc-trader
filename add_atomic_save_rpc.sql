-- Atomic full-state save RPC + persisted state_version for optimistic concurrency.
ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS state_version integer NOT NULL DEFAULT 1;

CREATE OR REPLACE FUNCTION public.save_full_state(payload jsonb)
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
  s jsonb := COALESCE(payload->'settings', '{}'::jsonb);
  next_version integer;
BEGIN
  -- Lock and upsert app_settings, atomically bumping state_version.
  INSERT INTO public.app_settings (
    id,
    target_margin,
    business_cash,
    cash_on_hand,
    personal_cash,
    theme_mode,
    active_theme_slot,
    theme_palette_slots,
    outstanding_receivables,
    total_debt,
    net_worth_snapshots,
    hidden_categories,
    state_version
  ) VALUES (
    1,
    (s->>'target_margin')::numeric,
    (s->>'business_cash')::numeric,
    COALESCE((s->>'cash_on_hand')::numeric, 0),
    (s->>'personal_cash')::numeric,
    COALESCE(s->>'theme_mode', 'dark'),
    COALESCE((s->>'active_theme_slot')::integer, 1),
    COALESCE(s->'theme_palette_slots', '{"2":null,"3":null,"4":null,"5":null}'::jsonb),
    COALESCE((s->>'outstanding_receivables')::numeric, 0),
    COALESCE((s->>'total_debt')::numeric, 0),
    COALESCE(s->'net_worth_snapshots', '[]'::jsonb),
    COALESCE(s->'hidden_categories', '[]'::jsonb),
    1
  )
  ON CONFLICT (id) DO UPDATE SET
    target_margin = EXCLUDED.target_margin,
    business_cash = EXCLUDED.business_cash,
    cash_on_hand = EXCLUDED.cash_on_hand,
    personal_cash = EXCLUDED.personal_cash,
    theme_mode = EXCLUDED.theme_mode,
    active_theme_slot = EXCLUDED.active_theme_slot,
    theme_palette_slots = EXCLUDED.theme_palette_slots,
    outstanding_receivables = EXCLUDED.outstanding_receivables,
    total_debt = EXCLUDED.total_debt,
    net_worth_snapshots = EXCLUDED.net_worth_snapshots,
    hidden_categories = EXCLUDED.hidden_categories,
    state_version = COALESCE(public.app_settings.state_version, 1) + 1
  RETURNING state_version INTO next_version;

  -- Delete in strict reverse foreign-key order (children first, then parents, then bundles).
  DELETE FROM public.part_history WHERE true;
  DELETE FROM public.build_parts WHERE true;
  DELETE FROM public.sales WHERE true;
  DELETE FROM public.expenses WHERE true;
  DELETE FROM public.transactions WHERE true;
  DELETE FROM public.quick_notes WHERE true;
  DELETE FROM public.custom_categories WHERE true;
  DELETE FROM public.parts WHERE true;
  DELETE FROM public.builds WHERE true;
  DELETE FROM public.bundles WHERE true;

  -- Insert in forward foreign-key order. If any insert fails, Postgres rolls back the entire transaction.
  IF jsonb_array_length(COALESCE(payload->'bundles', '[]'::jsonb)) > 0 THEN
    INSERT INTO public.bundles (id, name, purchase_price, total_market, photo_url, photo_record_id, created_at)
    SELECT id, name, purchase_price, total_market, photo_url, photo_record_id, created_at
    FROM jsonb_populate_recordset(NULL::public.bundles, payload->'bundles');
  END IF;

  IF jsonb_array_length(COALESCE(payload->'parts', '[]'::jsonb)) > 0 THEN
    INSERT INTO public.parts (id, bundle_id, name, category, allocated_cost, market_value, source, status, sold_to, notes, photo_url, photo_record_id, created_at, domain)
    SELECT id, bundle_id, name, category, allocated_cost, market_value, source, status, sold_to, notes, photo_url, photo_record_id, created_at, domain
    FROM jsonb_populate_recordset(NULL::public.parts, payload->'parts');
  END IF;

  IF jsonb_array_length(COALESCE(payload->'builds', '[]'::jsonb)) > 0 THEN
    INSERT INTO public.builds (id, name, photo_url, photo_record_id, dissolved, sold, created_at)
    SELECT id, name, photo_url, photo_record_id, dissolved, sold, created_at
    FROM jsonb_populate_recordset(NULL::public.builds, payload->'builds');
  END IF;

  IF jsonb_array_length(COALESCE(payload->'build_parts', '[]'::jsonb)) > 0 THEN
    INSERT INTO public.build_parts (build_id, part_id)
    SELECT build_id, part_id
    FROM jsonb_populate_recordset(NULL::public.build_parts, payload->'build_parts');
  END IF;

  IF jsonb_array_length(COALESCE(payload->'sales', '[]'::jsonb)) > 0 THEN
    INSERT INTO public.sales (id, part_id, build_id, name, cost, sale_price, profit, buyer_name, write_off, reason, returned, return_reason, return_kind, return_cost, returned_at, sale_date, build_parts_snapshot, payment_account)
    SELECT id, part_id, build_id, name, cost, sale_price, profit, buyer_name, write_off, reason, returned, return_reason, return_kind, return_cost, returned_at, sale_date, build_parts_snapshot, payment_account
    FROM jsonb_populate_recordset(NULL::public.sales, payload->'sales');
  END IF;

  IF jsonb_array_length(COALESCE(payload->'expenses', '[]'::jsonb)) > 0 THEN
    INSERT INTO public.expenses (id, expense_type, wallet, account, amount, description, category, expense_date)
    SELECT id, expense_type, wallet, account, amount, description, category, expense_date
    FROM jsonb_populate_recordset(NULL::public.expenses, payload->'expenses');
  END IF;

  IF jsonb_array_length(COALESCE(payload->'transactions', '[]'::jsonb)) > 0 THEN
    INSERT INTO public.transactions (id, type, amount, description, wallet, account, transfer_from, transfer_to, transaction_date)
    SELECT id, type, amount, description, wallet, account, transfer_from, transfer_to, transaction_date
    FROM jsonb_populate_recordset(NULL::public.transactions, payload->'transactions');
  END IF;

  IF jsonb_array_length(COALESCE(payload->'quick_notes', '[]'::jsonb)) > 0 THEN
    INSERT INTO public.quick_notes (id, text, created_at)
    SELECT id, text, created_at
    FROM jsonb_populate_recordset(NULL::public.quick_notes, payload->'quick_notes');
  END IF;

  IF jsonb_array_length(COALESCE(payload->'custom_categories', '[]'::jsonb)) > 0 THEN
    INSERT INTO public.custom_categories (id, name, domain, created_at)
    SELECT id, name, domain, created_at
    FROM jsonb_populate_recordset(NULL::public.custom_categories, payload->'custom_categories');
  END IF;

  IF jsonb_array_length(COALESCE(payload->'part_history', '[]'::jsonb)) > 0 THEN
    INSERT INTO public.part_history (part_id, event, event_date)
    SELECT part_id, event, event_date
    FROM jsonb_populate_recordset(NULL::public.part_history, payload->'part_history');
  END IF;

  RETURN next_version;
END;
$$;
