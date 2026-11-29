-- CreateTable
CREATE TABLE "Co2ReportVersion" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'APPROVED',
    "approvedAt" TIMESTAMP(3) NOT NULL,
    "approvedByText" TEXT NOT NULL,
    "approvedById" TEXT,
    "note" TEXT,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Co2ReportVersion_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX "Co2ReportVersion_year_idx" ON "Co2ReportVersion"("year");
