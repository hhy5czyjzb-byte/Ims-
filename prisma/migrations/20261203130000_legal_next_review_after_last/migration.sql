-- Correctie met terugwerkende kracht (wet- en regelgeving): bij een deel van de eisen gaf het ingelezen register een
-- volgende toetsing die vóór (of op) 'laatst gecontroleerd' lag, bijv. laatst 23-11-2026 en volgende 30-04-2026. Zo'n
-- eis stond direct na de toetsing op 'te laat'. De volgende toetsing wordt dan laatst getoetst + toetsfrequentie
-- (zoals `consistentNextReview` in src/lib/compliance.ts). Elke wijziging komt in het logboek.
WITH old AS (
  SELECT r."id", r."nextReviewDate" FROM "LegalRequirement" r
),
changed AS (
  UPDATE "LegalRequirement" r
  SET "nextReviewDate" = r."lastReviewDate" + make_interval(months => r."reviewIntervalMonths"),
      "updatedAt" = now()
  WHERE r."lastReviewDate" IS NOT NULL
    AND r."status" NOT IN ('NOT_APPLICABLE', 'NOT_ASSESSED')
    AND (r."nextReviewDate" IS NULL OR r."nextReviewDate" <= r."lastReviewDate")
  RETURNING r."id", r."number", r."lastReviewDate", r."nextReviewDate"
)
INSERT INTO "AuditLog" ("id", "createdAt", "action", "entityType", "entityId", "summary", "details")
SELECT 'legalnext' || md5(c."id" || clock_timestamp()::text), now(), 'UPDATE', 'LegalRequirement', c."id",
       'W-' || lpad(c."number"::text, 3, '0') || ': volgende toetsing ' || to_char(c."nextReviewDate", 'DD-MM-YYYY')
         || ' (correctie: lag vóór laatst getoetst ' || to_char(c."lastReviewDate", 'DD-MM-YYYY') || ')',
       jsonb_build_object('changes', jsonb_build_array(jsonb_build_object(
         'field', 'nextReviewDate', 'label', 'Volgende toetsing',
         'from', COALESCE(to_char(o."nextReviewDate", 'YYYY-MM-DD'), '—'), 'to', to_char(c."nextReviewDate", 'YYYY-MM-DD'))))
FROM changed c JOIN old o ON o."id" = c."id";
