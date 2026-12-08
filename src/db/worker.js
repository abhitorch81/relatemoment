// Owns the Relate database. The page posts {id, statement, params, readOnly}
// and gets back {id, envelope}. The engine is loaded as a static file (public/relate/).
let ready;

self.onmessage = async (event) => {
  const { id, type, base, statement, params, readOnly } = event.data;
  try {
    if (type === "init") {
      ready = (async () => {
        const relate = await import(/* @vite-ignore */ new URL("relate/relate.js", base).href);
        await relate.default();
        return new relate.RelateDb();
      })();
      await ready;
      self.postMessage({ id, envelope: { error: null, rows: [], columns: [] } });
      return;
    }
    const db = await ready;
    const t0 = performance.now();
    const raw = db.execute(statement, params ? JSON.stringify(params) : null, readOnly ? { readOnly: true } : null);
    const envelope = JSON.parse(raw);
    envelope.clientMs = performance.now() - t0;
    self.postMessage({ id, envelope });
  } catch (err) {
    self.postMessage({ id, envelope: { error: `worker error: ${err?.message ?? err}`, rows: [], columns: [] } });
  }
};
