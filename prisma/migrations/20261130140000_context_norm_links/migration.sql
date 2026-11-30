-- CreateTable
CREATE TABLE "ContextNormLink" (
    "id" TEXT NOT NULL,
    "requirementId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContextNormLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ContextNormLink_requirementId_key" ON "ContextNormLink"("requirementId");

-- AddForeignKey
ALTER TABLE "ContextNormLink" ADD CONSTRAINT "ContextNormLink_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "NormRequirement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

