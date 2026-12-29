-- ═════════════════════════════════════════════════════════════════════════════
-- Tenant isolation for the public chat box's three tables — row-level security for
-- PostgreSQL.
--
-- Spec:      docs/setup/database-migration.md §4, §7
--            docs/knowledge/09-security.md §4.1
-- Applied:   npm run db:migrate:pg — after `prisma migrate deploy`, re-applied on
--            every deploy, idempotent by DROP POLICY IF EXISTS.
--
-- `chat_faqs`, `chat_missed_questions` and `chat_box_settings` each carry a
-- "tenantId" column, so
-- `npm run check:rls` requires their policies here. Same shape as every other
-- tenant-scoped table in `0001_tenant_isolation.sql`: ENABLE and FORCE, then a
-- policy that both reads (USING) and writes (WITH CHECK) only within the current
-- tenant context, failing closed to zero rows when no context is set.
-- ═════════════════════════════════════════════════════════════════════════════

BEGIN;

ALTER TABLE "chat_faqs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "chat_faqs" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON "chat_faqs";
CREATE POLICY tenant_isolation ON "chat_faqs"
  USING      ("tenantId" = current_setting('app.tenant_id', true)::text)
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true)::text);

ALTER TABLE "chat_missed_questions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "chat_missed_questions" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON "chat_missed_questions";
CREATE POLICY tenant_isolation ON "chat_missed_questions"
  USING      ("tenantId" = current_setting('app.tenant_id', true)::text)
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true)::text);

ALTER TABLE "chat_box_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "chat_box_settings" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON "chat_box_settings";
CREATE POLICY tenant_isolation ON "chat_box_settings"
  USING      ("tenantId" = current_setting('app.tenant_id', true)::text)
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true)::text);

COMMIT;
