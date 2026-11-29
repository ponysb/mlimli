// Bound asynchronous dependencies while allowing the enclosing turn to cancel them.
export function operationDeadline(parent, timeoutMs, message) {
  const controller = new AbortController();
  const abort = () => controller.abort(parent.reason);
  if (parent?.aborted) abort();
  else parent?.addEventListener('abort', abort, { once: true });
  let timer;
  const reset = (duration = timeoutMs) => {
    clearTimeout(timer);
    if (!controller.signal.aborted) timer = setTimeout(() => {
      controller.abort(Object.assign(new Error(message), { code: 'OPERATION_TIMEOUT' }));
    }, Math.min(2147483647, Math.max(1, Number(duration) || 1)));
  };
  reset();
  return { signal: controller.signal, reset, dispose() {
    clearTimeout(timer);
    parent?.removeEventListener('abort', abort);
  } };
}

export async function abortable(signal, run) {
  if (!signal) return run();
  signal.throwIfAborted();
  let abort;
  const cancelled = new Promise((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
  });
  try { return await Promise.race([cancelled, Promise.resolve().then(() => { signal.throwIfAborted(); return run(); })]); }
  finally { signal.removeEventListener('abort', abort); }
}

export async function withOperationDeadline(parent, timeoutMs, message, run) {
  const deadline = operationDeadline(parent, timeoutMs, message);
  try { return await abortable(deadline.signal, () => run(deadline.signal)); }
  finally { deadline.dispose(); }
}
