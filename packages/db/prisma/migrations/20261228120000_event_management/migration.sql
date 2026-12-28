-- CreateEnum
CREATE TYPE "EventApproval" AS ENUM ('AUTO', 'MANUAL');

-- CreateEnum
CREATE TYPE "EventRegMode" AS ENUM ('TEMBO', 'FORM', 'BOTH');

-- CreateEnum
CREATE TYPE "CheckInQrMode" AS ENUM ('DYNAMIC', 'STATIC');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "RegistrationStatus" ADD VALUE 'PENDING';
ALTER TYPE "RegistrationStatus" ADD VALUE 'REJECTED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'REGISTRATION_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE 'REGISTRATION_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE 'REGISTRATION_WAITLISTED';

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "approvalMode" "EventApproval" NOT NULL DEFAULT 'AUTO',
ADD COLUMN     "checkInClosesAt" TIMESTAMP(3),
ADD COLUMN     "checkInEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "checkInOpensAt" TIMESTAMP(3),
ADD COLUMN     "checkInQrMode" "CheckInQrMode" NOT NULL DEFAULT 'DYNAMIC',
ADD COLUMN     "contactInfo" TEXT,
ADD COLUMN     "formRequired" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "isOnline" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "registrationMode" "EventRegMode" NOT NULL DEFAULT 'TEMBO',
ADD COLUMN     "registrationOpensAt" TIMESTAMP(3),
ADD COLUMN     "verifiedOnly" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "waitlistEnabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "EventRegistration" ADD COLUMN     "decidedAt" TIMESTAMP(3),
ADD COLUMN     "rejectReason" TEXT;


-- กิจกรรมเดิมที่มีลิงก์ฟอร์ม = ลงทะเบียนทั้งใน TEMBO และฟอร์ม
UPDATE "Event" SET "registrationMode" = 'BOTH' WHERE "registrationUrl" IS NOT NULL;
