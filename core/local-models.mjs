import path from 'node:path';
import { LocalModelManager } from '../plugins/local-models/runtime.mjs';
import { getConfig, setConfig, applyCatalogPatch, saveConfigFile } from './llm.mjs';
import { DATA_ROOT } from './paths.mjs';
import { isLocalApiRequest } from './local-api-security.mjs';

export function localCatalogIds(entry) {
  if (!/^[a-z\d-]{10,64}$/i.test(entry.owner) || !/^[a-z\d-]+$/.test(entry.id)) throw new Error('无效的本地部署标识');
  return { providerId: `strata-${entry.owner}-${entry.id}`, modelId: `strata-model-${entry.owner}-${entry.id}` };
}
export async function updateLocalCatalog(entry, { remove = false, save, changed = () => {} } = {}) {
  const previous = structuredClone(getConfig()), { providerId, modelId } = localCatalogIds(entry);
  try {
    const cfg = getConfig();
    if (remove) {
      if (cfg.providers.some(p => p.id === providerId)) applyCatalogPatch({ action: 'delete_provider', providerId });
    } else {
      if (!/^http:\/\/127\.0\.0\.1:\d+\/v1$/.test(entry.baseUrl) || !entry.modelName) throw new Error('本地模型 API 地址或模型名称无效');
      if (!cfg.providers.some(p => p.id === providerId)) cfg.providers.push({ id: providerId });
      applyCatalogPatch({ action: 'save_provider', provider: { id: providerId, name: `PolyStrata · ${entry.name}`, protocol: 'openai-chat', baseUrl: entry.baseUrl, apiKey: entry.apiKey } });
      if (!cfg.models.some(m => m.id === modelId)) cfg.models.push({ id: modelId });
      applyCatalogPatch({ action: 'save_model', activate: false, model: { id: modelId, providerId, name: entry.name,
        model: entry.modelName, contextWindow: entry.context, pricing: { inputPer1M: 0, outputPer1M: 0 },
        capabilities: { image: false, audio: false, file: false, pdf: false } } });
    }
    await save(); changed();
  } catch (error) { setConfig(previous); throw error; }
}

let manager;
export function localModels({ configFile, onChanged } = {}) {
  if (!manager) manager = new LocalModelManager({ registryFile: path.join(DATA_ROOT, 'polystrata-local-models.json'),
    register: entry => updateLocalCatalog(entry, { save: () => saveConfigFile(configFile), changed: onChanged }),
    unregister: entry => updateLocalCatalog(entry, { remove: true, save: () => saveConfigFile(configFile), changed: onChanged }) });
  return manager;
}
export async function localModelsRoute(req, res, url, { json, readBody, configFile, onChanged } = {}) {
  if (!url.pathname.startsWith('/api/local-models')) return false;
  if (process.env.MLI_CLOUD_MODE === '1' || !isLocalApiRequest(req)) { json(res, 403, { error: '自部署模型仅允许本机同源应用管理' }); return true; }
  try {
    const service = localModels({ configFile, onChanged });
    if (req.method === 'GET' && url.pathname === '/api/local-models/status') json(res, 200, await service.status());
    else if (req.method === 'POST') {
      const body = await readBody(req);
      if (url.pathname === '/api/local-models/preflight') {
        const { models, ...plan } = service.preflight(body); json(res, 200, { ...plan, modelIds: models.map(m => m.id) });
      } else if (url.pathname === '/api/local-models/deploy') json(res, 202, await service.deploy(body));
      else if (url.pathname === '/api/local-models/pause') json(res, 200, await service.pause());
      else if (url.pathname === '/api/local-models/stop') json(res, 200, await service.stop(body.modelId));
      else if (url.pathname === '/api/local-models/remove') json(res, 200, await service.remove(body));
      else json(res, 404, { error: '自部署模型接口不存在' });
    } else json(res, 404, { error: '自部署模型接口不存在' });
  } catch (error) { json(res, 400, { error: error.message }); }
  return true;
}
export async function shutdownLocalModels() { await manager?.shutdown(); }
