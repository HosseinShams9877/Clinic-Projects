BEGIN;
ALTER TABLE "injection_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "injection_records" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON "injection_records";
CREATE POLICY tenant_isolation ON "injection_records"
  USING ("tenantId" = current_setting('app.tenant_id', true)::text)
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true)::text);

ALTER TABLE "debt_follow_ups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "debt_follow_ups" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON "debt_follow_ups";
CREATE POLICY tenant_isolation ON "debt_follow_ups"
  USING ("tenantId" = current_setting('app.tenant_id', true)::text)
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true)::text);

ALTER TABLE "doctor_shift_ranges" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "doctor_shift_ranges" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON "doctor_shift_ranges";
CREATE POLICY tenant_isolation ON "doctor_shift_ranges"
  USING ("tenantId" = current_setting('app.tenant_id', true)::text)
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true)::text);

ALTER TABLE "customer_notes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customer_notes" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON "customer_notes";
CREATE POLICY tenant_isolation ON "customer_notes"
  USING ("tenantId" = current_setting('app.tenant_id', true)::text)
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true)::text);

ALTER TABLE "installments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "installments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON "installments";
CREATE POLICY tenant_isolation ON "installments"
  USING ("tenantId" = current_setting('app.tenant_id', true)::text)
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true)::text);

ALTER TABLE "internal_notes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "internal_notes" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON "internal_notes";
CREATE POLICY tenant_isolation ON "internal_notes"
  USING ("tenantId" = current_setting('app.tenant_id', true)::text)
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true)::text);
COMMIT;
