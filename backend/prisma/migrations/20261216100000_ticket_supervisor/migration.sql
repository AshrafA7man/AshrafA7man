-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN     "supervisorId" INTEGER;

-- CreateIndex
CREATE INDEX "Ticket_supervisorId_idx" ON "Ticket"("supervisorId");

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- البلاغات اللي فتحها أو وزّعها مدير فنيين بتبقى تبعه
UPDATE "Ticket" t SET "supervisorId" = t."createdById"
FROM "User" u WHERE u.id = t."createdById" AND u.role = 'SUPERVISOR' AND t."supervisorId" IS NULL;
