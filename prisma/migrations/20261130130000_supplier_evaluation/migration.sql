-- Leveranciersbeoordeling (ISO 9001 §8.4, ISO 14001, VCA)
-- CreateEnum
CREATE TYPE "SupplierType" AS ENUM ('SUPPLIER', 'SUBCONTRACTOR');

-- CreateEnum
CREATE TYPE "SupplierCertificateKind" AS ENUM ('VCA', 'ISO14001', 'ISO9001', 'OTHER');

-- CreateEnum
CREATE TYPE "SupplierCriterionCategory" AS ENUM ('QUALITY', 'ENVIRONMENT', 'VCA');

-- CreateEnum
CREATE TYPE "SupplierScoreType" AS ENUM ('GMS', 'YES_NO');

-- CreateEnum
CREATE TYPE "SupplierRoundStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "SupplierEvaluationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'RELEASED');

-- AlterEnum
ALTER TYPE "ActionSource" ADD VALUE 'SUPPLIER_EVALUATION';

-- DropForeignKey
ALTER TABLE "SupplierEvaluation" DROP CONSTRAINT "SupplierEvaluation_evaluatedById_fkey";

-- AlterTable
ALTER TABLE "Action" ADD COLUMN     "supplierEvaluationId" TEXT;

-- AlterTable
ALTER TABLE "Report" ADD COLUMN     "supplierId" TEXT;

-- AlterTable
ALTER TABLE "Supplier" RENAME COLUMN "category" TO "products";
ALTER TABLE "Supplier" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "type" "SupplierType" NOT NULL DEFAULT 'SUPPLIER';

-- De oude beoordelingen (scores 1–5) hadden geen scherm en zijn leeg; de nieuwe opzet vervangt ze.
DELETE FROM "SupplierEvaluation";

-- AlterTable
ALTER TABLE "SupplierEvaluation" DROP COLUMN "delivery",
DROP COLUMN "environment",
DROP COLUMN "evaluatedById",
DROP COLUMN "nextEvaluationDate",
DROP COLUMN "price",
DROP COLUMN "quality",
DROP COLUMN "remarks",
DROP COLUMN "safety",
ADD COLUMN     "evaluatorId" TEXT,
ADD COLUMN     "proposedVerdict" "SupplierStatus",
ADD COLUMN     "releasedAt" TIMESTAMP(3),
ADD COLUMN     "releasedById" TEXT,
ADD COLUMN     "roundId" TEXT NOT NULL,
ADD COLUMN     "status" "SupplierEvaluationStatus" NOT NULL DEFAULT 'DRAFT',
ADD COLUMN     "submittedAt" TIMESTAMP(3),
ADD COLUMN     "summary" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "vcaCertified" BOOLEAN,
ADD COLUMN     "verdict" "SupplierStatus",
ADD COLUMN     "verdictReason" TEXT,
ALTER COLUMN "date" DROP NOT NULL;

-- CreateTable
CREATE TABLE "SupplierCertificate" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "kind" "SupplierCertificateKind" NOT NULL,
    "name" TEXT,
    "number" TEXT,
    "validUntil" TIMESTAMP(3),
    "link" TEXT,
    "fileName" TEXT,
    "fileType" TEXT,
    "fileSize" INTEGER,
    "fileData" BYTEA,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierCertificate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierCriterion" (
    "id" TEXT NOT NULL,
    "category" "SupplierCriterionCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "scoreType" "SupplierScoreType" NOT NULL DEFAULT 'GMS',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "onlyWithoutVca" BOOLEAN NOT NULL DEFAULT false,
    "deriveFrom" "SupplierCertificateKind",
    "helpSource" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierCriterion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierEvaluationRound" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "version" TEXT NOT NULL,
    "status" "SupplierRoundStatus" NOT NULL DEFAULT 'OPEN',
    "dueDate" TIMESTAMP(3) NOT NULL,
    "notes" TEXT,
    "createdById" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierEvaluationRound_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierScore" (
    "id" TEXT NOT NULL,
    "evaluationId" TEXT NOT NULL,
    "criterionId" TEXT,
    "category" "SupplierCriterionCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "scoreType" "SupplierScoreType" NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "onlyWithoutVca" BOOLEAN NOT NULL DEFAULT false,
    "deriveFrom" "SupplierCertificateKind",
    "helpSource" TEXT,
    "value" TEXT,
    "note" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierScore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupplierCertificate_supplierId_idx" ON "SupplierCertificate"("supplierId");

-- CreateIndex
CREATE INDEX "SupplierCertificate_validUntil_idx" ON "SupplierCertificate"("validUntil");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierEvaluationRound_version_key" ON "SupplierEvaluationRound"("version");

-- CreateIndex
CREATE INDEX "SupplierEvaluationRound_year_idx" ON "SupplierEvaluationRound"("year");

-- CreateIndex
CREATE INDEX "SupplierScore_evaluationId_idx" ON "SupplierScore"("evaluationId");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierScore_evaluationId_criterionId_key" ON "SupplierScore"("evaluationId", "criterionId");

-- CreateIndex
CREATE INDEX "Supplier_active_critical_idx" ON "Supplier"("active", "critical");

-- CreateIndex
CREATE INDEX "SupplierEvaluation_evaluatorId_idx" ON "SupplierEvaluation"("evaluatorId");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierEvaluation_roundId_supplierId_key" ON "SupplierEvaluation"("roundId", "supplierId");

-- AddForeignKey
ALTER TABLE "Action" ADD CONSTRAINT "Action_supplierEvaluationId_fkey" FOREIGN KEY ("supplierEvaluationId") REFERENCES "SupplierEvaluation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierCertificate" ADD CONSTRAINT "SupplierCertificate_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierEvaluation" ADD CONSTRAINT "SupplierEvaluation_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "SupplierEvaluationRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierEvaluation" ADD CONSTRAINT "SupplierEvaluation_evaluatorId_fkey" FOREIGN KEY ("evaluatorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierEvaluation" ADD CONSTRAINT "SupplierEvaluation_releasedById_fkey" FOREIGN KEY ("releasedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierScore" ADD CONSTRAINT "SupplierScore_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "SupplierEvaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierScore" ADD CONSTRAINT "SupplierScore_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "SupplierCriterion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

