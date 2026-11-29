-- Letsel: van vaste lijst (enum) naar tekst uit de keuzelijst in Stamgegevens; "dodelijk" wordt een apart vinkje.
ALTER TABLE "Report" ADD COLUMN "fatal" BOOLEAN NOT NULL DEFAULT false;
UPDATE "Report" SET "fatal" = true WHERE "injury" = 'FATAL';
ALTER TABLE "Report" ALTER COLUMN "injury" TYPE TEXT USING (
  CASE "injury"::text
    WHEN 'NONE' THEN 'Geen letsel'
    WHEN 'FIRST_AID' THEN 'EHBO'
    WHEN 'MEDICAL' THEN 'Medische behandeling'
    WHEN 'LOST_TIME' THEN 'Verzuim'
    WHEN 'PERMANENT' THEN 'Blijvend letsel'
    ELSE NULL
  END
);

-- DropEnum
DROP TYPE "InjuryLevel";

-- CreateTable
CREATE TABLE "ChoiceOption" (
    "id" TEXT NOT NULL,
    "list" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChoiceOption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChoiceOption_list_sortOrder_idx" ON "ChoiceOption"("list", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "ChoiceOption_list_label_key" ON "ChoiceOption"("list", "label");
