-- DropForeignKey
ALTER TABLE "MatrixDocumentNorm" DROP CONSTRAINT "MatrixDocumentNorm_matrixDocumentId_fkey";

-- DropForeignKey
ALTER TABLE "MatrixDocumentNorm" DROP CONSTRAINT "MatrixDocumentNorm_normId_fkey";

-- DropForeignKey
ALTER TABLE "_MatrixDocuments" DROP CONSTRAINT "_MatrixDocuments_A_fkey";

-- DropForeignKey
ALTER TABLE "_MatrixDocuments" DROP CONSTRAINT "_MatrixDocuments_B_fkey";

-- DropTable
DROP TABLE "MatrixDocument";

-- DropTable
DROP TABLE "MatrixDocumentNorm";

-- DropTable
DROP TABLE "_MatrixDocuments";

-- DropEnum
DROP TYPE "MatrixDocumentKind";

-- DropEnum
DROP TYPE "MatrixNeed";

