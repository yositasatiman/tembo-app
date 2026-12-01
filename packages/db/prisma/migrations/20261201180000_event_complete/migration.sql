-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'EVENT_REGISTERED';
ALTER TYPE "NotificationType" ADD VALUE 'EVENT_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE 'EVENT_UPDATED';

-- DropIndex
DROP INDEX "SurveyDraft_ownerId_updatedAt_idx";

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "eligibleFaculties" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "eligibleYears" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "registrationClosesAt" TIMESTAMP(3),
ADD COLUMN     "remindedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "SurveyDraft" ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'SURVEY';

-- CreateTable
CREATE TABLE "EventSave" (
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventSave_pkey" PRIMARY KEY ("eventId","userId")
);

-- CreateIndex
CREATE INDEX "EventSave_userId_createdAt_idx" ON "EventSave"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "SurveyDraft_ownerId_kind_updatedAt_idx" ON "SurveyDraft"("ownerId", "kind", "updatedAt");

-- AddForeignKey
ALTER TABLE "EventSave" ADD CONSTRAINT "EventSave_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventSave" ADD CONSTRAINT "EventSave_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

