import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { MODELS, controlAsset, catalog, release, modelById, validateContext, setupArgs } from '../plugins/local-models/catalog.mjs';
import { validateRoutes, sourcesFor, rankSources, createDownloadGateway } from '../plugins/local-models/network.mjs';
import { LocalModelManager, ownedPath, parseResult, runProcess } from '../plugins/local-models/runtime.mjs';
import { assessHardware } from '../plugins/local-models/hardware.mjs';
import { contextChoices, contextLabel } from '../shared/local-model-context.mjs';
import { updateLocalCatalog, localModelsRoute } from '../core/local-models.mjs';
import { getConfig, setConfig } from '../core/llm.mjs';

const hardware = async () => ({ supported: true, platform: 'linux', arch: 'x64', memoryGB: 64, gpu: { memoryGB: 12 }, dependencies: [] });
function fixture(t, extra = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mli-strata-test-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const manager = new LocalModelManager({ registryFile: path.join(directory, 'registry.json'), defaultDirectory: directory,
    hardware, disk: root => ({ path: root, freeBytes: 1e12, totalBytes: 1e12, fat32: false }), ...extra });
  return { directory, manager };
}
const request = response => async () => ({ response, close: async () => {} });

test('pinned standalone Python archives exist for supported desktop platforms; unsupported platforms cannot get another binary', () => {
  for (const [platform, arch] of [['darwin', 'arm64'], ['win32', 'x64'], ['linux', 'x64'], ['linux', 'arm64']]) {
    const asset = controlAsset(platform, arch);
    assert.ok(asset); assert.match(asset.digest, /^sha256:[a-f\d]{64}$/); assert.ok(asset.size > 1000000);
  }
  assert.equal(controlAsset('darwin', 'x64'), undefined);
  assert.equal(controlAsset('win32', 'arm64'), undefined);
  const args = setupArgs(MODELS[0], { dataDir: '/tmp/example', port: 19000 });
  assert.ok(args.includes('--no-start')); assert.ok(args.includes('--yes')); assert.ok(!args.includes('--restart'));
});

test('source rewriting preserves fixed HF revisions, and rejects credentials and unrelated downloads', () => {
  const revision = 'a'.repeat(40), url = `https://huggingface.co/unsloth/model/resolve/${revision}/weights.gguf`;
  const sources = sourcesFor(url);
  assert.ok(sources[0].url.includes(revision));
  assert.match(sources.at(-1).url, /modelscope\.cn\/models\/unsloth\/model\/resolve\/master\/weights.gguf/);
  assert.throws(() => sourcesFor('https://example.com/file'));
  assert.throws(() => validateRoutes({ github: ['https://user:secret@example.com'], huggingface: ['https://example.com'] }));
  assert.throws(() => validateRoutes({ github: ['http://example.com'], huggingface: ['https://example.com'] }));
});

test('range probes reject HTML pages and zero-byte responses and honor cancellation', async () => {
  const sources = [{ name: 'bad', url: 'https://bad.test' }, { name: 'good', url: 'https://good.test' }];
  let asked;
  const ranked = await rankSources(sources, { request: async (url, options) => {
    asked = options.headers.Range;
    return { response: url.includes('bad') ? new Response('<html/>', { headers: { 'content-type': 'text/html' } }) : new Response(new Uint8Array(100)), close: async () => {} };
  } });
  assert.equal(ranked.length, 1); assert.equal(ranked[0].name, 'good'); assert.equal(asked, 'bytes=0-65535');
  assert.deepEqual(await rankSources([sources[0]], { request: request(new Response('')) }), []);
  const controller = new AbortController(); controller.abort(new Error('stop'));
  await assert.rejects(rankSources(sources, { signal: controller.signal }), /stop/);
});

test('loopback transport keeps Range and Content-Range, and retries a failed route', async t => {
  let actual = 0;
  const seen = [];
  const gateway = await createDownloadGateway({ routes: { github: ['https://a.test', 'https://b.test'], huggingface: ['https://a.test', 'https://b.test'] },
    request: async (url, options) => {
      seen.push({ url, range: options.headers.Range });
      if (options.headers.Range === 'bytes=0-65535') return { response: new Response('test'), close: async () => {} };
      actual++;
      if (actual === 1) throw new Error('connection failed');
      return { response: new Response('rest', { status: 206, headers: { 'content-range': 'bytes 4-7/8', 'content-length': '4' } }), close: async () => {} };
    } });
  t.after(() => gateway.close());
  const response = await fetch(`${gateway.base}/unsloth/test/resolve/${'a'.repeat(40)}/weights.gguf`, { headers: { Range: 'bytes=4-' } });
  assert.equal(response.status, 206); assert.equal(response.headers.get('content-range'), 'bytes 4-7/8'); assert.equal(await response.text(), 'rest');
  assert.equal(actual, 2); assert.equal(seen.at(-1).range, 'bytes=4-');
  const denied = await fetch(gateway.base + '/../../evil'); assert.equal(denied.status, 502);
});

test('disk checks block insufficient space, FAT32, unknown models and relative storage paths', t => {
  const { manager } = fixture(t);
  assert.throws(() => manager.preflight({ modelIds: ['unknown'] }), /不支持/);
  assert.throws(() => manager.preflight({ modelIds: [MODELS[0].id], directory: 'relative' }), /绝对路径/);
  manager.disk = () => ({ freeBytes: 1024, fat32: false });
  assert.throws(() => manager.preflight({ modelIds: [MODELS[0].id] }), /空间不足/);
  manager.disk = () => ({ freeBytes: 1e12, fat32: true });
  assert.throws(() => manager.preflight({ modelIds: [MODELS[0].id] }), /FAT32/);
  assert.equal(assessHardware({ supported: true, memoryGB: 16, platform: 'linux', gpu: { memoryGB: 4 } }, MODELS[0]).recommended, false);
});

test('owned paths reject traversal, dangling symlinks and symlinks outside the installation', t => {
  const { directory, manager } = fixture(t); const root = manager.prepareRoot(path.join(directory, 'install'));
  assert.throws(() => ownedPath(root, '../outside'), /越界/);
  fs.symlinkSync(directory, path.join(root, 'outside'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => ownedPath(root, 'outside/test'), /外部/);
  fs.symlinkSync(path.join(directory, 'missing'), path.join(root, 'dangling'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => ownedPath(root, 'dangling/new'), /失效/);
});

test('restarting the manager turns interrupted jobs into resumable paused tasks and hides credentials', async t => {
  const { directory, manager } = fixture(t);
  manager.data.models[MODELS[0].id] = { id: MODELS[0].id, state: 'downloading', apiKey: 'secret', logs: [], context: 32768 };
  manager.persist();
  const restarted = new LocalModelManager({ registryFile: path.join(directory, 'registry.json'), hardware });
  const status = await restarted.status();
  assert.equal(status.models[0].state, 'paused'); assert.equal(status.models[0].apiKey, undefined);
});

test('a successful Strata exit without a serving engine never registers an API', async t => {
  let registered = 0;
  const { directory, manager } = fixture(t, { register: async () => registered++, run: async () => '{"ok":true,"serving":false,"message":"no compatible engine"}' });
  manager.ensureRuntime = async () => ({ root: directory, python: 'fake', entry: 'fake.py' });
  manager.installAndStart = async () => { const result = parseResult(await manager.run()); if (result.serving === false) throw new Error(result.message); };
  manager.stopEntry = async entry => { entry.running = false; };
  await manager.deploy({ modelIds: [MODELS[0].id] });
  await manager.active.promise;
  assert.equal(registered, 0); assert.equal(manager.data.models[MODELS[0].id].state, 'error');
  assert.match(manager.data.models[MODELS[0].id].error, /no compatible engine/);
});

test('deployment validates real API responses before registration; repeated deployments keep one installation', async t => {
  let registrations = 0, server;
  const { directory, manager } = fixture(t, { register: async entry => { registrations++; assert.equal(entry.modelName, 'verified-model'); },
    run: async () => {
      const entry = manager.data.models[MODELS[0].id];
      server = http.createServer((req, res) => {
        assert.equal(req.headers.authorization, `Bearer ${entry.apiKey}`);
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(req.url.endsWith('/models') ? { data: [{ id: 'verified-model' }] } : { choices: [{ message: { content: 'ok' } }] }));
      });
      await new Promise(resolve => server.listen(entry.port, '127.0.0.1', resolve));
      return '{"ok":true}';
    } });
  t.after(async () => { if (server?.listening) await new Promise(resolve => server.close(resolve)); });
  manager.ensureRuntime = async () => ({ root: directory, python: 'fake', entry: 'fake.py' });
  manager.installAndStart = async () => { const result = parseResult(await manager.run()); if (result.serving === false) throw new Error(result.message); };
  manager.stopEntry = async entry => { if (server?.listening) await new Promise(resolve => server.close(resolve)); entry.running = false; entry.state = 'stopped'; };
  for (let i = 0; i < 2; i++) { await manager.deploy({ modelIds: [MODELS[0].id] }); await manager.active.promise; assert.equal(manager.data.models[MODELS[0].id].state, 'ready'); }
  assert.equal(registrations, 2); assert.equal(Object.keys(manager.data.models).length, 1);
  assert.equal((await manager.status()).models[0].apiKey, undefined);
});

test('pause aborts a pending subprocess and retains partial files for resume', async t => {
  const { manager } = fixture(t);
  manager.ensureRuntime = async (entry, signal) => {
    const partial = ownedPath(manager.assertRoot(), 'partial-test'); fs.writeFileSync(partial, 'partial');
    await delay(30000, undefined, { signal });
  };
  manager.stopEntry = async () => {};
  await manager.deploy({ modelIds: [MODELS[0].id] });
  await delay(20); await manager.pause();
  assert.equal(manager.data.models[MODELS[0].id].state, 'paused');
  assert.equal(fs.readFileSync(ownedPath(manager.assertRoot(), 'partial-test'), 'utf8'), 'partial');
  assert.equal(manager.active, null);
});

test('full uninstall removes only owned files and keeps unknown files and the chosen parent', async t => {
  let removed = 0;
  const { directory, manager } = fixture(t, { unregister: async () => removed++ });
  const root = manager.prepareRoot(path.join(directory, 'install'));
  manager.data.models[MODELS[0].id] = { id: MODELS[0].id, state: 'stopped' };
  fs.mkdirSync(ownedPath(root, 'models/' + MODELS[0].id), { recursive: true });
  fs.writeFileSync(ownedPath(root, 'models/' + MODELS[0].id + '/weights.gguf'), 'weights');
  fs.writeFileSync(path.join(root, 'user-notes.txt'), 'keep');
  await manager.remove({ kind: 'all' });
  assert.equal(removed, 1); assert.equal(fs.existsSync(path.join(root, 'models')), false);
  assert.equal(fs.readFileSync(path.join(root, 'user-notes.txt'), 'utf8'), 'keep'); assert.ok(fs.existsSync(directory));
});

test('catalog registration is idempotent, preserves active selection, and rolls back failed saves', async () => {
  const previous = getConfig();
  setConfig({ providers: [{ id: 'test-provider', protocol: 'openai-chat', name: 'existing', baseUrl: 'http://127.0.0.1:1234/v1' }],
    models: [{ id: 'existing', providerId: 'test-provider', model: 'existing', contextWindow: 32768 }], activeModelId: 'existing' });
  try {
    const entry = { owner: '12345678-1234-1234-1234-123456789abc', id: MODELS[0].id, name: 'local', baseUrl: 'http://127.0.0.1:19999/v1', apiKey: 'test-key', modelName: 'real', context: 32768 };
    await updateLocalCatalog(entry, { save: async () => {} }); await updateLocalCatalog(entry, { save: async () => {} });
    assert.equal(getConfig().models.filter(m => m.model === 'real').length, 1); assert.equal(getConfig().activeModelId, 'existing');
    const before = structuredClone(getConfig());
    await assert.rejects(updateLocalCatalog({ ...entry, baseUrl: 'http://127.0.0.1:20000/v1' }, { save: async () => { throw new Error('disk full'); } }), /disk full/);
    assert.deepEqual(getConfig(), before);
    await updateLocalCatalog(entry, { remove: true, save: async () => {} }); assert.equal(getConfig().models.length, 1);
  } finally { setConfig(previous); }
});

test('remote and cross-origin requests cannot invoke local install operations', async () => {
  for (const req of [{ headers: { host: 'evil.test' }, socket: { remoteAddress: '127.0.0.1' } },
    { headers: { host: 'localhost:10860', origin: 'https://evil.test' }, socket: { remoteAddress: '127.0.0.1' } }]) {
    let status;
    assert.equal(await localModelsRoute(req, {}, new URL('http://localhost/api/local-models/deploy'), { json: (_res, code) => { status = code; } }), true);
    assert.equal(status, 403);
  }
});

test('process cancellation terminates the owned child, and invalid CLI output is rejected', async () => {
  const controller = new AbortController();
  const operation = runProcess(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { signal: controller.signal });
  controller.abort(new Error('paused'));
  await assert.rejects(operation, /paused/);
  assert.throws(() => parseResult('not json'), /没有返回/);
});


test('the pinned upstream catalog exposes all 77 PolyStrata variants from both engine paths', () => {
  assert.equal(catalog.sourceCommit, release.sourceCommit);
  assert.equal(release.repository, 'simplexai-labs/PolyStrata');
  assert.equal(new Set(MODELS.map(m => m.family)).size, 22);
  assert.equal(new Set(MODELS.map(m => m.id)).size, 77);
  for (const family of ['glm', 'deepseek', 'lfm25', 'qwen36', 'clover', 'ornith', 'gemma4', 'tiel', 'minicpmv', 'inkling']) assert.ok(MODELS.some(m => m.family === family && m.engine === 'strata-poly'));
  assert.ok(MODELS.some(m => m.quant === 'UD-IQ4_XS-v31'));
  for (const model of MODELS) {
    assert.ok(model.downloadGB > 0 && model.ramGB > 0);
    const args = setupArgs(model, { dataDir: '/tmp/example', port: 19000 });
    assert.equal(args[args.indexOf('--family') + 1], model.family);
    assert.equal(args[args.indexOf('--model') + 1], model.quant);
  }
  assert.ok(modelById('hy4-flash-sq-64').downloadGB > 129, 'Engram must count toward the download and disk plan');
  assert.equal(modelById('nvfp4-nvfp4-qad').prepareGB, 110);
  for (const source of Object.values(catalog.nativeSources)) assert.match(source.revision, /^[a-f0-9]{40}$/);
});

test('context presets, custom token counts and per-family limits are enforced by deployment preflight', t => {
  const { manager } = fixture(t);
  const qwen = modelById('qwen-q2'), hy4 = modelById('hy4-flash-sq-64'), inkling = modelById('inkling-ud-q4-k-xl');
  for (const context of [131072, 204800, 262144, 393216, 524288, 750000]) {
    assert.equal(manager.preflight({ modelIds: [qwen.id], context }).context, context);
  }
  assert.equal(manager.preflight({ modelIds: [inkling.id], context: 131072 }).context, 131072);
  assert.equal(validateContext(12345, [qwen]), 12345);
  assert.ok(contextChoices([inkling]).includes(1048576));
  assert.equal(manager.preflight({ modelIds: [inkling.id], context: 1048576 }).context, 1048576);
  assert.ok(contextChoices([hy4]).every(c => c <= 131072));
  assert.ok(contextChoices([hy4, inkling]).every(c => c <= 131072));
  assert.equal(contextLabel(1048576), '1M'); assert.equal(contextLabel(204800), '200K');
  assert.throws(() => manager.preflight({ modelIds: [hy4.id, inkling.id], context: 262144 }), /128K/);
  assert.throws(() => manager.preflight({ modelIds: [inkling.id], context: 1048577 }), /1M/);
  for (const context of [0, -1, 1023, 8192.5, NaN, Infinity, 'invalid', 2147483648]) {
    assert.throws(() => manager.preflight({ modelIds: [qwen.id], context }), /整数/);
  }
});

test('model-specific hardware restrictions block incompatible deployment before any installation is written', async t => {
  const { manager } = fixture(t, { hardware: async () => ({ supported: true, platform: 'darwin', memoryGB: 16, gpu: { backend: 'metal', memoryGB: 16 } }) });
  assert.equal(assessHardware(await manager.hardware(), modelById('inkling-ud-q4-k-xl')).supported, true);
  assert.equal(assessHardware(await manager.hardware(), modelById('nvfp4-nvfp4')).supported, false);
  assert.equal(assessHardware(await manager.hardware(), modelById('qwen36-ud-q4-k-m')).supported, true);
  await assert.rejects(manager.deploy({ modelIds: ['nvfp4-nvfp4'] }), /NVIDIA/);
  // Qwen3.6 now uses PolyStrata's native Metal path on macOS.
  assert.equal(manager.data.root, undefined);
});

test('native model families and NVIDIA sources use the same pinned mirror gateway', async t => {
  const { manager } = fixture(t);
  manager.prepareRoot(path.join(manager.defaultDirectory, 'install'));
  const env = manager.environment({ id: 'inkling-ud-q4-k-xl', apiKey: 'test' }, { base: 'http://127.0.0.1:19001', feed: 'http://127.0.0.1:19001/feed' });
  for (const name of ['STRATA_HY4_SOURCE']) {
    assert.match(env[name], /^http:\/\/127\.0\.0\.1:19001\//);
    const sources = sourcesFor(env[name].replace('http://127.0.0.1:19001', 'https://huggingface.co') + '/weights.strata');
    assert.equal(sources.length, 3); assert.match(sources[0].url, /hf-mirror/); assert.match(sources[0].url, /resolve\/[a-f0-9]{40}\//);
  }
  assert.equal(sourcesFor('https://huggingface.co/Maximilian228/Qwen3.8-Flash-Next-NVFP4-GPTQ-Strata/resolve/' + 'a'.repeat(40) + '/pack/experts.bin').length, 3);
  assert.throws(() => sourcesFor('https://huggingface.co/strata-engine/Inkling-2-Mini-Strata/resolve/main/weights.strata'));
});

test('PolyStrata source, Python and engine archives all use the configurable GitHub routes', () => {
  for (const asset of [release.sourceAsset, ...release.pythonAssets, ...release.engineAssets]) {
    const routes = sourcesFor(asset.browser_download_url);
    assert.equal(routes.length, 3);
    assert.ok(routes.every(route => route.url.endsWith(new URL(asset.browser_download_url).pathname)));
    assert.match(asset.digest, /^sha256:[a-f0-9]{64}$/);
  }
});

test('PolyStrata setup owns its virtual environment, uses the selected family, and protects the server config', async t => {
  const { EventEmitter } = await import('node:events');
  const calls = [];
  const { directory, manager } = fixture(t, { run: async (file, args, options) => {
    calls.push({ file, args, options });
    if (args.some(arg => path.basename(arg) === 'setup.py')) {
      assert.equal(options.env.STRATA_CONTROL_INSTALL, '0');
      fs.writeFileSync(path.join(options.cwd, 'strata-test.json'), JSON.stringify({ model: 'fixture', args: [], host: '0.0.0.0' }));
    }
    return 'ok';
  } });
  manager.prepareRoot(path.join(directory, 'install'));
  const source = path.join(directory, 'source'); fs.mkdirSync(path.join(source, 'terminal'), { recursive: true });
  fs.writeFileSync(path.join(source, '.mli-source.json'), JSON.stringify({ commit: release.sourceCommit }));
  manager.ensureSource = async () => source;
  const model = modelById('qwen36-ud-q3-k-m');
  const entry = { id: model.id, port: 19882, context: 32768, apiKey: 'private-api-key' };
  manager.data.models[entry.id] = entry;
  manager.spawnServer = (python, args, options) => {
    assert.ok(python.split(path.sep).includes('venv'));
    assert.ok(args.some(arg => arg.endsWith(path.join('local-models', 'serve.py'))));
    assert.ok(args.includes('127.0.0.1')); assert.ok(!args.includes(entry.apiKey));
    const child = new EventEmitter(); child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
    queueMicrotask(() => child.emit('spawn')); return child;
  };
  await manager.installAndStart(model, entry, { python: '/managed/python' }, manager.environment(entry), new AbortController().signal);
  const setup = calls.find(call => call.args.some(arg => path.basename(arg) === 'setup.py'));
  assert.equal(setup.args[setup.args.indexOf('--family') + 1], 'qwen36');
  assert.equal(setup.args[setup.args.indexOf('--model') + 1], model.quant);
  assert.ok(setup.args.includes('--no-start'));
  const config = JSON.parse(fs.readFileSync(path.join(setup.options.cwd, 'strata-test.json'), 'utf8'));
  assert.equal(config.host, '127.0.0.1'); assert.equal(config.api_key, entry.apiKey);
  assert.equal(config.parallel, 1); assert.equal(config.open_browser, false);
  assert.ok(calls.some(call => call.args.includes('venv') && call.args.includes('--copies')));
});

test('uninstalling PolyStrata dependencies keeps weights and leaves other applications alone', async t => {
  const { directory, manager } = fixture(t); const root = manager.prepareRoot(path.join(directory, 'install'));
  const model = MODELS[0]; manager.data.models[model.id] = { id: model.id, state: 'stopped' };
  for (const folder of ['application', 'application.incoming', 'venv', 'pip-cache', 'data']) {
    const target = ownedPath(root, `models/${model.id}/${folder}`); fs.mkdirSync(target, { recursive: true }); fs.writeFileSync(path.join(target, 'fixture'), 'keep weights');
  }
  await manager.remove({ kind: 'runtime' });
  assert.ok(fs.existsSync(ownedPath(root, `models/${model.id}/data/fixture`)));
  for (const folder of ['application', 'venv', 'pip-cache']) assert.ok(!fs.existsSync(ownedPath(root, `models/${model.id}/${folder}`)));
});
