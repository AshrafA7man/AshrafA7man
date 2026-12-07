-- فواتير الفني اللي اتعملت من غير إنترنت
ALTER TABLE "Invoice" ADD COLUMN "clientRef" TEXT;
ALTER TABLE "Invoice" ADD COLUMN "offlineCreatedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "Invoice_clientRef_key" ON "Invoice"("clientRef");
