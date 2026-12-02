-- Auditee bij een audit
ALTER TABLE "Audit" ADD COLUMN "auditee" TEXT;

-- Een bevinding kan bij meerdere vragen uit de vragenlijst horen (was één vraag)
CREATE TABLE "_FindingQuestions" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_FindingQuestions_AB_pkey" PRIMARY KEY ("A","B")
);
CREATE INDEX "_FindingQuestions_B_index" ON "_FindingQuestions"("B");
ALTER TABLE "_FindingQuestions" ADD CONSTRAINT "_FindingQuestions_A_fkey" FOREIGN KEY ("A") REFERENCES "AuditFinding"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_FindingQuestions" ADD CONSTRAINT "_FindingQuestions_B_fkey" FOREIGN KEY ("B") REFERENCES "AuditQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Bestaande koppelingen overnemen
INSERT INTO "_FindingQuestions" ("A", "B") SELECT "id", "questionId" FROM "AuditFinding" WHERE "questionId" IS NOT NULL;

ALTER TABLE "AuditFinding" DROP CONSTRAINT "AuditFinding_questionId_fkey";
ALTER TABLE "AuditFinding" DROP COLUMN "questionId";
