#!/usr/bin/env bash
# Read-only source backup. No credentials are stored in this script.
set -euo pipefail
umask 077

for tool in pg_dump pg_restore psql shasum; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    printf 'Missing tool: %s. Add PostgreSQL tools to PATH first.\n' "$tool" >&2
    exit 1
  fi
done

printf 'DigitalResume converted public-schema export for RDS.\n'
read -r -p 'Production database host: ' backup_host
read -r -p 'Port [5432]: ' backup_port
backup_port=${backup_port:-5432}
read -r -p 'Database username (copy exactly from Supabase Connect): ' backup_user
read -r -p 'Database name [postgres]: ' backup_database
backup_database=${backup_database:-postgres}
read -r -p 'CA certificate path (without quotes), or Enter for encrypted require mode: ' backup_ca

if [[ -z "$backup_host" || -z "$backup_user" || ! "$backup_port" =~ ^[0-9]+$ || ( -n "$backup_ca" && ! -f "$backup_ca" ) ]]; then
  printf 'Invalid host, username, port or certificate path. Nothing was backed up.\n' >&2
  exit 1
fi

# Ignore inherited PostgreSQL connection overrides; use only the entered target.
unset PGPASSWORD PGPASSFILE PGSERVICE PGSERVICEFILE PGOPTIONS PGSSLCERT PGSSLKEY
export PGHOST="$backup_host" PGPORT="$backup_port" PGUSER="$backup_user" PGDATABASE="$backup_database"
export PGCONNECT_TIMEOUT=15
if [[ -n "$backup_ca" ]]; then
  export PGSSLMODE=verify-full PGSSLROOTCERT="$backup_ca"
else
  export PGSSLMODE=require
  # Ignore default root.crt, which can make require behave like verify-ca.
  export PGSSLROOTCERT="/nonexistent-careercast-backup-ca.crt"
fi

backup_directory=$(mktemp -d "$HOME/Downloads/digitalresume-rds-export-$(date +%Y%m%d-%H%M%S)-XXXXXX")
trap 'printf "Backup did not complete. Partial files, if any, are in: %s\n" "$backup_directory" >&2' ERR
printf '\nDestination: %s\n' "$backup_directory"
printf 'Enter the production database password at the PostgreSQL prompt. It will not be saved.\n'
pg_dump --password --schema=public --no-owner --no-privileges --format=custom --verbose --file="$backup_directory/database.dump.partial"
mv "$backup_directory/database.dump.partial" "$backup_directory/database.dump"
pg_restore --schema-only --file="$backup_directory/schema.sql" "$backup_directory/database.dump"
pg_restore --data-only --file="$backup_directory/data.sql" "$backup_directory/database.dump"
pg_restore --list "$backup_directory/database.dump" > "$backup_directory/contents.txt"
(cd "$backup_directory" && shasum -a 256 database.dump > database.dump.sha256)
printf '\nPublic-only export and extracts completed: %s\n' "$backup_directory"
printf 'Next: verify the archive and restore into the prepared RDS target.\n'
printf 'Contains public application schema/data only. Destination permissions are applied separately.\n'
