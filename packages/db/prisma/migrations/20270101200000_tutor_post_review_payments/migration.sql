-- CreateEnum
CREATE TYPE "TutorPostStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterEnum
ALTER TYPE "TxType" ADD VALUE 'TUTOR_BALANCE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'TUTOR_POST_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE 'TUTOR_POST_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE 'TUTOR_PAYMENT';

-- AlterTable
ALTER TABLE "TutorPost" ADD COLUMN     "reviewNote" TEXT,
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedById" TEXT,
ADD COLUMN     "status" "TutorPostStatus" NOT NULL DEFAULT 'APPROVED',
ADD COLUMN     "submittedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TutorBooking" ADD COLUMN     "paidRemaining" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "remainingPaidAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "TutorPost_status_submittedAt_idx" ON "TutorPost"("status", "submittedAt");

