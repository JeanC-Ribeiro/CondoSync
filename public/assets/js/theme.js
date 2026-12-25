(function initTheme() {
  const STORAGE_KEY = 'condosync-tema';
  const media = window.matchMedia('(prefers-color-scheme: dark)');

  function storedPreference() {
    try {
      return localStorage.getItem(STORAGE_KEY) || 'sistema';
    } catch {
      return 'sistema';
    }
  }

  function resolve(preference) {
    if (preference === 'claro') {
      return 'light';
    }
    if (preference === 'escuro') {
      return 'dark';
    }
    return media.matches ? 'dark' : 'light';
  }

  function apply(preference) {
    const theme = resolve(preference);
    document.documentElement.setAttribute('data-bs-theme', theme);
    document.documentElement.dataset.temaPreferencia = preference;
    document.dispatchEvent(new CustomEvent('condosync:tema', { detail: { theme, preference } }));
  }

  function setPreference(preference) {
    try {
      localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      return apply(preference);
    }
    return apply(preference);
  }

  media.addEventListener('change', () => {
    if (storedPreference() === 'sistema') {
      apply('sistema');
    }
  });

  window.CondoSyncTheme = { apply, setPreference, preference: storedPreference };
  apply(storedPreference());
})();
