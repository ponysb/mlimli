import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setConfig, getConfig, applyCatalogPatch, providerInfo, publicSettings, buildRequest, providerSecret, providerPresets } from '../core/llm.mjs';

const example = fs.readFileSync(new URL('../config.example.json', import.meta.url), 'utf8');

test('provider forms and connection details do not offer environment-variable configuration', () => {
  const source = fs.readFileSync(new URL('../react/src/main.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /apiKeyEnv|环境变量|OPENAI_API_KEY/);
  assert.match(source, /type=\{showProviderKey \? "text" : "password"\}/);
  assert.match(source, /provider-key-toggle/);
  assert.match(source, /<small>API 地址<\/small>/);
  assert.match(source, /<small>API Key<\/small>/);
  assert.match(source, /provider-request-preview/);
  assert.ok(providerPresets().some(item => item.id === 'gemini'));
  assert.ok(JSON.parse(example).providers.every(provider => !Object.hasOwn(provider, 'apiKeyEnv')));
});

test('saving providers without the removed field keeps existing direct keys and legacy credentials', () => {
  const config = JSON.parse(example);
  const provider = config.providers[0];
  provider.apiKey = 'fixture-secret';
  provider.apiKeyEnv = 'MLI_SETTINGS_FIXTURE_KEY';
  setConfig(config);
  applyCatalogPatch({ action: 'save_provider', provider: { id: provider.id, name: 'Updated', protocol: 'mock', baseUrl: provider.baseUrl, apiKey: '' } });
  const saved = getConfig().providers.find(item => item.id === provider.id);
  assert.equal(saved.apiKey, 'fixture-secret');
  assert.equal(saved.apiKeyEnv, 'MLI_SETTINGS_FIXTURE_KEY');
  assert.equal(saved.name, 'Updated');
  assert.equal(providerInfo().hasKey, true);
});

test('new providers use direct API keys without creating an environment-variable field', () => {
  setConfig(JSON.parse(example));
  const result = applyCatalogPatch({ action: 'save_provider', provider: { name: 'Direct', protocol: 'openai-chat', baseUrl: 'https://example.invalid/v1', apiKey: 'fixture-secret' } });
  const saved = getConfig().providers.find(item => item.id === result.provider.id);
  assert.ok(!Object.hasOwn(saved, 'apiKeyEnv'));
  assert.equal(saved.apiKey, 'fixture-secret');
  assert.equal(result.provider.hasKey, true);
  assert.ok(!JSON.stringify(publicSettings()).includes('fixture-secret'));
});

test('provider addresses normalize by protocol and Gemini requests use the native endpoint', () => {
  setConfig(JSON.parse(example));
  const openai = applyCatalogPatch({ action: 'save_provider', provider: { name: 'OpenAI no version', protocol: 'openai-chat', baseUrl: 'https://proxy.example/api', apiKey: 'openai-secret' } }).provider;
  assert.equal(openai.baseUrl, 'https://proxy.example/api/v1');
  const openaiVersioned = applyCatalogPatch({ action: 'save_provider', provider: { name: 'OpenAI versioned', protocol: 'openai-chat', baseUrl: 'https://proxy.example/v1', apiKey: 'openai-secret' } }).provider;
  assert.equal(openaiVersioned.baseUrl, 'https://proxy.example/v1');
  const gemini = applyCatalogPatch({ action: 'save_provider', provider: { name: 'Gemini', protocol: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com', apiKey: 'gemini-secret' } }).provider;
  assert.equal(gemini.baseUrl, 'https://generativelanguage.googleapis.com/v1beta');
  const request = buildRequest(gemini, { model: 'gemini-2.5-flash', capabilities: {} }, [{ role: 'user', content: '你好' }], '', [], false);
  assert.equal(request.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
  assert.deepEqual(request.body.contents, [{ role: 'user', parts: [{ text: '你好' }] }]);
  const toolRequest = buildRequest(gemini, { model: 'gemini-2.5-flash', capabilities: {} }, [
    { role: 'assistant', toolCalls: [{ id: 'call-1', name: 'lookup', args: { q: 'x' } }] },
    { role: 'tool', toolCallId: 'call-1', content: 'ok' },
  ], '', [{ name: 'lookup', description: '查询', parameters: { type: 'object', properties: {} } }], false);
  assert.equal(toolRequest.body.contents[1].parts[0].functionResponse.name, 'lookup');
});

test('provider edit can read the complete key without exposing it in public settings', () => {
  const config = JSON.parse(example);
  const originalId = config.providers[0].id;
  config.providers[0].apiKey = 'complete-provider-secret';
  setConfig(config);
  const provider = getConfig().providers.find(item => item.id === originalId);
  assert.deepEqual(providerSecret(provider.id), { providerId: provider.id, apiKey: 'complete-provider-secret' });
  assert.ok(!JSON.stringify(publicSettings()).includes('complete-provider-secret'));
});

test('model input capabilities survive saving and partial edits', () => {
  const config = JSON.parse(example), model = config.models[0];
  model.capabilities = { image: true, thinking: true };
  setConfig(config);
  const saved = applyCatalogPatch({ action: 'save_model', model: { ...model, capabilities: { file: true, pdf: true, audio: false } } }).model;
  assert.deepEqual(saved.capabilities, { image: true, thinking: true, file: true, pdf: true, audio: false });
  const edited = applyCatalogPatch({ action: 'save_model', model: { ...saved, capabilities: { file: false } } }).model;
  assert.equal(edited.capabilities.file, false);
  assert.equal(edited.capabilities.pdf, true);
  assert.equal(edited.capabilities.image, true);
});
