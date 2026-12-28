set -euo pipefail

trabalho="$(mktemp -d)"
trap 'docker run --rm -v "$trabalho":/destino alpine:3 sh -c "rm -rf /destino/*"; rm -rf "$trabalho"' EXIT

no_banco() { docker compose exec -T db "$@"; }
digital() { no_banco psql -U condosync_bootstrap -d "$1" -At -v ON_ERROR_STOP=1 < tests/compose/fingerprint.sql; }
no_volume() { docker run --rm -v condosync_uploads:/dados -v "$trabalho":/destino alpine:3 sh -c "$1"; }
arquivos() {
  no_volume 'cd /dados && find . -type f -exec sha256sum {} + | sort -k 2 && find . -exec stat -c "%u:%g %a %n" {} + | sort -k 3'
}

echo 'Backup do banco e do volume de uploads'
digital condosync > "$trabalho/banco-antes.txt"
arquivos > "$trabalho/arquivos-antes.txt"
no_banco pg_dump -U condosync_bootstrap -d condosync -Fc > "$trabalho/condosync.dump"
no_volume 'tar czf /destino/uploads.tar.gz -C /dados .'
no_banco pg_restore --list < "$trabalho/condosync.dump" > /dev/null
grep -q 'webp' "$trabalho/arquivos-antes.txt"

echo 'Perda simulada de dados e arquivos'
node tests/compose/smoke.js perda
docker compose stop app
no_volume 'find /dados -mindepth 1 -delete'
test -z "$(no_volume 'find /dados -mindepth 1')"

echo 'Restauração num banco novo'
no_banco createdb -U condosync_bootstrap -O condosync_migrator condosync_restaurado
no_banco pg_restore -U condosync_bootstrap -d condosync_restaurado --no-owner \
  --role=condosync_migrator --exit-on-error < "$trabalho/condosync.dump"
digital condosync_restaurado > "$trabalho/banco-depois.txt"
diff "$trabalho/banco-antes.txt" "$trabalho/banco-depois.txt"
echo "Banco restaurado idêntico: $(grep -c '|' "$trabalho/banco-antes.txt") linhas de conferência"
docker compose run --rm --no-deps setup sh -c \
  'DATABASE_URL="${DATABASE_URL%/*}/condosync_restaurado" MIGRATION_DATABASE_URL="${MIGRATION_DATABASE_URL%/*}/condosync_restaurado" node scripts/db-verify.js' \
  | tail -n 1

echo 'Troca dos bancos e restauração dos uploads'
no_banco psql -U condosync_bootstrap -d postgres -v ON_ERROR_STOP=1 \
  -c 'alter database condosync rename to condosync_antigo' \
  -c 'alter database condosync_restaurado rename to condosync'
no_volume 'tar xzf /destino/uploads.tar.gz -C /dados'
arquivos > "$trabalho/arquivos-depois.txt"
diff "$trabalho/arquivos-antes.txt" "$trabalho/arquivos-depois.txt"
echo "Uploads restaurados idênticos: $(grep -c 'webp$' "$trabalho/arquivos-antes.txt") linhas de conferência"

docker compose up -d
timeout 90 bash -c "until [ \"\$(docker inspect --format '{{.State.Health.Status}}' $(docker compose ps -q app))\" = healthy ]; do sleep 2; done"
node tests/compose/smoke.js persistencia
