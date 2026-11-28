import fs from 'node:fs';
export const release = JSON.parse(fs.readFileSync(new URL('./release.json', import.meta.url), 'utf8'));
export const catalog = JSON.parse(fs.readFileSync(new URL('./catalog-data.json', import.meta.url), 'utf8'));
if (catalog.sourceCommit !== release.sourceCommit) throw new Error('PolyStrata 模型目录与运行时版本不一致');
export const MODELS = catalog.models;
export { validateContext } from '../../shared/local-model-context.mjs';
export const modelById = id => { const model = MODELS.find(m => m.id === id); if (!model) throw new Error('不支持的自部署模型'); return model; };
export function controlAsset(platform = process.platform, arch = process.arch) {
  return release.pythonAssets.find(asset => asset.platform === `${platform}-${arch}`);
}
export function setupArgs(model, { dataDir, port, context = 32768 }) {
  return ['--family', model.family, '--model', model.quant, '--data-dir', dataDir,
    '--context', String(context), '--port', String(port), '--vision', 'no', '--mtp', 'off', '--yes', '--no-start'];
}
