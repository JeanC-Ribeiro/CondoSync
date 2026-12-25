export function perfisSql(usuario = 'u', condominio = 'c') {
  return `
    (${condominio}.tipo in ('residencial', 'misto') and exists (
      select 1 from unidade_usuarios uu
        join unidades un on un.condominio_id = uu.condominio_id and un.id = uu.unidade_id
       where uu.condominio_id = ${usuario}.condominio_id and uu.usuario_id = ${usuario}.id and uu.ativo
         and un.ativo and un.tipo = 'residencial')) as perfil_morador,
    (${condominio}.tipo in ('empresarial', 'misto') and exists (
      select 1 from empresa_usuarios eu
        join empresas e on e.condominio_id = eu.condominio_id and e.id = eu.empresa_id
       where eu.condominio_id = ${usuario}.condominio_id and eu.usuario_id = ${usuario}.id and eu.ativo
         and e.ativo)) as perfil_colaborador`;
}

export function perfisDe(row) {
  const perfis = [];
  if (row.perfil_morador) perfis.push('morador');
  if (row.perfil_colaborador) perfis.push('colaborador');
  return perfis;
}

export function elegivelPara(publico, perfis) {
  if (publico === 'moradores') return perfis.includes('morador');
  if (publico === 'colaboradores') return perfis.includes('colaborador');
  return perfis.length > 0;
}
