-- CreateEnum
CREATE TYPE "MachineKind" AS ENUM ('COPIER', 'PRINTER', 'MULTIFUNCTION');

-- AlterTable
ALTER TABLE "Machine" ADD COLUMN     "kind" "MachineKind";

