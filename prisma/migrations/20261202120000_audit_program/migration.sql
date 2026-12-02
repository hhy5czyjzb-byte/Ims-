-- CreateTable
CREATE TABLE "AuditProgramItem" (
    "id" TEXT NOT NULL,
    "group" TEXT,
    "name" TEXT NOT NULL,
    "frequencyMonths" INTEGER,
    "kind" "AuditType" NOT NULL DEFAULT 'INTERNAL',
    "auditor" TEXT,
    "focus" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AuditProgramItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditProgramMark" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "quarter" INTEGER NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditProgramMark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_AuditProgramItems" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_AuditProgramItems_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "AuditProgramItem_sortOrder_idx" ON "AuditProgramItem"("sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "AuditProgramMark_itemId_year_quarter_key" ON "AuditProgramMark"("itemId", "year", "quarter");

-- CreateIndex
CREATE INDEX "_AuditProgramItems_B_index" ON "_AuditProgramItems"("B");

-- AddForeignKey
ALTER TABLE "AuditProgramMark" ADD CONSTRAINT "AuditProgramMark_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "AuditProgramItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_AuditProgramItems" ADD CONSTRAINT "_AuditProgramItems_A_fkey" FOREIGN KEY ("A") REFERENCES "Audit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_AuditProgramItems" ADD CONSTRAINT "_AuditProgramItems_B_fkey" FOREIGN KEY ("B") REFERENCES "AuditProgramItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

