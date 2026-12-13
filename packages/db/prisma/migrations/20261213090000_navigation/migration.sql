-- AlterTable
ALTER TABLE "User" ADD COLUMN     "canPostFaculty" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "canPostUniversity" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "TutorSave" (
    "postId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TutorSave_pkey" PRIMARY KEY ("postId","userId")
);

-- CreateIndex
CREATE INDEX "TutorSave_userId_createdAt_idx" ON "TutorSave"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "TutorSave" ADD CONSTRAINT "TutorSave_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TutorPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TutorSave" ADD CONSTRAINT "TutorSave_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

