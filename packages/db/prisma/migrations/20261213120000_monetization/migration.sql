-- CreateEnum
CREATE TYPE "AdKind" AS ENUM ('BANNER', 'FEATURED');

-- AlterTable
ALTER TABLE "Survey" ADD COLUMN     "supportReason" TEXT;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "subsidyAmount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "subsidyNote" TEXT,
ADD COLUMN     "subsidyStatus" "SubsidyStatus" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "supportReason" TEXT;

-- AlterTable
ALTER TABLE "TutorBooking" ADD COLUMN     "feePercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "platformFee" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "tutorPayout" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "PlatformSetting" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "data" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ad" (
    "id" TEXT NOT NULL,
    "kind" "AdKind" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "advertiser" TEXT NOT NULL,
    "imageUrl" TEXT,
    "linkUrl" TEXT,
    "targetType" TEXT,
    "targetId" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "priceNote" TEXT,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Ad_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Ad_kind_active_startsAt_endsAt_idx" ON "Ad"("kind", "active", "startsAt", "endsAt");


-- AlterEnum
ALTER TYPE "TxType" ADD VALUE 'TUTOR_PAYOUT';
ALTER TYPE "TxType" ADD VALUE 'PLATFORM_FEE';
