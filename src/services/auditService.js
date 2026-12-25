export async function recordAudit(db, ctx, { entidade, registroId, acao, detalhes = {} }) {
  await db.query(
    `insert into auditoria (condominio_id, admin_id, entidade, registro_id, acao, detalhes)
     values ($1, $2, $3, $4, $5, $6)`,
    [
      ctx.condominioId ?? null,
      ctx.admin?.id ?? null,
      entidade,
      registroId ?? null,
      acao,
      JSON.stringify(detalhes),
    ]
  );
}
