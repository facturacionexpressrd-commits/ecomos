-- Tokens de Shopify que expiran. Las apps creadas desde el 1 de diciembre de 2026 (y las públicas
-- desde 2027) solo reciben tokens offline de 1 hora con un refresh token de 90 días. Columnas
-- opcionales: las tiendas con token permanente siguen funcionando sin cambios.
-- IF NOT EXISTS: se aplica antes del deploy para que el código nuevo encuentre las columnas.
ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "refreshTokenEncrypted" TEXT;
ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "accessTokenExpiresAt" TIMESTAMP(3);
ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "refreshTokenExpiresAt" TIMESTAMP(3);
