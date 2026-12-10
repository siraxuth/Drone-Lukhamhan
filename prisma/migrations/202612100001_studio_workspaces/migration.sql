CREATE TABLE "StudioProject" (
 "id" TEXT PRIMARY KEY, "ownerId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "name" TEXT NOT NULL, "data" JSONB NOT NULL, "revision" INTEGER NOT NULL DEFAULT 1, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "StudioProject_ownerId_updatedAt_idx" ON "StudioProject"("ownerId", "updatedAt");
CREATE TABLE "StudioProjectRevision" (
 "id" TEXT PRIMARY KEY, "projectId" TEXT NOT NULL REFERENCES "StudioProject"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "revision" INTEGER NOT NULL, "data" JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "StudioProjectRevision_projectId_revision_key" ON "StudioProjectRevision"("projectId", "revision");
CREATE TABLE "StudioAsset" (
 "id" TEXT PRIMARY KEY, "ownerId" TEXT NOT NULL, "hash" TEXT NOT NULL, "name" TEXT NOT NULL,
 "type" TEXT NOT NULL, "bytes" INTEGER NOT NULL, "key" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "StudioAsset_ownerId_hash_key" ON "StudioAsset"("ownerId", "hash");

CREATE TABLE "StudioDeviceLink" (
 "id" TEXT PRIMARY KEY, "code" TEXT NOT NULL UNIQUE, "secretHash" TEXT NOT NULL,
 "userId" TEXT, "expiresAt" TIMESTAMP(3) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
