import { Router } from 'express';
import { z } from 'zod';
import { parseId } from '../middlewares/tenant.js';
import { badRequest } from '../utils/errors.js';
import { sendData, sendList } from '../utils/respond.js';

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
  sort: z.string().max(40).optional(),
  order: z.enum(['asc', 'desc']).optional(),
  ativo: z.enum(['ativos', 'inativos', 'todos']).default('ativos'),
});

export function buildContext(req) {
  return {
    condominioId: req.condominio.id,
    condominio: req.condominio,
    admin: req.auth.admin,
  };
}

function single(value) {
  return Array.isArray(value) ? value[0] : value;
}

export function parseListOptions(def, rawQuery) {
  const flatQuery = Object.fromEntries(Object.entries(rawQuery).map(([key, value]) => [key, single(value)]));
  const base = listQuerySchema.parse(flatQuery);
  if (base.sort && !(base.sort in def.sortColumns)) {
    throw badRequest(`Ordenação inválida. Use: ${Object.keys(def.sortColumns).join(', ')}.`);
  }
  const filters = {};
  for (const [name, filter] of Object.entries(def.filters ?? {})) {
    const raw = flatQuery[name];
    if (raw === undefined || raw === '') {
      continue;
    }
    const parsed = filter.schema.safeParse(raw);
    if (!parsed.success) {
      throw badRequest(`Filtro "${name}" inválido.`);
    }
    filters[name] = parsed.data;
  }
  return {
    page: base.page,
    pageSize: base.pageSize,
    search: base.q || undefined,
    sort: base.sort ?? def.defaultSort,
    order: base.order ?? def.defaultOrder ?? 'asc',
    activeState: base.ativo,
    filters,
  };
}

export function buildCrudRouter(service, { extend } = {}) {
  const router = Router({ mergeParams: true });
  const { def } = service;
  const operations = new Set(def.operations ?? ['list', 'get', 'create', 'update', 'delete', 'reactivate']);

  if (extend) {
    extend(router, service);
  }

  if (operations.has('list')) {
    router.get('/', async (req, res) => {
      const options = parseListOptions(def, req.query);
      const result = await service.list(buildContext(req), options);
      sendList(res, { ...result, page: options.page, pageSize: options.pageSize });
    });
  }

  if (operations.has('get')) {
    router.get('/:id', async (req, res) => {
      const record = await service.get(buildContext(req), parseId(req.params.id), { includeInactive: true });
      sendData(res, record);
    });
  }

  if (operations.has('create')) {
    router.post('/', async (req, res) => {
      const record = await service.create(buildContext(req), req.body ?? {});
      sendData(res, record, 201);
    });
  }

  if (operations.has('update')) {
    router.patch('/:id', async (req, res) => {
      const record = await service.update(buildContext(req), parseId(req.params.id), req.body ?? {});
      sendData(res, record);
    });
    router.put('/:id', async (req, res) => {
      const record = await service.update(buildContext(req), parseId(req.params.id), req.body ?? {}, {
        replace: true,
      });
      sendData(res, record);
    });
  }

  if (operations.has('delete')) {
    router.delete('/:id', async (req, res) => {
      const record = await service.inactivate(buildContext(req), parseId(req.params.id));
      sendData(res, record);
    });
  }

  if (operations.has('reactivate')) {
    router.post('/:id/reativar', async (req, res) => {
      const record = await service.reactivate(buildContext(req), parseId(req.params.id));
      sendData(res, record);
    });
  }

  return router;
}
