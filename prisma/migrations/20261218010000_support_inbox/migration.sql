-- Bandeja de soporte (Customer Service Agent). Conversaciones con clientes por canal (email primero).
-- Contienen datos personales de clientes: RLS activado SIN políticas, igual que las demás tablas de
-- inquilinos, para cerrar la API REST pública de Supabase. La app filtra por storeId.
CREATE TABLE IF NOT EXISTS "SupportTicket" (
  "id" TEXT NOT NULL,
  "storeId" TEXT NOT NULL,
  "channel" TEXT NOT NULL DEFAULT 'email',
  "customerEmail" TEXT NOT NULL,
  "customerName" TEXT,
  "subject" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'open',
  "intent" TEXT,
  "needsHuman" BOOLEAN NOT NULL DEFAULT false,
  "orderId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SupportTicket_storeId_status_idx" ON "SupportTicket"("storeId", "status");
CREATE INDEX IF NOT EXISTS "SupportTicket_storeId_customerEmail_idx" ON "SupportTicket"("storeId", "customerEmail");
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "SupportMessage" (
  "id" TEXT NOT NULL,
  "ticketId" TEXT NOT NULL,
  "storeId" TEXT NOT NULL,
  "direction" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "providerId" TEXT,
  "sentAt" TIMESTAMP(3),
  "sentBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "SupportMessage_providerId_key" ON "SupportMessage"("providerId");
CREATE INDEX IF NOT EXISTS "SupportMessage_ticketId_idx" ON "SupportMessage"("ticketId");
CREATE INDEX IF NOT EXISTS "SupportMessage_storeId_status_idx" ON "SupportMessage"("storeId", "status");
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SupportTicket" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SupportMessage" ENABLE ROW LEVEL SECURITY;
