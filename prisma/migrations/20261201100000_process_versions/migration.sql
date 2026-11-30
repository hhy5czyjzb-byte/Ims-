-- Processen: versie en vrijgave
-- CreateEnum
CREATE TYPE "ProcessStatus" AS ENUM ('CONCEPT', 'RELEASED');

-- AlterTable
ALTER TABLE "Process" ADD COLUMN     "status" "ProcessStatus" NOT NULL DEFAULT 'CONCEPT',
ADD COLUMN     "version" TEXT;

-- CreateTable
CREATE TABLE "ProcessVersion" (
    "id" TEXT NOT NULL,
    "processId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "releasedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedById" TEXT,
    "releasedByName" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,

    CONSTRAINT "ProcessVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProcessVersion_processId_releasedAt_idx" ON "ProcessVersion"("processId", "releasedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProcessVersion_processId_version_key" ON "ProcessVersion"("processId", "version");

-- AddForeignKey
ALTER TABLE "ProcessVersion" ADD CONSTRAINT "ProcessVersion_processId_fkey" FOREIGN KEY ("processId") REFERENCES "Process"("id") ON DELETE CASCADE ON UPDATE CASCADE;

