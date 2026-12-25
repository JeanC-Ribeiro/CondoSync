import { z } from 'zod';
import { todayInAppZone } from '../utils/dates.js';
import { unprocessable } from '../utils/errors.js';
import { isValidCpf } from '../utils/documents.js';
import {
  enumOf,
  optionalCpfOrCnpj,
  optionalDateOnly,
  optionalEmail,
  optionalId,
  optionalPhone,
  optionalText,
  requiredText,
} from '../validators/common.js';
import { blockIfReferenced, defineResource, idFilter, mediaUrl, reference } from './shared.js';

export const TIPOS_USUARIO = { morador: 1, funcionario: 2, responsavel_empresa: 3, colaborador_empresa: 4 };

const baseFields = {
  nome: requiredText(120, 3),
  email: optionalEmail,
  telefone: optionalPhone,
  documento: optionalCpfOrCnpj,
  data_nascimento: optionalDateOnly,
  foto_arquivo_id: z.preprocess((value) => (value === '' ? null : value), z.uuid().nullable()).optional(),
  cargo: optionalText(80),
  setor_zona_id: optionalId,
  observacoes: optionalText(2000),
};

const SELECT_SQL = `
  u.id, u.tipo_usuario_id, tu.codigo as tipo_codigo, tu.nome as tipo_nome, u.nome, u.email, u.telefone,
  u.documento, u.data_nascimento, u.foto_arquivo_id, ${mediaUrl('u.foto_arquivo_id')} as foto_url,
  u.cargo, u.setor_zona_id, sz.nome as setor_nome, u.observacoes, u.ativo, u.criado_em, u.atualizado_em,
  (select string_agg(un.identificador, ', ' order by un.identificador collate ordenacao_natural)
     from unidade_usuarios uu join unidades un on un.id = uu.unidade_id
    where uu.usuario_id = u.id and uu.ativo and un.ativo) as unidades_resumo,
  (select string_agg(e.nome, ', ' order by e.nome)
     from equipe_usuarios eu join equipes e on e.id = eu.equipe_id
    where eu.usuario_id = u.id and eu.ativo and e.ativo) as equipes_resumo,
  (select string_agg(coalesce(em.nome_fantasia, em.razao_social), ', ')
     from empresa_usuarios ep join empresas em on em.id = ep.empresa_id
    where ep.usuario_id = u.id and ep.ativo and em.ativo) as empresas_resumo,
  coalesce((select case when pc.ativo then 'ativo' else 'desativado' end
     from portal_contas pc where pc.condominio_id = u.condominio_id and pc.usuario_id = u.id), 'sem_acesso') as portal_acesso`;

const FROM_SQL = `usuarios u
  join tipos_usuario tu on tu.id = u.tipo_usuario_id
  left join zonas sz on sz.condominio_id = u.condominio_id and sz.id = u.setor_zona_id`;

function validateUsuario(_db, _ctx, values) {
  if (values.data_nascimento && values.data_nascimento > todayInAppZone()) {
    throw unprocessable('Data de nascimento não pode estar no futuro.', [
      { campo: 'data_nascimento', mensagem: 'Data futura.' },
    ]);
  }
  if (values.tipo_usuario_id === TIPOS_USUARIO.morador && values.documento && !isValidCpf(values.documento)) {
    throw unprocessable('Moradores devem possuir CPF válido.', [
      { campo: 'documento', mensagem: 'Informe um CPF.' },
    ]);
  }
}

async function beforeInactivateUsuario(db, ctx, current) {
  await blockIfReferenced(db, ctx.condominioId, [
    {
      label: 'zona(s) sob sua responsabilidade',
      sql: 'select count(*)::int as total from zonas where condominio_id = $1 and responsavel_usuario_id = $2 and ativo',
      params: [current.id],
    },
    {
      label: 'equipe(s) sob sua responsabilidade',
      sql: 'select count(*)::int as total from equipes where condominio_id = $1 and responsavel_usuario_id = $2 and ativo',
      params: [current.id],
    },
    {
      label: 'serviço(s) sob sua responsabilidade',
      sql: 'select count(*)::int as total from servicos where condominio_id = $1 and responsavel_usuario_id = $2 and ativo',
      params: [current.id],
    },
    {
      label: 'empresa(s) sob sua responsabilidade',
      sql: 'select count(*)::int as total from empresas where condominio_id = $1 and responsavel_usuario_id = $2 and ativo',
      params: [current.id],
    },
  ]);
  await db.query(
    'update portal_contas set ativo = false where condominio_id = $1 and usuario_id = $2 and ativo',
    [ctx.condominioId, current.id]
  );
  await db.query(
    'delete from portal_sessoes where condominio_id = $1 and conta_id in (select id from portal_contas where condominio_id = $1 and usuario_id = $2)',
    [ctx.condominioId, current.id]
  );
  for (const table of ['unidade_usuarios', 'equipe_usuarios', 'empresa_usuarios']) {
    await db.query(
      `update ${table} set ativo = false where condominio_id = $1 and usuario_id = $2 and ativo`,
      [ctx.condominioId, current.id]
    );
  }
}

function buildUsuarioResource({ name, label, tipoIds, fixedTipo }) {
  const fields = fixedTipo
    ? baseFields
    : {
        ...baseFields,
        tipo_usuario_id: z.coerce
          .number()
          .int()
          .refine((value) => tipoIds.includes(value), 'Tipo inválido.'),
      };
  return defineResource({
    name,
    label,
    table: 'usuarios',
    alias: 'u',
    auditEntity: 'usuarios',
    selectSql: SELECT_SQL,
    fromSql: FROM_SQL,
    scopes: [
      (params) => `u.tipo_usuario_id = any(${params.add(fixedTipo ? [fixedTipo] : tipoIds)}::smallint[])`,
    ],
    createSchema: z.strictObject(fields),
    fixedValues: fixedTipo ? { tipo_usuario_id: fixedTipo } : undefined,
    references: {
      setor_zona_id: reference.zona('Setor'),
      foto_arquivo_id: reference.arquivo(['foto'], 'Foto'),
    },
    searchColumns: ['u.nome', 'u.email', 'u.documento', 'u.telefone', 'u.cargo'],
    sortColumns: {
      nome: 'u.nome',
      criado_em: 'u.criado_em',
      atualizado_em: 'u.atualizado_em',
      cargo: 'u.cargo',
    },
    defaultSort: 'nome',
    filters: {
      setor_zona_id: idFilter('u.setor_zona_id'),
      tipo: {
        schema: enumOf(Object.keys(TIPOS_USUARIO)),
        where: (p) => `tu.codigo = ${p}`,
      },
      unidade_id: {
        schema: z.coerce.number().int().positive(),
        where: (p) =>
          `exists (select 1 from unidade_usuarios uu where uu.usuario_id = u.id and uu.unidade_id = ${p} and uu.ativo)`,
      },
      portal: {
        schema: enumOf(['ativo', 'desativado', 'sem_acesso']),
        where: (p) =>
          `coalesce((select case when pc.ativo then 'ativo' else 'desativado' end from portal_contas pc
             where pc.condominio_id = u.condominio_id and pc.usuario_id = u.id), 'sem_acesso') = ${p}`,
      },
      equipe_id: {
        schema: z.coerce.number().int().positive(),
        where: (p) =>
          `exists (select 1 from equipe_usuarios eu where eu.usuario_id = u.id and eu.equipe_id = ${p} and eu.ativo)`,
      },
    },
    validate: validateUsuario,
    beforeInactivate: beforeInactivateUsuario,
  });
}

export const usuariosResource = buildUsuarioResource({
  name: 'usuarios',
  label: 'Usuário',
  tipoIds: Object.values(TIPOS_USUARIO),
});

export const moradoresResource = buildUsuarioResource({
  name: 'moradores',
  label: 'Morador',
  tipoIds: [TIPOS_USUARIO.morador],
  fixedTipo: TIPOS_USUARIO.morador,
});

export const funcionariosResource = buildUsuarioResource({
  name: 'funcionarios',
  label: 'Funcionário',
  tipoIds: [TIPOS_USUARIO.funcionario],
  fixedTipo: TIPOS_USUARIO.funcionario,
});

export const colaboradoresResource = buildUsuarioResource({
  name: 'colaboradores',
  label: 'Colaborador empresarial',
  tipoIds: [TIPOS_USUARIO.responsavel_empresa, TIPOS_USUARIO.colaborador_empresa],
});
