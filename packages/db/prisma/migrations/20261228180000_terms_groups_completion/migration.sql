-- CreateEnum
CREATE TYPE "MemberType" AS ENUM ('STUDENT', 'STAFF');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'REGISTRATION_PENDING';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "memberType" "MemberType" NOT NULL DEFAULT 'STUDENT',
ADD COLUMN     "termsAcceptedAt" TIMESTAMP(3),
ADD COLUMN     "termsVersion" TEXT;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "allowedEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "completionReward" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "eligibleMemberTypes" "MemberType"[] DEFAULT ARRAY[]::"MemberType"[];

-- AlterTable
ALTER TABLE "EventRegistration" ADD COLUMN     "checkedInById" TEXT,
ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "completionPaid" INTEGER NOT NULL DEFAULT 0;

