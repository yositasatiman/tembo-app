-- CreateEnum
CREATE TYPE "ImageKind" AS ENUM ('COVER', 'SLIP');

-- CreateEnum
CREATE TYPE "TopupStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterEnum
ALTER TYPE "TxType" ADD VALUE 'COIN_PURCHASE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'TOPUP_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE 'TOPUP_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE 'TOPUP_REJECTED';

-- AlterTable
ALTER TABLE "Image" ADD COLUMN     "kind" "ImageKind" NOT NULL DEFAULT 'COVER';

-- CreateTable
CREATE TABLE "CoinTopup" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "coins" INTEGER NOT NULL,
    "amountBaht" INTEGER NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "slipImageId" TEXT NOT NULL,
    "status" "TopupStatus" NOT NULL DEFAULT 'PENDING',
    "creditedCoins" INTEGER,
    "note" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoinTopup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CoinTopup_status_createdAt_idx" ON "CoinTopup"("status", "createdAt");

-- CreateIndex
CREATE INDEX "CoinTopup_userId_createdAt_idx" ON "CoinTopup"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "CoinTopup" ADD CONSTRAINT "CoinTopup_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoinTopup" ADD CONSTRAINT "CoinTopup_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

