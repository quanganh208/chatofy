-- Baseline of the workspace schema: the tables the monolith chain in
-- ../../../migrations built for this service, as one migration. A new
-- environment applies it with `migrate deploy`; the moved prod schema marks it
-- applied with `migrate resolve --applied 0_init_workspace`.
--
-- No CREATE SCHEMA: the admin bootstrap creates the schema, and Postgres checks
-- the CREATE privilege before IF NOT EXISTS, so a service role would fail it.
--
-- Needs pg_trgm in `public` (the GIN trigram index below), created by the admin
-- bootstrap: a service role cannot create extensions. The operator class is
-- qualified because `migrate deploy` runs with search_path set to the URL's
-- `?schema=workspace` alone, not the role's `workspace, public`.
--
-- `Conversation.languages` and `ConversationTurn.sourceLanguages` are NOT NULL
-- by hand, as in the monolith's init migration: Prisma cannot express it on a
-- list, so a generated baseline would drop it.

-- CreateTable
CREATE TABLE "MeetingMinutes" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "keyPoints" TEXT[],
    "decisions" TEXT[],
    "generatedAt" TIMESTAMP(3),
    "model" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MeetingMinutes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MinutesActionItem" (
    "id" TEXT NOT NULL,
    "minutesId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "owner" TEXT,
    "dueDate" TEXT,
    "position" INTEGER NOT NULL,

    CONSTRAINT "MinutesActionItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "languages" TEXT[] NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3) NOT NULL,
    "pausedMs" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT,
    "searchTitle" TEXT,
    "mode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "audioKey" TEXT,
    "audioOffsetMs" INTEGER,
    "audioDurationMs" INTEGER,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationTurn" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "speakerRole" TEXT NOT NULL,
    "speakerLabel" TEXT,
    "sourceText" TEXT NOT NULL,
    "displayText" TEXT,
    "sourceLanguages" TEXT[] NOT NULL,
    "translations" JSONB NOT NULL,
    "searchText" TEXT,
    "offsetMs" INTEGER,

    CONSTRAINT "ConversationTurn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TranslationContext" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "topic" TEXT,
    "hotwords" TEXT[],
    "style" TEXT,
    "glossaryId" TEXT,
    "teamId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TranslationContext_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GlossaryTerm" (
    "id" TEXT NOT NULL,
    "contextId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "terms" JSONB NOT NULL,

    CONSTRAINT "GlossaryTerm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Glossary" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "sourceLang" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "teamId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Glossary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GlossaryItem" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "glossaryId" TEXT NOT NULL,
    "original" TEXT NOT NULL,
    "translation" TEXT NOT NULL,
    "targetLang" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GlossaryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Team" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMember" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamInvite" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "invitedById" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamInvite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MeetingMinutes_conversationId_key" ON "MeetingMinutes"("conversationId");

-- CreateIndex
CREATE INDEX "MinutesActionItem_minutesId_idx" ON "MinutesActionItem"("minutesId");

-- CreateIndex
CREATE INDEX "Conversation_ownerId_createdAt_idx" ON "Conversation"("ownerId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_ownerId_clientId_key" ON "Conversation"("ownerId", "clientId");

-- CreateIndex
CREATE INDEX "ConversationTurn_searchText_idx" ON "ConversationTurn" USING GIN ("searchText" public.gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "ConversationTurn_conversationId_position_key" ON "ConversationTurn"("conversationId", "position");

-- CreateIndex
CREATE INDEX "TranslationContext_clientId_idx" ON "TranslationContext"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "TranslationContext_ownerId_clientId_key" ON "TranslationContext"("ownerId", "clientId");

-- CreateIndex
CREATE UNIQUE INDEX "TranslationContext_teamId_clientId_key" ON "TranslationContext"("teamId", "clientId");

-- CreateIndex
CREATE UNIQUE INDEX "GlossaryTerm_contextId_position_key" ON "GlossaryTerm"("contextId", "position");

-- CreateIndex
CREATE INDEX "Glossary_clientId_idx" ON "Glossary"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "Glossary_ownerId_clientId_key" ON "Glossary"("ownerId", "clientId");

-- CreateIndex
CREATE UNIQUE INDEX "Glossary_teamId_clientId_key" ON "Glossary"("teamId", "clientId");

-- CreateIndex
CREATE UNIQUE INDEX "GlossaryItem_glossaryId_clientId_key" ON "GlossaryItem"("glossaryId", "clientId");

-- CreateIndex
CREATE INDEX "TeamMember_userId_idx" ON "TeamMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMember_teamId_userId_key" ON "TeamMember"("teamId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamInvite_tokenHash_key" ON "TeamInvite"("tokenHash");

-- CreateIndex
CREATE INDEX "TeamInvite_teamId_idx" ON "TeamInvite"("teamId");

-- CreateIndex
CREATE INDEX "TeamInvite_invitedById_createdAt_idx" ON "TeamInvite"("invitedById", "createdAt");

-- AddForeignKey
ALTER TABLE "MeetingMinutes" ADD CONSTRAINT "MeetingMinutes_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MinutesActionItem" ADD CONSTRAINT "MinutesActionItem_minutesId_fkey" FOREIGN KEY ("minutesId") REFERENCES "MeetingMinutes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationTurn" ADD CONSTRAINT "ConversationTurn_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TranslationContext" ADD CONSTRAINT "TranslationContext_glossaryId_fkey" FOREIGN KEY ("glossaryId") REFERENCES "Glossary"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TranslationContext" ADD CONSTRAINT "TranslationContext_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GlossaryTerm" ADD CONSTRAINT "GlossaryTerm_contextId_fkey" FOREIGN KEY ("contextId") REFERENCES "TranslationContext"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Glossary" ADD CONSTRAINT "Glossary_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GlossaryItem" ADD CONSTRAINT "GlossaryItem_glossaryId_fkey" FOREIGN KEY ("glossaryId") REFERENCES "Glossary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamInvite" ADD CONSTRAINT "TeamInvite_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
