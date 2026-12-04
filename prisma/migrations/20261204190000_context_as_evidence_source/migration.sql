-- Context en stakeholders wordt een gewone bewijsbron (Normenbeheer → Bewijsbronnen), zoals de andere onderdelen.
-- De bestaande koppelingen met normeisen gaan mee; daarna vervalt de aparte tabel.
INSERT INTO "EvidenceSource" ("id", "name", "description", "moduleKey", "link", "active", "sortOrder", "createdAt", "updatedAt")
SELECT 'evidence_context', 'Context- en stakeholderanalyse',
       'De vastgestelde context- en stakeholderanalyse met contextfactoren, stakeholders en verplichtingen.',
       'context', NULL, true, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "ContextNormLink");

INSERT INTO "_EvidenceSourceRequirements" ("A", "B")
SELECT 'evidence_context', "requirementId" FROM "ContextNormLink"
ON CONFLICT DO NOTHING;

-- DropForeignKey
ALTER TABLE "ContextNormLink" DROP CONSTRAINT "ContextNormLink_requirementId_fkey";

-- DropTable
DROP TABLE "ContextNormLink";
