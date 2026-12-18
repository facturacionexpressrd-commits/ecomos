-- Spend Guard: límite diario de pauta por tienda (en la moneda de la cuenta de Meta). null = sin límite.
ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "dailyAdSpendCap" DECIMAL(12,2);
