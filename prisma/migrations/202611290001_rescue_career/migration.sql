CREATE TABLE "RescueCareer" (
  "userId" TEXT PRIMARY KEY REFERENCES "user"("id") ON DELETE CASCADE,
  "events" JSONB NOT NULL DEFAULT '[]',
  "declined" JSONB NOT NULL DEFAULT '[]'
);
