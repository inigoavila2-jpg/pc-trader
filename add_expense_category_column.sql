-- Adds the category column used by the new expense categories and the Spending view.
-- Run this once in Supabase's SQL editor. Until you do, the app still saves your
-- expenses, but without their categories (and they come back as "Uncategorised").

ALTER TABLE expenses
ADD COLUMN IF NOT EXISTS category TEXT;

-- Verify it was added:
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_name = 'expenses' AND column_name = 'category';
