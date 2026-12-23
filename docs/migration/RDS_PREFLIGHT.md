# Actual RDS preflight

Read-only inspection through verified TLS using ignored local aws-migration.env. Database postgres has0public tables,0public functions and onlyplpgsql extension. Connection role can create databases/roles and is not a PostgreSQL superuser. Expected application/policy roles do not yet exist. No database writes, grants, restore, password changes or Render switch performed.

The existing postgres database can be used; no application objects were observed in its public schema at this check. Recheck target identity and contents immediately before restore. Do not infer complete instance emptiness from public-schema inspection.

Next prepare target ownership and permissions, then restore the converted snapshot with source owners/grants omitted. Source policies mention authenticated/service_role and the application current_auth_role helper explicitly recognizes digital_resume_service. These names must be handled deliberately. A plain LOGIN role plus table grants is insufficient because auth tables have RLS with revoked source grants and no generic runtime policy; owner-based local tests did not verify restricted role access. Avoid solving this by granting the Render user RDS master, source owner or blanket superuser/bypass rights. Verify explicit runtime access for auth, session, public anonymous reads, admin operations and workers after restore before any live switch.

Source data is still live in Supabase. The dated converted snapshot is for target validation; final fresh mapping/dump and schedule/write freeze remain required at cutover.
