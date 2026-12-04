-- CreateEnum
CREATE TYPE "MatrixDocumentKind" AS ENUM ('DOCUMENT', 'RECORD');

-- CreateEnum
CREATE TYPE "MatrixNeed" AS ENUM ('REQUIRED', 'RECOMMENDED');

-- CreateTable
CREATE TABLE "MatrixDocument" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "kind" "MatrixDocumentKind" NOT NULL DEFAULT 'DOCUMENT',
    "groupName" TEXT,
    "retention" TEXT,
    "ownerText" TEXT,
    "moduleKey" TEXT,
    "note" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MatrixDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatrixDocumentNorm" (
    "id" TEXT NOT NULL,
    "matrixDocumentId" TEXT NOT NULL,
    "normId" TEXT NOT NULL,
    "need" "MatrixNeed" NOT NULL DEFAULT 'REQUIRED',
    "clause" TEXT,

    CONSTRAINT "MatrixDocumentNorm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_MatrixDocuments" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_MatrixDocuments_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "MatrixDocument_sortOrder_idx" ON "MatrixDocument"("sortOrder");

-- CreateIndex
CREATE INDEX "MatrixDocumentNorm_normId_idx" ON "MatrixDocumentNorm"("normId");

-- CreateIndex
CREATE UNIQUE INDEX "MatrixDocumentNorm_matrixDocumentId_normId_key" ON "MatrixDocumentNorm"("matrixDocumentId", "normId");

-- CreateIndex
CREATE INDEX "_MatrixDocuments_B_index" ON "_MatrixDocuments"("B");

-- AddForeignKey
ALTER TABLE "MatrixDocumentNorm" ADD CONSTRAINT "MatrixDocumentNorm_matrixDocumentId_fkey" FOREIGN KEY ("matrixDocumentId") REFERENCES "MatrixDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatrixDocumentNorm" ADD CONSTRAINT "MatrixDocumentNorm_normId_fkey" FOREIGN KEY ("normId") REFERENCES "Norm"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_MatrixDocuments" ADD CONSTRAINT "_MatrixDocuments_A_fkey" FOREIGN KEY ("A") REFERENCES "Document"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_MatrixDocuments" ADD CONSTRAINT "_MatrixDocuments_B_fkey" FOREIGN KEY ("B") REFERENCES "MatrixDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

