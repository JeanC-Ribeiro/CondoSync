import { el, icon, setChildren } from '/admin/js/dom.js';
import { label } from '/admin/js/format.js';

const list = document.getElementById('portal-list');

async function load() {
  try {
    const response = await fetch('/api/v1/publico/condominios', { headers: { Accept: 'application/json' } });
    if (!response.ok) {
      throw new Error('Falha ao carregar os portais.');
    }
    const { data } = await response.json();
    if (!data.length) {
      setChildren(
        list,
        el('p', { class: 'text-body-secondary', text: 'Nenhum portal publicado no momento.' })
      );
      return;
    }
    setChildren(
      list,
      ...data.map((portal) =>
        el(
          'div',
          { class: 'col-md-6 col-lg-4' },
          el(
            'a',
            { class: 'portal-list-card', href: `/blog/${portal.slug}` },
            el('img', { src: portal.capa_url || '/assets/img/og-condosync.png', alt: '', loading: 'lazy' }),
            el(
              'div',
              { class: 'p-3' },
              el('span', {
                class: 'badge rounded-pill text-bg-light border mb-2',
                text: label('tipo_condominio', portal.tipo),
              }),
              el('h2', { class: 'h5 mb-1', text: portal.nome }),
              el('p', {
                class: 'small text-body-secondary mb-2',
                text: portal.portal_slogan || portal.descricao || '',
              }),
              el(
                'span',
                { class: 'small' },
                icon('geo-alt', 'me-1'),
                [portal.cidade, portal.uf].filter(Boolean).join(' / ')
              )
            )
          )
        )
      )
    );
  } catch (error) {
    setChildren(list, el('div', { class: 'alert alert-danger', text: error.message }));
  }
}

load();
