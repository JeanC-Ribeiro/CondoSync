set -euo pipefail

falhar() { echo "FALHA $1" >&2; exit 1; }
valor() {
  local lido
  lido="$(sed -n "s/^$1=//p" docker/compose.env)"
  test -n "$lido" || falhar "variável $1 ausente em docker/compose.env"
  printf '%s' "$lido"
}

bootstrap="$(valor POSTGRES_PASSWORD)"
migrator="$(valor CONDOSYNC_MIGRATOR_PASSWORD)"
aplicacao="$(valor CONDOSYNC_APP_PASSWORD)"
sessao="$(valor SESSION_SECRET)"

conferir() {
  local servico="$1" ambiente nome esperado encontrado
  shift
  ambiente="$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$(docker compose ps -aq "$servico")")"
  for nome in bootstrap migrator aplicacao; do
    esperado=nao
    encontrado=nao
    if [[ " $* " == *" $nome "* ]]; then esperado=sim; fi
    if [[ "$ambiente" == *"${!nome}"* ]]; then encontrado=sim; fi
    test "$esperado" = "$encontrado" || falhar "$servico: credencial $nome esperada=$esperado encontrada=$encontrado"
  done
  if [[ "$servico" = app && "$ambiente" =~ (MIGRATION_DATABASE_URL|PG_ADMIN_URL|POSTGRES_PASSWORD|CONDOSYNC_MIGRATOR_PASSWORD)= ]]; then
    falhar "app recebe a variável ${BASH_REMATCH[1]}"
  fi
  echo "OK    $servico recebe somente: $*"
}

conferir app aplicacao
conferir db bootstrap
conferir setup bootstrap migrator aplicacao

docker compose exec -T app node --input-type=module < tests/compose/permissions.js

registros="$(docker compose logs --no-color 2>&1)"
for nome in bootstrap migrator aplicacao sessao; do
  if [[ "$registros" == *"${!nome}"* ]]; then falhar "credencial $nome presente nos registros"; fi
done
echo 'OK    nenhuma credencial nos registros dos serviços'

exemplo() { docker compose -p condosync-exemplo --env-file docker/compose.env.example "$@"; }
trap 'exemplo down --volumes --remove-orphans --rmi local > /dev/null 2>&1' EXIT

if saida="$(exemplo run --rm --build setup 2>&1)"; then falhar 'a preparação aceitou as senhas de exemplo'; fi
[[ "$saida" == *'Senha de exemplo do banco'* ]] || falhar 'a preparação falhou por outro motivo'
papeis="$(exemplo exec -T db psql -U condosync_bootstrap -d postgres -At \
  -c "select count(*) from pg_roles where rolname in ('condosync_app', 'condosync_migrator')")"
test "$papeis" = 0 || falhar 'a preparação criou papéis com senhas de exemplo'
echo 'OK    preparação recusa as senhas de exemplo sem criar papéis'

senha_exemplo="$(sed -n 's/^CONDOSYNC_APP_PASSWORD=//p' docker/compose.env.example)"
if saida="$(docker compose run --rm --no-deps \
  -e DATABASE_URL="postgres://condosync_app:$senha_exemplo@db:5432/condosync" app 2>&1)"; then
  falhar 'a aplicação aceitou a senha de exemplo'
fi
[[ "$saida" == *'Senha de exemplo do banco'* ]] || falhar 'a aplicação falhou por outro motivo'
echo 'OK    aplicação recusa a senha de exemplo'
