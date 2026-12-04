-- CreateTable
CREATE TABLE "EvidenceSource" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "moduleKey" TEXT,
    "link" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EvidenceSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_EvidenceSourceRequirements" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_EvidenceSourceRequirements_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "EvidenceSource_sortOrder_idx" ON "EvidenceSource"("sortOrder");

-- CreateIndex
CREATE INDEX "_EvidenceSourceRequirements_B_index" ON "_EvidenceSourceRequirements"("B");

-- AddForeignKey
ALTER TABLE "_EvidenceSourceRequirements" ADD CONSTRAINT "_EvidenceSourceRequirements_A_fkey" FOREIGN KEY ("A") REFERENCES "EvidenceSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_EvidenceSourceRequirements" ADD CONSTRAINT "_EvidenceSourceRequirements_B_fkey" FOREIGN KEY ("B") REFERENCES "NormRequirement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

