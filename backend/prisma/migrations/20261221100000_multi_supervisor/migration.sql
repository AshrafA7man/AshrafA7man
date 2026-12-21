-- الفني ممكن يبقى تبع أكتر من مدير فنيين
-- CreateTable
CREATE TABLE "_Team" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "_Team_AB_unique" ON "_Team"("A", "B");

-- CreateIndex
CREATE INDEX "_Team_B_index" ON "_Team"("B");

-- AddForeignKey
ALTER TABLE "_Team" ADD CONSTRAINT "_Team_A_fkey" FOREIGN KEY ("A") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_Team" ADD CONSTRAINT "_Team_B_fkey" FOREIGN KEY ("B") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- نقل الفرق الحالية (A = الفني، B = مدير الفنيين)
INSERT INTO "_Team" ("A", "B") SELECT "id", "supervisorId" FROM "User" WHERE "supervisorId" IS NOT NULL;

-- DropForeignKey
ALTER TABLE "User" DROP CONSTRAINT "User_supervisorId_fkey";

-- AlterTable
ALTER TABLE "User" DROP COLUMN "supervisorId";
