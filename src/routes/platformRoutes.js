import { Router } from 'express';
import { rejectDemo, requireAuth, requirePlatformAdmin } from '../middlewares/auth.js';
import { parseId } from '../middlewares/tenant.js';
import { createAdmin, getAdmin, listAdmins, setAdminActive, updateAdmin } from '../services/adminService.js';
import {
  createCondominio,
  getCondominio,
  listCondominios,
  setCondominioActive,
  updateCondominio,
} from '../services/condominioService.js';
import { sendData } from '../utils/respond.js';

function includeInactive(req) {
  return req.query.ativo === 'todos';
}

export function buildCondominioRouter() {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    sendData(res, await listCondominios(req.auth.admin, { includeInactive: includeInactive(req) }));
  });
  router.post('/', requirePlatformAdmin, async (req, res) => {
    sendData(res, await createCondominio({ admin: req.auth.admin }, req.body ?? {}), 201);
  });
  router.get('/:condominioId', async (req, res) => {
    sendData(res, await getCondominio(req.auth.admin, parseId(req.params.condominioId, 'Condomínio')));
  });
  router.patch('/:condominioId', async (req, res) => {
    const id = parseId(req.params.condominioId, 'Condomínio');
    sendData(res, await updateCondominio({ admin: req.auth.admin }, id, req.body ?? {}));
  });
  router.delete('/:condominioId', requirePlatformAdmin, async (req, res) => {
    const id = parseId(req.params.condominioId, 'Condomínio');
    sendData(res, await setCondominioActive({ admin: req.auth.admin }, id, false));
  });
  router.post('/:condominioId/reativar', requirePlatformAdmin, async (req, res) => {
    const id = parseId(req.params.condominioId, 'Condomínio');
    sendData(res, await setCondominioActive({ admin: req.auth.admin }, id, true));
  });
  return router;
}

export function buildAdminRouter() {
  const router = Router();
  router.use(requirePlatformAdmin, rejectDemo());

  router.get('/', async (req, res) => {
    sendData(res, await listAdmins({ includeInactive: includeInactive(req) }));
  });
  router.post('/', async (req, res) => {
    sendData(res, await createAdmin(req.body ?? {}), 201);
  });
  router.get('/:adminId', async (req, res) => {
    sendData(res, await getAdmin(parseId(req.params.adminId, 'Administrador')));
  });
  router.patch('/:adminId', async (req, res) => {
    sendData(
      res,
      await updateAdmin(req.auth.admin, parseId(req.params.adminId, 'Administrador'), req.body ?? {})
    );
  });
  router.delete('/:adminId', async (req, res) => {
    sendData(res, await setAdminActive(req.auth.admin, parseId(req.params.adminId, 'Administrador'), false));
  });
  router.post('/:adminId/reativar', async (req, res) => {
    sendData(res, await setAdminActive(req.auth.admin, parseId(req.params.adminId, 'Administrador'), true));
  });
  return router;
}
