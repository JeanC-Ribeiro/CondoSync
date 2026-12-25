let routeHandler = () => {};

export function setRouteHandler(handler) {
  routeHandler = handler;
}

export function navigate(path, { replace = false } = {}) {
  const url = new URL(path, window.location.origin);
  if (url.pathname + url.search === window.location.pathname + window.location.search && !replace) {
    routeHandler(url);
    return;
  }
  if (replace) {
    window.history.replaceState({}, '', url.pathname + url.search);
  } else {
    window.history.pushState({}, '', url.pathname + url.search);
  }
  routeHandler(url);
}

export function startRouter() {
  document.addEventListener('click', (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    const anchor = event.target.closest('a[href]');
    if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) {
      return;
    }
    const url = new URL(anchor.href, window.location.origin);
    if (
      url.origin !== window.location.origin ||
      !url.pathname.startsWith('/admin') ||
      url.pathname.startsWith('/admin/login')
    ) {
      return;
    }
    event.preventDefault();
    navigate(url.pathname + url.search);
  });
  window.addEventListener('popstate', () => routeHandler(new URL(window.location.href)));
  routeHandler(new URL(window.location.href));
}
