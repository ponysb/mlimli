// A page can replace its initial load with a client-side navigation before
// onload. Electron rejects the original loadURL with -3 even when that new
// navigation succeeds. Only accept an observed, successfully loaded replacement.
async function loadBrowserPage(contents, url, { validateUrl, isCancelled = () => false, timeoutMs = 15000 } = {}) {
  let starts = 0, finished = false, failure, destroyed = false, redirected, completed;
  const replacement = new Promise(resolve => { redirected = resolve; });
  const terminal = new Promise(resolve => { completed = resolve; });
  const timers = [];
  const delay = milliseconds => new Promise(resolve => { timers.push(setTimeout(resolve, milliseconds)); });
  const start = (_event, _url, inPlace, main) => {
    if (!main || inPlace) return;
    starts++; finished = false;
    if (starts > 1) redirected();
  };
  const finish = () => { finished = true; completed(); };
  const fail = (_event, code, description, target, main) => {
    if (!main || code === -3) return;
    failure = Object.assign(new Error(`网页加载失败：${description}`), { code: description, errno: code });
    completed();
  };
  const destroy = () => { destroyed = true; completed(); redirected(); };
  contents.on('did-start-navigation', start);
  contents.on('did-finish-load', finish);
  contents.on('did-fail-load', fail);
  contents.on('destroyed', destroy);
  try {
    try { await contents.loadURL(url); }
    catch (error) {
      if (error.code !== 'ERR_ABORTED' && error.errno !== -3) throw error;
      if (isCancelled() || destroyed) throw error;
      // The start event for the replacement may follow the aborted-load event.
      if (starts < 2) await Promise.race([replacement, delay(100)]);
      if (starts < 2 || isCancelled() || destroyed) throw error;
      if (!finished && !failure) await Promise.race([terminal, delay(timeoutMs)]);
      if (failure) throw failure;
      if (!finished || isCancelled() || destroyed || contents.isLoadingMainFrame()) throw error;
    }
    if (isCancelled() || destroyed) throw new Error('网页导航已取消');
    validateUrl?.(contents.getURL());
  } finally {
    for (const timer of timers) clearTimeout(timer);
    contents.removeListener('did-start-navigation', start);
    contents.removeListener('did-finish-load', finish);
    contents.removeListener('did-fail-load', fail);
    contents.removeListener('destroyed', destroy);
  }
}
module.exports = { loadBrowserPage };
