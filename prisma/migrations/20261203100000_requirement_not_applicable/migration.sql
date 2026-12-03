-- Normparagrafen 'niet van toepassing' (bijv. ISO 9001 8.3): tellen niet mee in dekking, planning en checklists.
ALTER TABLE "NormRequirement" ADD COLUMN "notApplicable" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "NormRequirement" ADD COLUMN "notApplicableReason" TEXT;
