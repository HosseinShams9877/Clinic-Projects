BEGIN;
ALTER TABLE "operation_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "operation_records" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON "operation_records";
CREATE POLICY tenant_isolation ON "operation_records"
  USING ("tenantId" = current_setting('app.tenant_id', true)::text)
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true)::text);
COMMIT;
