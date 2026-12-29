-- CreateEnum
CREATE TYPE "EventRewardMode" AS ENUM ('FIXED', 'LIMITED', 'RANDOM');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "EventCategory" ADD VALUE 'STUDENT';
ALTER TYPE "EventCategory" ADD VALUE 'STUDENT_GROUP';
ALTER TYPE "EventCategory" ADD VALUE 'EXTERNAL';
ALTER TYPE "EventCategory" ADD VALUE 'OTHER';

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "categoryOther" TEXT,
ADD COLUMN     "rewardDrawnAt" TIMESTAMP(3),
ADD COLUMN     "rewardMode" "EventRewardMode" NOT NULL DEFAULT 'LIMITED';

