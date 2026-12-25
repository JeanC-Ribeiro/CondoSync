import { Router } from 'express';
import { z } from 'zod';
import { pool, withTransaction } from '../config/database.js';
import { buildContext } from '../controllers/crudController.js';
import { parseId } from '../middlewares/tenant.js';
import { referenceIsActive } from '../repositories/crudRepository.js';
import { conflict, notFound, unprocessable } from '../utils/errors.js';
import { sendData } from '../utils/respond.js';
import { id } from '../validators/common.js';
import { recordAudit } from './auditService.js';
import { consumeDemoCreation } from './demoQuotaService.js';

export function createLinkService(spec) {
  const schema = z.strictObject({ [spec.childColumn]: id, ...(spec.extraFields ?? {}) });

  async function assertParent(db, ctx, parentId) {
    if (!(await referenceIsActive(db, spec.parent, ctx.condominioId, parentId))) {
      throw notFound(`${spec.parent.label} não encontrado(a) ou inativo(a).`);
    }
  }

  async function list(ctx, parentId) {
    await assertParent(pool, ctx, parentId);
    const { rows } = await pool.query(spec.listSql, [ctx.condominioId, parentId]);
    return rows;
  }

  async function link(ctx, parentId, input) {
    const values = schema.parse(input);
    return withTransaction(async (client) => {
      await assertParent(client, ctx, parentId);
      const childId = values[spec.childColumn];
      if (!(await referenceIsActive(client, spec.child, ctx.condominioId, childId))) {
        throw unprocessable(`${spec.child.label} inválido, inativo ou incompatível.`, [
          { campo: spec.childColumn, mensagem: 'Referência inválida.' },
        ]);
      }
      if (spec.validate) {
        await spec.validate(client, ctx, parentId, values);
      }
      await consumeDemoCreation(client, ctx);
      const columns = ['condominio_id', spec.parentColumn, ...Object.keys(values)];
      const params = [ctx.condominioId, parentId, ...Object.values(values)];
      await client.query('savepoint vinculo');
      try {
        await client.query(
          `insert into ${spec.table} (${columns.join(', ')}) values (${params.map((_, index) => `$${index + 1}`).join(', ')})`,
          params
        );
      } catch (error) {
        if (error.code === '23505') {
          await client.query('rollback to savepoint vinculo');
          throw conflict(spec.duplicateMessage ?? 'Este vínculo já existe.');
        }
        throw error;
      }
      if (spec.onLink) {
        await spec.onLink(client, ctx, parentId, childId, values);
      }
      await recordAudit(client, ctx, {
        entidade: spec.table,
        registroId: parentId,
        acao: 'vincular',
        detalhes: { [spec.childColumn]: childId },
      });
      const { rows } = await client.query(spec.listSql, [ctx.condominioId, parentId]);
      return rows;
    });
  }

  async function unlink(ctx, parentId, childId) {
    return withTransaction(async (client) => {
      const { rowCount } = await client.query(
        `update ${spec.table} set ativo = false
          where condominio_id = $1 and ${spec.parentColumn} = $2 and ${spec.childColumn} = $3 and ativo`,
        [ctx.condominioId, parentId, childId]
      );
      if (rowCount === 0) {
        throw notFound('Vínculo não encontrado.');
      }
      if (spec.onUnlink) {
        await spec.onUnlink(client, ctx, parentId, childId);
      }
      await recordAudit(client, ctx, {
        entidade: spec.table,
        registroId: parentId,
        acao: 'desvincular',
        detalhes: { [spec.childColumn]: childId },
      });
      const { rows } = await client.query(spec.listSql, [ctx.condominioId, parentId]);
      return rows;
    });
  }

  return { spec, list, link, unlink };
}

export function mountLinkRoutes(router, segment, service) {
  const sub = Router({ mergeParams: true });
  sub.get('/', async (req, res) => {
    sendData(res, await service.list(buildContext(req), parseId(req.params.id)));
  });
  sub.post('/', async (req, res) => {
    sendData(res, await service.link(buildContext(req), parseId(req.params.id), req.body ?? {}), 201);
  });
  sub.delete('/:childId', async (req, res) => {
    sendData(
      res,
      await service.unlink(buildContext(req), parseId(req.params.id), parseId(req.params.childId))
    );
  });
  router.use(`/:id/${segment}`, sub);
}

export async function refreshOccupancy(db, condominioId, unidadeId) {
  await db.query(
    `update unidades un
        set status_ocupacao = case
          when exists (select 1 from unidade_usuarios uu where uu.unidade_id = un.id and uu.ativo)
            or exists (select 1 from empresa_unidades eu where eu.unidade_id = un.id and eu.ativo)
          then 'ocupada' else 'disponivel' end
      where un.condominio_id = $1 and un.id = $2 and un.status_ocupacao <> 'manutencao'`,
    [condominioId, unidadeId]
  );
}
