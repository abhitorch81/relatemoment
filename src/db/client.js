// Promise wrapper around the Relate worker. exec() resolves with the wire envelope
// (engine errors arrive in envelope.error; they do not reject).
export function createDb() {
  const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  const pending = new Map();
  let next = 0;
  worker.onmessage = (e) => {
    const p = pending.get(e.data.id);
    pending.delete(e.data.id);
    p?.(e.data.envelope);
  };
  const call = (msg) => new Promise((resolve) => { const id = next++; pending.set(id, resolve); worker.postMessage({ id, ...msg }); });
  const base = new URL(import.meta.env.BASE_URL, document.baseURI).href;
  return {
    init: () => call({ type: "init", base }),
    exec: (statement, params, readOnly = false) => call({ type: "exec", statement, params, readOnly }),
  };
}
