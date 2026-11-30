-- Processtap: termijn en scherm in het IMS
ALTER TABLE "ProcessStep" ADD COLUMN     "imsLink" TEXT,
ADD COLUMN     "term" TEXT;
