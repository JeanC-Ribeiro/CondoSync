import { closePool } from '../src/config/database.js';
import { listAdmins } from '../src/services/adminService.js';

async function main() {
  const admins = await listAdmins({ includeInactive: true });
  if (admins.length === 0) {
    console.log('Nenhum administrador cadastrado. Use npm run admin:create.');
    return;
  }
  console.table(
    admins.map((admin) => ({
      email: admin.email,
      nome: admin.nome,
      papel: admin.papel,
      ativo: admin.ativo,
      condominios:
        admin.papel === 'plataforma' ? 'todos' : admin.condominios.map((item) => item.slug).join(', '),
      ultimo_login: admin.ultimo_login_em ? new Date(admin.ultimo_login_em).toISOString() : '—',
    }))
  );
}

main()
  .catch((error) => {
    console.error(`Falha ao listar administradores: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => closePool().catch(() => {}));
