-- Adds what the Returns tab needs: whether a returned sale was a mistake or a customer return,
-- what the return cost, and when it happened.
-- Already applied to the live database. Only run it again if you restore into a fresh database.
-- (If it is missing, the app still saves your sales, just without these three details.)

ALTER TABLE sales ADD COLUMN IF NOT EXISTS return_kind TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS return_cost NUMERIC DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS returned_at DATE;
