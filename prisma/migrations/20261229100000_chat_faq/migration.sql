-- CreateTable
CREATE TABLE "chat_faqs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "searchText" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdById" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chat_faqs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_missed_questions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "searchText" TEXT NOT NULL,
    "askedCount" INTEGER NOT NULL DEFAULT 1,
    "lastAskedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_missed_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_box_settings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "supportPhone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chat_box_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "chat_box_settings_tenantId_key" ON "chat_box_settings"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "chatfaq_tenant_text_key" ON "chat_faqs"("tenantId", "searchText");

-- CreateIndex
CREATE INDEX "chatfaq_tenant_status_idx" ON "chat_faqs"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "chatmiss_tenant_text_key" ON "chat_missed_questions"("tenantId", "searchText");

-- CreateIndex
CREATE INDEX "chatmiss_tenant_asked_idx" ON "chat_missed_questions"("tenantId", "lastAskedAt" DESC);

-- AddForeignKey
ALTER TABLE "chat_faqs" ADD CONSTRAINT "chat_faqs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_missed_questions" ADD CONSTRAINT "chat_missed_questions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_box_settings" ADD CONSTRAINT "chat_box_settings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
