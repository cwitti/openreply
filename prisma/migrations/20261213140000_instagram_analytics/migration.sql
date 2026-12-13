CREATE TABLE "InstagramAnalyticsSnapshot" (
    "instagramAccountId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "report" JSONB NOT NULL,
    CONSTRAINT "InstagramAnalyticsSnapshot_pkey" PRIMARY KEY ("instagramAccountId", "date"),
    CONSTRAINT "InstagramAnalyticsSnapshot_instagramAccountId_fkey" FOREIGN KEY ("instagramAccountId")
        REFERENCES "InstagramAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
