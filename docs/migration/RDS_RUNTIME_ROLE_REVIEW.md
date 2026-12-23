# Draft RDS owner/runtime permissions — local rehearsal only

Prepared sql/rds/001_prepare_roles.sql and002_backend_permissions.sql. Neither was applied to AWS RDS. No RDS data restore was performed; user selected one final production restore. Draft pre-restore roles have NOLOGIN and no passwords. Enabling a runtime password/login requires a later explicit local-secret setup and verified actual-RDS access.

Role digital_resume_owner owns restored objects and has no login. Runtime digital_resume_service is separate, has no owner membership, superuser, CREATEDB, CREATEROLE or BYPASSRLS. Name matches current_auth_role implementation. Source policy alias roles remain non-login placeholders for restoring policy definitions; they are not browser database accounts.

The backend is trusted server code and needs cross-account reads/writes for login/admin/public operations. Explicit backend-only policies allow this role rows on25named tables; per-table SQL grants restrict operations. User/client authorization remains in the backend's checked services. This is not per-user RLS isolation against a stolen backend credential. Do not expose the runtime credential to frontend/users or describe the policy as enforcing account boundaries itself.

No DELETE/TRUNCATE or DDL granted. Auth tables allow SELECT/INSERT/UPDATE for login/session/reset. Payment details allow SELECT/UPDATE for existing email correction, not checkout inserts. Other named tables have only required CRUD subsets. Sequences tied to those tables grant USAGE/SELECT. Function EXECUTE is removed from PUBLIC in the target and explicitly granted for current_auth helpers/CI RPC entry points. Review owners/search_path of SECURITY DEFINER functions during final restore. New database objects are not automatically granted access.

## Evidence

On an isolated local database, pre-restore roles prepared, public-only snapshot restored under owner role and permission SQL applied. First restricted-role smoke caught row-lock privilege missing on career_identity_projects. PostgreSQL SELECT FOR SHARE/UPDATE requires UPDATE privilege on at least a column; added UPDATE(id) on projects/submissions for required locking while content/status mutations remain through RPCs.

Repeated application-service smoke passed as runtime role: provisioning/public-user trigger, company-email login/session, draft creation/retry, profile/workspace/history/analytics/billing/directory reads, logout, password reset/new-password login with fake mail. Synthetic changes rolled back. Negative checks confirmed CREATE TABLE, ALTER auth table and DELETE auth_users (WHERE false) denied with42501. No runtime administrative privilege flags. Local server stopped afterward.

This is not comprehensive acceptance. Actual RDS role/grant behavior, all CI RPC/admin/recording/worker/trigger paths, restore ownership and deployed networking/provider checks remain to be validated before live switch. Draft001requires empty target; draft002requires restored converted schema. Reapplication guards deliberately abort rather than silently overwrite existing security state. No live source policies or Render configuration were changed.

## Actual RDS pre-restore setup

Verified TLS connection to the selected Ohio RDS postgres database. Preflight found zero public relations/functions. Applied 001_prepare_roles.sql successfully and read back all five roles as NOLOGIN, NOSUPERUSER, NOCREATEDB, NOCREATEROLE and NOBYPASSRLS. Public schema owner is digital_resume_owner. The application tables have not been restored. 002_backend_permissions.sql and service-role login provisioning follow the single final restore. Private verification report is under .migration-local/rds-role-preparation.json.
