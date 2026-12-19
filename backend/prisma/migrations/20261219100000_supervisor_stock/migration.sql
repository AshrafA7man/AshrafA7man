-- CreateEnum
CREATE TYPE "SupervisorStockMoveType" AS ENUM ('ADD', 'FROM_MAIN', 'TO_MAIN', 'ISSUE', 'ADJUST');

-- CreateTable
CREATE TABLE "SupervisorStock" (
    "supervisorId" INTEGER NOT NULL,
    "itemId" INTEGER NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SupervisorStock_pkey" PRIMARY KEY ("supervisorId","itemId")
);

-- CreateTable
CREATE TABLE "SupervisorStockMovement" (
    "id" SERIAL NOT NULL,
    "supervisorId" INTEGER NOT NULL,
    "itemId" INTEGER NOT NULL,
    "type" "SupervisorStockMoveType" NOT NULL,
    "qty" INTEGER NOT NULL,
    "technicianId" INTEGER,
    "note" TEXT,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupervisorStockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupervisorStockMovement_supervisorId_createdAt_idx" ON "SupervisorStockMovement"("supervisorId", "createdAt");

-- AddForeignKey
ALTER TABLE "SupervisorStock" ADD CONSTRAINT "SupervisorStock_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupervisorStock" ADD CONSTRAINT "SupervisorStock_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupervisorStockMovement" ADD CONSTRAINT "SupervisorStockMovement_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupervisorStockMovement" ADD CONSTRAINT "SupervisorStockMovement_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupervisorStockMovement" ADD CONSTRAINT "SupervisorStockMovement_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupervisorStockMovement" ADD CONSTRAINT "SupervisorStockMovement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

