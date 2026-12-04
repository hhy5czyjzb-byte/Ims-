-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "handbookSectionId" TEXT,
ADD COLUMN     "matrixOrder" INTEGER;

-- CreateTable
CREATE TABLE "HandbookSection" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HandbookSection_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_handbookSectionId_fkey" FOREIGN KEY ("handbookSectionId") REFERENCES "HandbookSection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

