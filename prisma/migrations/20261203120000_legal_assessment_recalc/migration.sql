-- Correctie met terugwerkende kracht (wet- en regelgeving): een toetsing in de app bepaalt de status, laatst getoetst en
-- de volgende toetsing. Vroeger werd een toetsing met een datum vóór 'laatst gecontroleerd' uit het ingelezen register
-- niet doorgevoerd, waardoor de eis op 'te laat' bleef staan. Per eis wordt de nieuwste toetsing in de app (niet
-- "Overgenomen uit import") alsnog doorgevoerd als de eis die nog niet weergeeft. Elke wijziging komt in het logboek.
WITH latest AS (
  SELECT DISTINCT ON (a."legalRequirementId") a."legalRequirementId" AS id, a."date", a."status", a."explanation"
  FROM "ComplianceAssessment" a
  WHERE a."explanation" IS NULL OR a."explanation" <> 'Overgenomen uit import'
  ORDER BY a."legalRequirementId", a."date" DESC, a."createdAt" DESC
),
old AS (
  SELECT r."id", r."status", r."lastReviewDate", r."nextReviewDate" FROM "LegalRequirement" r
),
changed AS (
  UPDATE "LegalRequirement" r
  SET "status" = l."status",
      "explanation" = l."explanation",
      "lastReviewDate" = l."date",
      "nextReviewDate" = CASE WHEN l."status" = 'NOT_APPLICABLE' THEN NULL ELSE l."date" + make_interval(months => r."reviewIntervalMonths") END,
      "updatedAt" = now()
  FROM latest l
  WHERE r."id" = l."id" AND (r."lastReviewDate" IS NULL OR r."lastReviewDate"::date <> l."date"::date)
  RETURNING r."id", r."number", r."status", r."lastReviewDate", r."nextReviewDate"
)
INSERT INTO "AuditLog" ("id", "createdAt", "action", "entityType", "entityId", "summary", "details")
SELECT 'legalfix' || md5(c."id" || clock_timestamp()::text), now(), 'UPDATE', 'LegalRequirement', c."id",
       'W-' || lpad(c."number"::text, 3, '0') || ' bijgewerkt uit de toetsing van ' || to_char(c."lastReviewDate", 'DD-MM-YYYY')
         || ' (correctie: deze toetsing was eerder niet doorgevoerd); volgende toetsing '
         || COALESCE(to_char(c."nextReviewDate", 'DD-MM-YYYY'), 'geen'),
       -- Zelfde vorm als diffFields (src/lib/audit-diff.ts): lijst van { field, label, from, to }.
       jsonb_build_object('changes', jsonb_build_array(
         jsonb_build_object('field', 'status', 'label', 'Status', 'from', CASE o."status"::text WHEN 'COMPLIANT' THEN 'Voldoet' WHEN 'PARTIAL' THEN 'Voldoet deels' WHEN 'NON_COMPLIANT' THEN 'Voldoet niet' WHEN 'NOT_APPLICABLE' THEN 'Niet van toepassing' ELSE 'Nog niet getoetst' END, 'to', CASE c."status"::text WHEN 'COMPLIANT' THEN 'Voldoet' WHEN 'PARTIAL' THEN 'Voldoet deels' WHEN 'NON_COMPLIANT' THEN 'Voldoet niet' WHEN 'NOT_APPLICABLE' THEN 'Niet van toepassing' ELSE 'Nog niet getoetst' END),
         jsonb_build_object('field', 'lastReviewDate', 'label', 'Laatst getoetst', 'from', COALESCE(to_char(o."lastReviewDate", 'YYYY-MM-DD'), '—'), 'to', COALESCE(to_char(c."lastReviewDate", 'YYYY-MM-DD'), '—')),
         jsonb_build_object('field', 'nextReviewDate', 'label', 'Volgende toetsing', 'from', COALESCE(to_char(o."nextReviewDate", 'YYYY-MM-DD'), '—'), 'to', COALESCE(to_char(c."nextReviewDate", 'YYYY-MM-DD'), '—'))))
FROM changed c JOIN old o ON o."id" = c."id";
