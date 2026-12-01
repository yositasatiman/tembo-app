-- CreateEnum
CREATE TYPE "TutorMode" AS ENUM ('ONLINE', 'ONSITE', 'BOTH');

-- CreateEnum
CREATE TYPE "TutorBookingStatus" AS ENUM ('CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'REFUNDED', 'DISPUTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TxType" ADD VALUE 'TUTOR_DEPOSIT';
ALTER TYPE "TxType" ADD VALUE 'TUTOR_REFUND';
ALTER TYPE "TxType" ADD VALUE 'TUTOR_FORFEIT';
ALTER TYPE "TxType" ADD VALUE 'REVIEW_REWARD';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'TUTOR_BOOKED';
ALTER TYPE "NotificationType" ADD VALUE 'TUTOR_CANCELLED';
ALTER TYPE "NotificationType" ADD VALUE 'TUTOR_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE 'TUTOR_ENDED';
ALTER TYPE "NotificationType" ADD VALUE 'TUTOR_SETTLED';
ALTER TYPE "NotificationType" ADD VALUE 'TUTOR_REVIEWED';

-- AlterTable
ALTER TABLE "UserReport" ADD COLUMN     "reviewId" TEXT;

-- CreateTable
CREATE TABLE "TutorPost" (
    "id" TEXT NOT NULL,
    "tutorId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "experience" TEXT NOT NULL,
    "pricePerHour" INTEGER NOT NULL,
    "mode" "TutorMode" NOT NULL,
    "place" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "coverUrl" TEXT,
    "durations" INTEGER[] DEFAULT ARRAY[60]::INTEGER[],
    "availability" JSONB NOT NULL DEFAULT '[]',
    "open" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMP(3),
    "ratingSum" INTEGER NOT NULL DEFAULT 0,
    "ratingCount" INTEGER NOT NULL DEFAULT 0,
    "bookingCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TutorPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TutorBooking" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "tutorId" TEXT NOT NULL,
    "learnerId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "minutes" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,
    "mode" "TutorMode" NOT NULL,
    "deposit" INTEGER NOT NULL,
    "escrowWalletId" TEXT NOT NULL,
    "status" "TutorBookingStatus" NOT NULL DEFAULT 'CONFIRMED',
    "note" TEXT,
    "learnerReport" TEXT,
    "learnerAt" TIMESTAMP(3),
    "tutorReport" TEXT,
    "tutorAt" TIMESTAMP(3),
    "cancelledById" TEXT,
    "cancelReason" TEXT,
    "refunded" INTEGER NOT NULL DEFAULT 0,
    "forfeited" INTEGER NOT NULL DEFAULT 0,
    "remindedAt" TIMESTAMP(3),
    "endedNoticeAt" TIMESTAMP(3),
    "settledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TutorBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TutorReview" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "comment" TEXT NOT NULL,
    "hiddenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TutorReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TutorPost_archivedAt_open_createdAt_idx" ON "TutorPost"("archivedAt", "open", "createdAt");

-- CreateIndex
CREATE INDEX "TutorPost_tutorId_idx" ON "TutorPost"("tutorId");

-- CreateIndex
CREATE UNIQUE INDEX "TutorBooking_code_key" ON "TutorBooking"("code");

-- CreateIndex
CREATE UNIQUE INDEX "TutorBooking_escrowWalletId_key" ON "TutorBooking"("escrowWalletId");

-- CreateIndex
CREATE INDEX "TutorBooking_tutorId_startsAt_idx" ON "TutorBooking"("tutorId", "startsAt");

-- CreateIndex
CREATE INDEX "TutorBooking_learnerId_startsAt_idx" ON "TutorBooking"("learnerId", "startsAt");

-- CreateIndex
CREATE INDEX "TutorBooking_status_endsAt_idx" ON "TutorBooking"("status", "endsAt");

-- CreateIndex
CREATE UNIQUE INDEX "TutorReview_bookingId_key" ON "TutorReview"("bookingId");

-- CreateIndex
CREATE INDEX "TutorReview_postId_createdAt_idx" ON "TutorReview"("postId", "createdAt");

-- AddForeignKey
ALTER TABLE "TutorPost" ADD CONSTRAINT "TutorPost_tutorId_fkey" FOREIGN KEY ("tutorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TutorBooking" ADD CONSTRAINT "TutorBooking_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TutorPost"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TutorBooking" ADD CONSTRAINT "TutorBooking_tutorId_fkey" FOREIGN KEY ("tutorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TutorBooking" ADD CONSTRAINT "TutorBooking_learnerId_fkey" FOREIGN KEY ("learnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TutorBooking" ADD CONSTRAINT "TutorBooking_escrowWalletId_fkey" FOREIGN KEY ("escrowWalletId") REFERENCES "Wallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TutorReview" ADD CONSTRAINT "TutorReview_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "TutorBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TutorReview" ADD CONSTRAINT "TutorReview_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TutorPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TutorReview" ADD CONSTRAINT "TutorReview_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

