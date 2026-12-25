import { Router } from 'express';
import { buildContext, buildCrudRouter } from '../controllers/crudController.js';
import { parseId } from '../middlewares/tenant.js';
import { agendamentosResource, alertasResource, chamadosResource } from '../resources/chamados.js';
import { enquetesResource, eventosResource, noticiasResource } from '../resources/conteudo.js';
import { empresasResource } from '../resources/empresas.js';
import { equipesResource } from '../resources/equipes.js';
import {
  residenciasResource,
  salasResource,
  unidadesResource,
  zonasResource,
} from '../resources/estrutura.js';
import { prestadoresResource, servicosResource } from '../resources/servicos.js';
import {
  colaboradoresResource,
  funcionariosResource,
  moradoresResource,
  usuariosResource,
} from '../resources/usuarios.js';
import { visitasResource } from '../resources/visitas.js';
import { createCrudService } from '../services/crudService.js';
import { mountLinkRoutes } from '../services/linkService.js';
import {
  empresaUnidadesLinks,
  empresaUsuariosLinks,
  equipeMembrosLinks,
  unidadeUsuariosLinks,
} from '../services/links.js';
import {
  annulVote,
  changeChamadoStatus,
  listChamadoHistorico,
  listVotes,
  prestadorAtendimentos,
  registerVisitExit,
  registerVote,
  usuarioHistorico,
  zonaResumo,
} from '../services/operacaoService.js';
import { getPortalAccess, grantPortalAccess, revokePortalAccess } from '../services/portalAccountService.js';
import { sendData } from '../utils/respond.js';
import { buildArquivoRoutes } from './arquivoRoutes.js';
import { buildInsightRoutes } from './insightRoutes.js';

export const crudServices = Object.fromEntries(
  [
    usuariosResource,
    moradoresResource,
    funcionariosResource,
    colaboradoresResource,
    zonasResource,
    unidadesResource,
    residenciasResource,
    salasResource,
    empresasResource,
    equipesResource,
    visitasResource,
    prestadoresResource,
    servicosResource,
    chamadosResource,
    agendamentosResource,
    alertasResource,
    noticiasResource,
    eventosResource,
    enquetesResource,
  ].map((resource) => [resource.name, createCrudService(resource)])
);

function withHistorico(router, service) {
  router.get('/:id/historico', async (req, res) => {
    const ctx = buildContext(req);
    const usuarioId = parseId(req.params.id);
    await service.get(ctx, usuarioId, { includeInactive: true });
    sendData(res, await usuarioHistorico(ctx, usuarioId));
  });
}

function withPortalAccess(router, service) {
  const person = async (req) => {
    const ctx = buildContext(req);
    const usuarioId = parseId(req.params.id);
    await service.get(ctx, usuarioId, { includeInactive: true });
    return { ctx, usuarioId };
  };
  router.get('/:id/portal', async (req, res) => {
    const { ctx, usuarioId } = await person(req);
    sendData(res, await getPortalAccess(ctx, usuarioId));
  });
  router.post('/:id/portal', async (req, res) => {
    const { ctx, usuarioId } = await person(req);
    res.set('Cache-Control', 'no-store');
    sendData(res, await grantPortalAccess(ctx, usuarioId));
  });
  router.delete('/:id/portal', async (req, res) => {
    const { ctx, usuarioId } = await person(req);
    sendData(res, await revokePortalAccess(ctx, usuarioId));
  });
}

function withPessoa(router, service) {
  withHistorico(router, service);
  withPortalAccess(router, service);
}

const EXTENSIONS = {
  usuarios: withPessoa,
  moradores: withPessoa,
  funcionarios: withHistorico,
  colaboradores: withPessoa,
  unidades: (router) => mountLinkRoutes(router, 'usuarios', unidadeUsuariosLinks),
  residencias: (router) => mountLinkRoutes(router, 'usuarios', unidadeUsuariosLinks),
  empresas: (router) => {
    mountLinkRoutes(router, 'usuarios', empresaUsuariosLinks);
    mountLinkRoutes(router, 'unidades', empresaUnidadesLinks);
  },
  equipes: (router) => mountLinkRoutes(router, 'membros', equipeMembrosLinks),
  zonas: (router) => {
    router.get('/:id/resumo', async (req, res) => {
      sendData(res, await zonaResumo(buildContext(req), parseId(req.params.id)));
    });
  },
  prestadores: (router, service) => {
    router.get('/:id/atendimentos', async (req, res) => {
      const ctx = buildContext(req);
      const prestadorId = parseId(req.params.id);
      await service.get(ctx, prestadorId, { includeInactive: true });
      sendData(res, await prestadorAtendimentos(ctx, prestadorId));
    });
  },
  visitas: (router, service) => {
    router.post('/:id/saida', async (req, res) => {
      const ctx = buildContext(req);
      const visitaId = parseId(req.params.id);
      await registerVisitExit(ctx, visitaId, req.body);
      sendData(res, await service.get(ctx, visitaId, { includeInactive: true }));
    });
  },
  chamados: (router, service) => {
    router.post('/:id/status', async (req, res) => {
      const ctx = buildContext(req);
      const chamadoId = parseId(req.params.id);
      await changeChamadoStatus(ctx, chamadoId, req.body ?? {});
      sendData(res, await service.get(ctx, chamadoId, { includeInactive: true }));
    });
    router.get('/:id/historico', async (req, res) => {
      const ctx = buildContext(req);
      const chamadoId = parseId(req.params.id);
      await service.get(ctx, chamadoId, { includeInactive: true });
      sendData(res, await listChamadoHistorico(ctx, chamadoId));
    });
  },
  enquetes: (router, service) => {
    router.get('/:id/votos', async (req, res) => {
      const ctx = buildContext(req);
      const enqueteId = parseId(req.params.id);
      await service.get(ctx, enqueteId, { includeInactive: true });
      sendData(res, await listVotes(ctx, enqueteId));
    });
    router.post('/:id/votos', async (req, res) => {
      const ctx = buildContext(req);
      const enqueteId = parseId(req.params.id);
      await registerVote(ctx, enqueteId, req.body ?? {});
      sendData(res, await service.get(ctx, enqueteId, { includeInactive: true }), 201);
    });
    router.delete('/:id/votos/:votoId', async (req, res) => {
      const ctx = buildContext(req);
      const enqueteId = parseId(req.params.id);
      await annulVote(ctx, enqueteId, parseId(req.params.votoId));
      sendData(res, await service.get(ctx, enqueteId, { includeInactive: true }));
    });
  },
};

export function buildTenantRouter({ limiters }) {
  const router = Router({ mergeParams: true });
  for (const [name, service] of Object.entries(crudServices)) {
    router.use(`/${name}`, buildCrudRouter(service, { extend: EXTENSIONS[name] }));
  }
  router.use('/arquivos', buildArquivoRoutes({ limiters }));
  router.use('/', buildInsightRoutes({ limiters }));
  return router;
}
