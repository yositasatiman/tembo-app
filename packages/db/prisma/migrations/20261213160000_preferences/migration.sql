-- AlterTable
ALTER TABLE "User" ADD COLUMN     "interestTopics" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "preferenceText" TEXT;

