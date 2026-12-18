-- Voz del cliente (reseñas importadas + análisis), gasto de pauta de otros canales (TikTok, Google…)
-- y competidores con anuncios guardados. Todas son tablas de inquilino: RLS activado SIN políticas,
-- como las demás, para cerrar la API REST pública de Supabase. La app filtra por storeId.

CREATE TABLE IF NOT EXISTS "CustomerReview" (
  "id" TEXT NOT NULL,
  "storeId" TEXT NOT NULL,
  "productId" TEXT,
  "productRef" TEXT,
  "source" TEXT NOT NULL,
  "externalId" TEXT NOT NULL,
  "rating" INTEGER,
  "title" TEXT,
  "body" TEXT NOT NULL,
  "authorName" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CustomerReview_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "CustomerReview_storeId_source_externalId_key" ON "CustomerReview"("storeId", "source", "externalId");
CREATE INDEX IF NOT EXISTS "CustomerReview_storeId_productId_idx" ON "CustomerReview"("storeId", "productId");
ALTER TABLE "CustomerReview" ADD CONSTRAINT "CustomerReview_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CustomerReview" ADD CONSTRAINT "CustomerReview_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "VoiceInsight" (
  "id" TEXT NOT NULL,
  "storeId" TEXT NOT NULL,
  "data" JSONB NOT NULL,
  "reviewCount" INTEGER NOT NULL,
  "messageCount" INTEGER NOT NULL,
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VoiceInsight_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "VoiceInsight_storeId_createdAt_idx" ON "VoiceInsight"("storeId", "createdAt");
ALTER TABLE "VoiceInsight" ADD CONSTRAINT "VoiceInsight_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "AdSpendDaily" (
  "id" TEXT NOT NULL,
  "storeId" TEXT NOT NULL,
  "channel" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "spend" DECIMAL(12,2) NOT NULL,
  "conversions" INTEGER,
  "revenue" DECIMAL(12,2),
  "source" TEXT NOT NULL DEFAULT 'manual',
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AdSpendDaily_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "AdSpendDaily_storeId_channel_date_key" ON "AdSpendDaily"("storeId", "channel", "date");
CREATE INDEX IF NOT EXISTS "AdSpendDaily_storeId_date_idx" ON "AdSpendDaily"("storeId", "date");
ALTER TABLE "AdSpendDaily" ADD CONSTRAINT "AdSpendDaily_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "Competitor" (
  "id" TEXT NOT NULL,
  "storeId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "website" TEXT,
  "facebookPage" TEXT,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Competitor_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "Competitor_storeId_idx" ON "Competitor"("storeId");
ALTER TABLE "Competitor" ADD CONSTRAINT "Competitor_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "CompetitorAd" (
  "id" TEXT NOT NULL,
  "storeId" TEXT NOT NULL,
  "competitorId" TEXT NOT NULL,
  "platform" TEXT NOT NULL DEFAULT 'meta',
  "adUrl" TEXT,
  "hook" TEXT NOT NULL,
  "offer" TEXT,
  "format" TEXT,
  "firstSeen" DATE,
  "stillRunning" BOOLEAN NOT NULL DEFAULT true,
  "notes" TEXT,
  "angle" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CompetitorAd_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "CompetitorAd_storeId_idx" ON "CompetitorAd"("storeId");
CREATE INDEX IF NOT EXISTS "CompetitorAd_competitorId_idx" ON "CompetitorAd"("competitorId");
ALTER TABLE "CompetitorAd" ADD CONSTRAINT "CompetitorAd_competitorId_fkey" FOREIGN KEY ("competitorId") REFERENCES "Competitor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CustomerReview" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "VoiceInsight" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AdSpendDaily" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Competitor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CompetitorAd" ENABLE ROW LEVEL SECURITY;
