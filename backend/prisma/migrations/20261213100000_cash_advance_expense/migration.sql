-- عهدة نقدية من الإدارة ومصروفات الفني
ALTER TYPE "CashMovementType" ADD VALUE 'ADVANCE';
ALTER TYPE "CashMovementType" ADD VALUE 'EXPENSE';
ALTER TABLE "CashMovement" ADD COLUMN "ticketId" INTEGER;
ALTER TABLE "CashMovement" ADD COLUMN "receiptUrl" TEXT;
ALTER TABLE "CashMovement" ADD CONSTRAINT "CashMovement_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE SET NULL ON UPDATE CASCADE;
