export async function installResponseGate(page) {
  await page.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    const held = [];
    const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));
    let rules = [];

    window.fetch = async (input, init = {}) => {
      const url = new URL(input instanceof Request ? input.url : input, window.location.origin);
      const method = init.method ?? 'GET';
      const rule = rules.find(
        (item) => item.method === method && new RegExp(item.path).test(url.pathname + url.search)
      );
      const response = await originalFetch(input, init);
      if (!rule) {
        return response;
      }
      rules = rules.filter((item) => item !== rule);
      const readJson = response.json.bind(response);
      let open;
      let finish;
      const opened = new Promise((resolve) => {
        open = resolve;
      });
      const consumed = new Promise((resolve) => {
        finish = resolve;
      });
      response.json = async () => {
        try {
          return await readJson();
        } finally {
          nextTask().then(finish);
        }
      };
      held.push({ key: rule.path, method, open, consumed });
      await opened;
      return response;
    };

    window.responseGate = {
      hold: (path, method) => rules.push({ path, method }),
      isHeld: (path, method) => held.some((item) => item.key === path && item.method === method),
      release: async (path, method) => {
        const index = held.findIndex((item) => item.key === path && item.method === method);
        const [entry] = held.splice(index, 1);
        entry.open();
        await entry.consumed;
      },
    };
  });
}

export function hold(page, path, method = 'GET') {
  return page.evaluate(([target, verb]) => window.responseGate.hold(target, verb), [path, method]);
}

export async function waitUntilHeld(page, path, method = 'GET') {
  await page.waitForFunction(([target, verb]) => window.responseGate.isHeld(target, verb), [path, method]);
}

export function release(page, path, method = 'GET') {
  return page.evaluate(([target, verb]) => window.responseGate.release(target, verb), [path, method]);
}
