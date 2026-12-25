create collation if not exists ordenacao_natural (provider = icu, locale = 'und-u-kn-true', deterministic = true);

create index unidades_identificador_natural_idx on unidades (condominio_id, identificador collate ordenacao_natural) where ativo;
