import { booleanField, enumOf, optionalDateOnly, optionalText } from '../validators/common.js';
import { createLinkService, refreshOccupancy } from './linkService.js';

export const unidadeUsuariosLinks = createLinkService({
  table: 'unidade_usuarios',
  parentColumn: 'unidade_id',
  childColumn: 'usuario_id',
  parent: { table: 'unidades', label: 'Residência', where: "tipo = 'residencial'" },
  child: { table: 'usuarios', label: 'Morador', where: 'tipo_usuario_id = 1' },
  extraFields: {
    vinculo: enumOf(['proprietario', 'inquilino', 'dependente', 'responsavel']).optional(),
    principal: booleanField.optional(),
  },
  duplicateMessage: 'Este morador já está vinculado à unidade.',
  listSql: `select u.id, u.nome, u.email, u.telefone, uu.vinculo, uu.principal, uu.criado_em as vinculado_em
              from unidade_usuarios uu join usuarios u on u.id = uu.usuario_id
             where uu.condominio_id = $1 and uu.unidade_id = $2 and uu.ativo and u.ativo
             order by uu.principal desc, u.nome`,
  onLink: (db, ctx, unidadeId) => refreshOccupancy(db, ctx.condominioId, unidadeId),
  onUnlink: (db, ctx, unidadeId) => refreshOccupancy(db, ctx.condominioId, unidadeId),
});

export const empresaUsuariosLinks = createLinkService({
  table: 'empresa_usuarios',
  parentColumn: 'empresa_id',
  childColumn: 'usuario_id',
  parent: { table: 'empresas', label: 'Empresa' },
  child: { table: 'usuarios', label: 'Colaborador', where: 'tipo_usuario_id in (3, 4)' },
  extraFields: { cargo: optionalText(80), responsavel: booleanField.optional() },
  duplicateMessage: 'Este colaborador já está vinculado à empresa.',
  listSql: `select u.id, u.nome, u.email, u.telefone, eu.cargo, eu.responsavel, eu.criado_em as vinculado_em
              from empresa_usuarios eu join usuarios u on u.id = eu.usuario_id
             where eu.condominio_id = $1 and eu.empresa_id = $2 and eu.ativo and u.ativo
             order by eu.responsavel desc, u.nome`,
});

export const empresaUnidadesLinks = createLinkService({
  table: 'empresa_unidades',
  parentColumn: 'empresa_id',
  childColumn: 'unidade_id',
  parent: { table: 'empresas', label: 'Empresa' },
  child: { table: 'unidades', label: 'Sala comercial', where: "tipo = 'comercial'" },
  extraFields: { inicio: optionalDateOnly },
  duplicateMessage: 'Esta sala já está ocupada por uma empresa.',
  listSql: `select un.id, un.identificador, un.bloco, un.andar, un.area_m2, z.nome as zona_nome, eu.inicio
              from empresa_unidades eu join unidades un on un.id = eu.unidade_id join zonas z on z.id = un.zona_id
             where eu.condominio_id = $1 and eu.empresa_id = $2 and eu.ativo and un.ativo
             order by un.identificador collate ordenacao_natural`,
  onLink: (db, ctx, _empresaId, unidadeId) => refreshOccupancy(db, ctx.condominioId, unidadeId),
  onUnlink: (db, ctx, _empresaId, unidadeId) => refreshOccupancy(db, ctx.condominioId, unidadeId),
});

export const equipeMembrosLinks = createLinkService({
  table: 'equipe_usuarios',
  parentColumn: 'equipe_id',
  childColumn: 'usuario_id',
  parent: { table: 'equipes', label: 'Equipe' },
  child: { table: 'usuarios', label: 'Funcionário', where: 'tipo_usuario_id = 2' },
  extraFields: { funcao: optionalText(60) },
  duplicateMessage: 'Este funcionário já integra a equipe.',
  listSql: `select u.id, u.nome, u.email, u.telefone, u.cargo, eu.funcao, eu.criado_em as vinculado_em
              from equipe_usuarios eu join usuarios u on u.id = eu.usuario_id
             where eu.condominio_id = $1 and eu.equipe_id = $2 and eu.ativo and u.ativo
             order by u.nome`,
});
