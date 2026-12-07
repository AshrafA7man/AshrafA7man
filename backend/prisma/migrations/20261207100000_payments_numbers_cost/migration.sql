-- طرق الدفع والدفع الجزئي، ورقم فاتورة متسلسل، وسعر التكلفة
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'VODAFONE_CASH', 'INSTAPAY', 'BANK_TRANSFER', 'OTHER');

-- الفواتير القديمة بتاخد رقمها = الـ id عشان الأرقام اللي اتبعتت للعملاء متتغيرش
ALTER TABLE "Invoice" ADD COLUMN "number" INTEGER;
UPDATE "Invoice" SET "number" = "id";
ALTER TABLE "Invoice" ALTER COLUMN "number" SET NOT NULL;
ALTER TABLE "Invoice" ADD COLUMN "paidAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "refundedAmount" DECIMAL(12,2) NOT NULL DEFAULT 0;

ALTER TABLE "InvoiceLine" ADD COLUMN "unitCost" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "Item" ADD COLUMN "cost" DECIMAL(12,2) NOT NULL DEFAULT 0;

CREATE TABLE "Payment" (
    "id" SERIAL NOT NULL,
    "invoiceId" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" "PaymentMethod" NOT NULL DEFAULT 'CASH',
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "collectedById" INTEGER,
    "note" TEXT,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Counter" (
    "key" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    CONSTRAINT "Counter_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "Payment_invoiceId_idx" ON "Payment"("invoiceId");
CREATE INDEX "Payment_paidAt_idx" ON "Payment"("paidAt");
CREATE UNIQUE INDEX "Invoice_number_key" ON "Invoice"("number");
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_collectedById_fkey" FOREIGN KEY ("collectedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- الفواتير المدفوعة قبل كده: دفعة واحدة كاش بكامل المبلغ (غير المجانية)
INSERT INTO "Payment" ("invoiceId", "amount", "method", "paidAt", "collectedById", "createdById", "note")
SELECT i."id", i."total", 'CASH', COALESCE(i."paidAt", i."updatedAt"),
       (SELECT c."technicianId" FROM "CashMovement" c WHERE c."invoiceId" = i."id" AND c."type" = 'COLLECT' ORDER BY c."id" LIMIT 1),
       COALESCE((SELECT c."createdById" FROM "CashMovement" c WHERE c."invoiceId" = i."id" AND c."type" = 'COLLECT' ORDER BY c."id" LIMIT 1), i."createdById"),
       'دفعة مسجلة قبل نظام الدفعات'
FROM "Invoice" i
WHERE i."status" = 'PAID' AND i."total" > 0;
UPDATE "Invoice" SET "paidAmount" = "total" WHERE "status" = 'PAID';

INSERT INTO "Counter" ("key", "value") SELECT 'invoice', COALESCE(MAX("id"), 0) FROM "Invoice";
