import { useEffect, useRef, useState } from 'react';

export function formatMeetingInsightsError(failure, phase) {
  const message = failure?.message || '实时总结更新失败';
  if (failure?.name === 'TimeoutError' || /timeout|timed out|超时/i.test(message)) {
    return phase === 'finished' ? '会议总结更新超时，请稍后重试。' : '实时总结更新超时，录音和转写会继续，请稍后重试。';
  }
  if (/Unexpected end of JSON|JSON (?:input|parse)|总结不完整|总结格式无效/i.test(message)) return '模型返回的总结不完整，请点击重试。';
  return message;
}

export function useMeetingInsights(meeting, phase) {
  const [value, setValue] = useState(meeting?.insights || null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const current = useRef({});
  current.current.meeting = meeting;
  current.current.phase = phase;
  useEffect(() => {
    const scope = { meeting, phase, disposed: false, request: null, lastAttempt: 0 };
    current.current = scope; setValue(meeting?.insights || null); setError(''); setBusy(false);
    return () => { scope.disposed = true; scope.request?.abort.abort(); };
  }, [meeting?.id]);
  const refresh = async ({ automatic = false } = {}) => {
    const scope = current.current, meta = scope.meeting;
    if (!meta?.id || !meta.segments?.length || scope.request || scope.disposed || (automatic && scope.phase !== 'recording')) return;
    const request = { abort: new AbortController() };
    scope.request = request; scope.lastAttempt = Date.now(); setBusy(true); setError('');
    try {
      // Bound the entire response, including its body. Race cancellation as well
      // as passing a signal so a late response can never restore a stopped job.
      const cancelled = new Promise((_, reject) => {
        request.abort.signal.addEventListener('abort', () => reject(request.abort.signal.reason), { once: true });
        // Allow the server its full three-minute model budget plus response overhead.
        request.timer = setTimeout(() => request.abort.abort(new DOMException('会议总结请求超时', 'TimeoutError')), 195000);
      });
      const data = await Promise.race([cancelled, (async () => {
        const response = await fetch(`/api/speech/sessions/${meta.id}/insights`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', signal: request.abort.signal });
        const body = await response.text();
        let result;
        try { result = JSON.parse(body); }
        catch { throw new Error(response.ok ? '总结接口返回内容不完整，请重试。' : `总结服务暂时不可用（HTTP ${response.status}），请稍后重试。`); }
        if (!response.ok) throw new Error(result.error || '实时总结更新失败');
        return result;
      })()]);
      if (!scope.disposed && scope.request === request) { scope.count = data.segmentCount; setValue(data); }
    } catch (failure) {
      if (!scope.disposed && scope.request === request) setError(formatMeetingInsightsError(failure, scope.phase));
    } finally {
      clearTimeout(request.timer);
      if (scope.request === request) { scope.request = null; if (!scope.disposed) setBusy(false); }
    }
  };
  useEffect(() => {
    const scope = current.current;
    if (phase !== 'recording') {
      // End/pause stops live work immediately. A later manual refresh is allowed.
      const request = scope.request;
      scope.request = null;
      request?.abort.abort();
      if (request) clearTimeout(request.timer);
      setBusy(false);
      return;
    }
    const update = () => {
      const count = scope.meeting?.segments?.length || 0;
      if (count && count !== (scope.count ?? scope.meeting?.insights?.segmentCount) && Date.now() - scope.lastAttempt >= 15000) refresh({ automatic: true });
    };
    update(); const timer = setInterval(update, 15000); return () => clearInterval(timer);
  }, [meeting?.id, phase]);
  return { value, error, busy, refresh };
}
