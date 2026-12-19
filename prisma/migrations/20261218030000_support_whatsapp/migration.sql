-- Canal de WhatsApp para la Bandeja de soporte (WhatsApp Business Cloud API de Meta).
-- Un ticket de WhatsApp tiene teléfono y no correo: customerEmail pasa a opcional.
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "customerPhone" TEXT;
ALTER TABLE "SupportTicket" ALTER COLUMN "customerEmail" DROP NOT NULL;
CREATE INDEX IF NOT EXISTS "SupportTicket_storeId_customerPhone_idx" ON "SupportTicket"("storeId", "customerPhone");

-- Número de WhatsApp Business conectado por tienda. El token se guarda cifrado (src/lib/crypto.ts)
-- y nunca sale al navegador. RLS sin políticas, como las demás tablas de inquilino.
CREATE TABLE IF NOT EXISTS "WhatsAppChannel" (
  "id" TEXT NOT NULL,
  "storeId" TEXT NOT NULL,
  "phoneNumberId" TEXT NOT NULL,
  "displayPhone" TEXT,
  "verifiedName" TEXT,
  "accessTokenEncrypted" TEXT NOT NULL,
  "connectedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppChannel_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "WhatsAppChannel_storeId_key" ON "WhatsAppChannel"("storeId");
CREATE UNIQUE INDEX IF NOT EXISTS "WhatsAppChannel_phoneNumberId_key" ON "WhatsAppChannel"("phoneNumberId");
ALTER TABLE "WhatsAppChannel" ADD CONSTRAINT "WhatsAppChannel_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WhatsAppChannel" ENABLE ROW LEVEL SECURITY;
