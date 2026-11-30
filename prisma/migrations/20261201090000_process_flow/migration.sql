-- Processchema: soort stap en overgangen
-- CreateEnum
CREATE TYPE "ProcessStepType" AS ENUM ('ACTIVITY', 'DECISION', 'END');

-- AlterTable
ALTER TABLE "ProcessStep" ADD COLUMN     "type" "ProcessStepType" NOT NULL DEFAULT 'ACTIVITY';

-- CreateTable
CREATE TABLE "ProcessStepTransition" (
    "id" TEXT NOT NULL,
    "fromStepId" TEXT NOT NULL,
    "toStepId" TEXT NOT NULL,
    "label" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProcessStepTransition_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProcessStepTransition_toStepId_idx" ON "ProcessStepTransition"("toStepId");

-- CreateIndex
CREATE UNIQUE INDEX "ProcessStepTransition_fromStepId_toStepId_key" ON "ProcessStepTransition"("fromStepId", "toStepId");

-- AddForeignKey
ALTER TABLE "ProcessStepTransition" ADD CONSTRAINT "ProcessStepTransition_fromStepId_fkey" FOREIGN KEY ("fromStepId") REFERENCES "ProcessStep"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcessStepTransition" ADD CONSTRAINT "ProcessStepTransition_toStepId_fkey" FOREIGN KEY ("toStepId") REFERENCES "ProcessStep"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Bestaande processen: stap 1 → 2 → 3 … in de huidige volgorde, zodat het schema direct werkt.
INSERT INTO "ProcessStepTransition" ("id", "fromStepId", "toStepId", "sortOrder")
SELECT gen_random_uuid()::text, s."id", s."nextId", 0
FROM (
  SELECT "id", LEAD("id") OVER (PARTITION BY "processId" ORDER BY "sortOrder", "createdAt") AS "nextId"
  FROM "ProcessStep"
) s
WHERE s."nextId" IS NOT NULL;
