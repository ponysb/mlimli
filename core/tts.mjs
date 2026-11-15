import { installTts, cancelTtsInstallation, removeTtsModel, checkTtsHardware } from '../plugins/local-speech/tts-runtime.mjs';
import { ttsServiceStatus, saveTtsConfiguration, streamTts } from './tts-service.mjs';

export async function ttsRoute(req, res, route, { json, readBody, synthesize = streamTts }) {
  if (!route.startsWith('/api/speech/tts/')) return false;
  if (route === '/api/speech/tts/status' && req.method === 'GET') json(res, 200, await ttsServiceStatus());
  else if (route === '/api/speech/tts/hardware' && req.method === 'POST') json(res, 200, await checkTtsHardware());
  else if (route === '/api/speech/tts/install' && req.method === 'POST') { await installTts(); json(res, 202, await ttsServiceStatus()); }
  else if (route === '/api/speech/tts/cancel' && req.method === 'POST') { await cancelTtsInstallation(); json(res, 200, await ttsServiceStatus()); }
  else if (/^\/api\/speech\/tts\/models\/[^/]+$/.test(route) && req.method === 'DELETE') { removeTtsModel(route.split('/').at(-1)); json(res, 200, await ttsServiceStatus()); }
  else if (route === '/api/speech/tts/settings' && req.method === 'PATCH') json(res, 200, await saveTtsConfiguration(await readBody(req)));
  else if (route === '/api/speech/tts/synthesize' && req.method === 'POST') {
    const body = await readBody(req), abort = new AbortController();
    const disconnected = () => { if (!res.writableEnded) abort.abort(); };
    res.on('close', disconnected);
    try {
      await synthesize(body, abort.signal, async event => {
        if (res.destroyed) return;
        if (!res.headersSent) res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
        if (res.writableLength > 2 * 1024 * 1024) throw new Error('语音读取过慢');
        res.write(JSON.stringify(event) + '\n');
      });
      if (!res.destroyed) res.end();
    } catch (error) {
      if (res.headersSent && !res.destroyed) { res.end(JSON.stringify({ type: 'error', error: error.message }) + '\n'); }
      else if (!res.destroyed) throw error;
    } finally { res.off('close', disconnected); }
  }
  else json(res, 404, { error: '朗读接口不存在' });
  return true;
}
