-- AlterTable
ALTER TABLE "AuditProgramItem" ADD COLUMN     "code" TEXT,
ADD COLUMN     "lastDone" TEXT,
ADD COLUMN     "norms" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "units" TEXT;

-- CreateTable
CREATE TABLE "AuditProgramUnit" (
    "id" TEXT NOT NULL,
    "group" TEXT,
    "name" TEXT NOT NULL,
    "norms" TEXT,
    "itemId" TEXT,
    "lastYear" INTEGER,
    "lastQuarter" INTEGER,
    "lastAudit" TEXT,
    "source" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AuditProgramUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_AuditCoveredRequirements" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_AuditCoveredRequirements_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_AuditProgramRequirements" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_AuditProgramRequirements_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "AuditProgramUnit_itemId_idx" ON "AuditProgramUnit"("itemId");

-- CreateIndex
CREATE INDEX "_AuditCoveredRequirements_B_index" ON "_AuditCoveredRequirements"("B");

-- CreateIndex
CREATE INDEX "_AuditProgramRequirements_B_index" ON "_AuditProgramRequirements"("B");

-- AddForeignKey
ALTER TABLE "AuditProgramUnit" ADD CONSTRAINT "AuditProgramUnit_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "AuditProgramItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_AuditCoveredRequirements" ADD CONSTRAINT "_AuditCoveredRequirements_A_fkey" FOREIGN KEY ("A") REFERENCES "Audit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_AuditCoveredRequirements" ADD CONSTRAINT "_AuditCoveredRequirements_B_fkey" FOREIGN KEY ("B") REFERENCES "NormRequirement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_AuditProgramRequirements" ADD CONSTRAINT "_AuditProgramRequirements_A_fkey" FOREIGN KEY ("A") REFERENCES "AuditProgramItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_AuditProgramRequirements" ADD CONSTRAINT "_AuditProgramRequirements_B_fkey" FOREIGN KEY ("B") REFERENCES "NormRequirement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

