-- ============================================================
-- 1) حذف الإيجار والحبر وتصنيف العملاء (بطلب الإدارة)
-- ============================================================

-- فواتير الإيجار وكل اللي مربوط بيها
DELETE FROM "CashMovement" WHERE "invoiceId" IN (SELECT id FROM "Invoice" WHERE "type" = 'RENTAL');
DELETE FROM "CustodyMovement" WHERE "invoiceId" IN (SELECT id FROM "Invoice" WHERE "type" = 'RENTAL');
DELETE FROM "Payment" WHERE "invoiceId" IN (SELECT id FROM "Invoice" WHERE "type" = 'RENTAL');
DELETE FROM "Invoice" WHERE "type" = 'RENTAL';

-- بلاغات الحبر: اللي من غير فواتير تتمسح، واللي عليها فواتير تتحول صيانة عشان الحسابات متبوظش
UPDATE "MeterReading" SET "ticketId" = NULL
  WHERE "ticketId" IN (SELECT t.id FROM "Ticket" t WHERE t."type" = 'INK' AND NOT EXISTS (SELECT 1 FROM "Invoice" i WHERE i."ticketId" = t.id));
DELETE FROM "Ticket" t WHERE t."type" = 'INK' AND NOT EXISTS (SELECT 1 FROM "Invoice" i WHERE i."ticketId" = t.id);
UPDATE "Ticket" SET "type" = 'MAINTENANCE' WHERE "type" = 'INK';

-- ماكينات الإيجار: اللي من غير فواتير صيانة تتمسح بالكامل، واللي عليها فواتير تتحول "ملك العميل"
CREATE TEMP TABLE "_rental_del" AS
  SELECT m.id FROM "Machine" m
  WHERE m."ownership" = 'RENTAL' AND NOT EXISTS (SELECT 1 FROM "Invoice" i WHERE i."machineId" = m.id);
DELETE FROM "MeterReading" WHERE "machineId" IN (SELECT id FROM "_rental_del");
DELETE FROM "Ticket" WHERE "machineId" IN (SELECT id FROM "_rental_del");
DELETE FROM "RentalContract" WHERE "machineId" IN (SELECT id FROM "_rental_del");
DELETE FROM "Machine" WHERE id IN (SELECT id FROM "_rental_del");
DROP TABLE "_rental_del";
UPDATE "Machine" SET "ownership" = 'OWNED' WHERE "ownership" = 'RENTAL';

-- ============================================================
-- 2) التغييرات في الجداول + الصيانة الداخلية
-- ============================================================

-- CreateEnum
CREATE TYPE "WorkshopStatus" AS ENUM ('REQUESTED', 'ACCEPTED', 'RECEIVED', 'IN_REPAIR', 'READY', 'DELIVERED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DepositStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REFUNDED');

-- AlterEnum
BEGIN;
CREATE TYPE "InvoiceType_new" AS ENUM ('SERVICE');
ALTER TABLE "Invoice" ALTER COLUMN "type" TYPE "InvoiceType_new" USING ("type"::text::"InvoiceType_new");
ALTER TYPE "InvoiceType" RENAME TO "InvoiceType_old";
ALTER TYPE "InvoiceType_new" RENAME TO "InvoiceType";
DROP TYPE "InvoiceType_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "MachineOwnership_new" AS ENUM ('OWNED', 'WARRANTY');
ALTER TABLE "Machine" ALTER COLUMN "ownership" TYPE "MachineOwnership_new" USING ("ownership"::text::"MachineOwnership_new");
ALTER TYPE "MachineOwnership" RENAME TO "MachineOwnership_old";
ALTER TYPE "MachineOwnership_new" RENAME TO "MachineOwnership";
DROP TYPE "MachineOwnership_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "TicketType_new" AS ENUM ('MAINTENANCE');
ALTER TABLE "Ticket" ALTER COLUMN "type" TYPE "TicketType_new" USING ("type"::text::"TicketType_new");
ALTER TYPE "TicketType" RENAME TO "TicketType_old";
ALTER TYPE "TicketType_new" RENAME TO "TicketType";
DROP TYPE "TicketType_old";
COMMIT;

-- DropForeignKey
ALTER TABLE "RentalContract" DROP CONSTRAINT "RentalContract_machineId_fkey";

-- AlterTable
ALTER TABLE "Invoice" DROP COLUMN "baseCopies",
DROP COLUMN "baseFee",
DROP COLUMN "copies",
DROP COLUMN "currentCounter",
DROP COLUMN "extraCopies",
DROP COLUMN "extraCopyPrice",
DROP COLUMN "periodEnd",
DROP COLUMN "periodStart",
DROP COLUMN "previousCounter",
ADD COLUMN     "workshopOrderId" INTEGER;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "depositId" INTEGER;

-- AlterTable
ALTER TABLE "User" DROP COLUMN "customerType",
DROP COLUMN "customerTypeOther";

-- DropTable
DROP TABLE "RentalContract";

-- DropEnum
DROP TYPE "CustomerType";

-- CreateTable
CREATE TABLE "ServiceLocation" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "phone" TEXT,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceLocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkshopOrder" (
    "id" SERIAL NOT NULL,
    "status" "WorkshopStatus" NOT NULL DEFAULT 'REQUESTED',
    "customerId" INTEGER NOT NULL,
    "machineId" INTEGER NOT NULL,
    "locationId" INTEGER NOT NULL,
    "technicianId" INTEGER,
    "createdById" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "images" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "accessories" TEXT,
    "estimatedCost" DECIMAL(12,2),
    "dropOffAt" TIMESTAMP(3),
    "rejectReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3),
    "readyAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),

    CONSTRAINT "WorkshopOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkshopEvent" (
    "id" SERIAL NOT NULL,
    "orderId" INTEGER NOT NULL,
    "actorId" INTEGER NOT NULL,
    "fromStatus" "WorkshopStatus",
    "toStatus" "WorkshopStatus",
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkshopEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Deposit" (
    "id" SERIAL NOT NULL,
    "orderId" INTEGER NOT NULL,
    "customerId" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "receiptUrl" TEXT,
    "status" "DepositStatus" NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "rejectReason" TEXT,
    "appliedAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "createdById" INTEGER NOT NULL,
    "reviewedById" INTEGER,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Deposit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ServiceLocation_name_key" ON "ServiceLocation"("name");

-- CreateIndex
CREATE INDEX "WorkshopOrder_status_idx" ON "WorkshopOrder"("status");

-- CreateIndex
CREATE INDEX "WorkshopOrder_customerId_idx" ON "WorkshopOrder"("customerId");

-- CreateIndex
CREATE INDEX "WorkshopOrder_locationId_status_idx" ON "WorkshopOrder"("locationId", "status");

-- CreateIndex
CREATE INDEX "WorkshopEvent_orderId_idx" ON "WorkshopEvent"("orderId");

-- CreateIndex
CREATE INDEX "Deposit_orderId_idx" ON "Deposit"("orderId");

-- CreateIndex
CREATE INDEX "Deposit_status_idx" ON "Deposit"("status");

-- CreateIndex
CREATE INDEX "Invoice_workshopOrderId_idx" ON "Invoice"("workshopOrderId");

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_workshopOrderId_fkey" FOREIGN KEY ("workshopOrderId") REFERENCES "WorkshopOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_depositId_fkey" FOREIGN KEY ("depositId") REFERENCES "Deposit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkshopOrder" ADD CONSTRAINT "WorkshopOrder_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkshopOrder" ADD CONSTRAINT "WorkshopOrder_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkshopOrder" ADD CONSTRAINT "WorkshopOrder_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "ServiceLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkshopOrder" ADD CONSTRAINT "WorkshopOrder_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkshopOrder" ADD CONSTRAINT "WorkshopOrder_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkshopEvent" ADD CONSTRAINT "WorkshopEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "WorkshopOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkshopEvent" ADD CONSTRAINT "WorkshopEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deposit" ADD CONSTRAINT "Deposit_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "WorkshopOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deposit" ADD CONSTRAINT "Deposit_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deposit" ADD CONSTRAINT "Deposit_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deposit" ADD CONSTRAINT "Deposit_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- أماكن الصيانة المبدئية (تتعدل من الإعدادات)
INSERT INTO "ServiceLocation" ("name", "sortOrder", "updatedAt") VALUES
  ('معرض قنا', 1, CURRENT_TIMESTAMP),
  ('معرض قوص', 2, CURRENT_TIMESTAMP),
  ('مركز الخدمة', 3, CURRENT_TIMESTAMP)
ON CONFLICT ("name") DO NOTHING;
