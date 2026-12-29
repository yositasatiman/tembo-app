-- AlterTable
ALTER TABLE "UserReport" ADD COLUMN     "resolutionNote" TEXT,
ADD COLUMN     "reviewingAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TutorBooking" ADD COLUMN     "adminDecidedAt" TIMESTAMP(3),
ADD COLUMN     "adminNote" TEXT;

-- AlterTable
ALTER TABLE "Ad" ADD COLUMN     "paymentStatus" TEXT NOT NULL DEFAULT 'FREE',
ADD COLUMN     "slot" TEXT NOT NULL DEFAULT 'TOP';

