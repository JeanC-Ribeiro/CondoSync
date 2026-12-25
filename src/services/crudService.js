import { pool, withTransaction } from '../config/database.js';
import {
  findRecord,
  insertRecord,
  listRecords,
  lockRecord,
  referenceIsActive,
  setRecordActive,
  updateRecord,
} from '../repositories/crudRepository.js';
import { conflict, notFound, unprocessable } from '../utils/errors.js';
import { recordAudit } from './auditService.js';
import { consumeDemoCreation } from './demoQuotaService.js';

function splitVirtualFields(def, values) {
  const columns = { ...values };
  const virtual = {};
  for (const field of def.virtualFields ?? []) {
    if (field in columns) {
      virtual[field] = columns[field];
      delete columns[field];
    }
  }
  return { columns, virtual };
}

async function assertReferences(db, def, ctx, values, { onlyKeys } = {}) {
  for (const [column, reference] of Object.entries(def.references ?? {})) {
    if (onlyKeys && !onlyKeys.includes(column)) {
      continue;
    }
    const value = values[column];
    if (value === null || value === undefined) {
      continue;
    }
    if (!(await referenceIsActive(db, reference, ctx.condominioId, value))) {
      throw unprocessable(`${reference.label} inválido, inativo ou pertencente a outro condomínio.`, [
        { campo: column, mensagem: 'Referência inválida.' },
      ]);
    }
  }
}

async function loadForWrite(db, def, ctx, id) {
  const visible = await findRecord(db, def, ctx.condominioId, id, { includeInactive: true });
  if (!visible) {
    throw notFound(`${def.label} não encontrado(a).`);
  }
  return lockRecord(db, def.table, ctx.condominioId, id);
}

function changedKeys(values, current) {
  return Object.keys(values).filter((key) => {
    const before = current[key];
    const after = values[key];
    if (before instanceof Date && after instanceof Date) {
      return before.getTime() !== after.getTime();
    }
    return before !== after;
  });
}

export function createCrudService(def) {
  async function get(ctx, id, { includeInactive = false, db = pool } = {}) {
    const record = await findRecord(db, def, ctx.condominioId, id, { includeInactive });
    if (!record) {
      throw notFound(`${def.label} não encontrado(a).`);
    }
    return def.decorate ? def.decorate(db, ctx, record) : record;
  }

  async function list(ctx, options) {
    return listRecords(pool, def, ctx.condominioId, options);
  }

  async function create(ctx, input) {
    const parsed = def.createSchema.parse(input);
    return withTransaction(async (client) => {
      await consumeDemoCreation(client, ctx);
      let values = { ...parsed, ...(def.fixedValues ?? {}) };
      if (def.prepareCreate) {
        values = await def.prepareCreate(client, ctx, values);
      }
      await assertReferences(client, def, ctx, values);
      if (def.validate) {
        await def.validate(client, ctx, values, null);
      }
      const { columns, virtual } = splitVirtualFields(def, values);
      const id = await insertRecord(client, def.table, ctx.condominioId, columns);
      if (def.afterSave) {
        await def.afterSave(client, ctx, id, virtual, null);
      }
      await recordAudit(client, ctx, {
        entidade: def.auditEntity ?? def.table,
        registroId: id,
        acao: 'criar',
      });
      return get(ctx, id, { includeInactive: true, db: client });
    });
  }

  async function update(ctx, id, input, { replace = false } = {}) {
    const schema = replace ? def.createSchema : def.updateSchema;
    const parsed = schema.parse(input);
    return withTransaction(async (client) => {
      const current = await loadForWrite(client, def, ctx, id);
      if (!current.ativo) {
        throw conflict(`${def.label} está inativo(a). Reative antes de editar.`);
      }
      let values = { ...parsed };
      if (def.prepareUpdate) {
        values = await def.prepareUpdate(client, ctx, values, current);
      }
      const touched = changedKeys(values, current);
      await assertReferences(client, def, ctx, values, { onlyKeys: touched });
      if (def.validate) {
        await def.validate(client, ctx, { ...current, ...values }, current);
      }
      const { columns, virtual } = splitVirtualFields(def, values);
      await updateRecord(client, def.table, ctx.condominioId, id, columns);
      if (def.afterSave) {
        await def.afterSave(client, ctx, id, virtual, current);
      }
      await recordAudit(client, ctx, {
        entidade: def.auditEntity ?? def.table,
        registroId: id,
        acao: 'atualizar',
        detalhes: { campos: touched },
      });
      return get(ctx, id, { includeInactive: true, db: client });
    });
  }

  async function inactivate(ctx, id) {
    return withTransaction(async (client) => {
      const current = await loadForWrite(client, def, ctx, id);
      if (current.ativo) {
        if (def.beforeInactivate) {
          await def.beforeInactivate(client, ctx, current);
        }
        await setRecordActive(client, def.table, ctx.condominioId, id, false);
        await recordAudit(client, ctx, {
          entidade: def.auditEntity ?? def.table,
          registroId: id,
          acao: 'inativar',
        });
      }
      return get(ctx, id, { includeInactive: true, db: client });
    });
  }

  async function reactivate(ctx, id) {
    return withTransaction(async (client) => {
      const current = await loadForWrite(client, def, ctx, id);
      if (!current.ativo) {
        try {
          await assertReferences(client, def, ctx, current);
        } catch {
          throw conflict(
            `Não é possível reativar: ${def.label.toLowerCase()} depende de registros inativos.`
          );
        }
        if (def.beforeReactivate) {
          await def.beforeReactivate(client, ctx, current);
        }
        await client.query('savepoint reativar');
        try {
          await setRecordActive(client, def.table, ctx.condominioId, id, true);
        } catch (error) {
          if (error.code === '23505') {
            await client.query('rollback to savepoint reativar');
            throw conflict('Já existe um registro ativo com os mesmos dados.');
          }
          throw error;
        }
        await recordAudit(client, ctx, {
          entidade: def.auditEntity ?? def.table,
          registroId: id,
          acao: 'reativar',
        });
      }
      return get(ctx, id, { includeInactive: true, db: client });
    });
  }

  return { def, get, list, create, update, inactivate, reactivate };
}
