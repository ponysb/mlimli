import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildCurrentPlatform, ensureGenOffice } from '../scripts/ensure-genoffice.mjs';
import { assertNativeTarget, prepareNativeExecutable } from '../scripts/genoffice-native.mjs';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mli-office-prepare-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const active = path.join(root, 'resources/genoffice');
  const cache = (platform, arch) => path.join(root, '.cache/genoffice', `${platform}-${arch}`);
  function write(directory, platform, arch, marker = 'fixture') {
    const files = ['main/runtime.cjs', 'wasm/pdfium.wasm', 'wasm/hb-subset.wasm'];
    for (const type of ['docs', 'sheets', 'slides', 'pdf']) files.push(`main/${type}.cjs`, `${type}/renderer/index.html`, `${type}/preload/index.js`);
    files.push(`sheets/native/${platform === 'win32' ? 'xlsx-sidecar.exe' : 'xlsx-sidecar'}`);
    for (const file of files) {
      fs.mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
      fs.writeFileSync(path.join(directory, file), marker);
    }
    fs.writeFileSync(path.join(directory, 'BUILD.json'), JSON.stringify({ format: 1, platform, arch, modules: ['docs', 'sheets', 'slides', 'pdf'] }));
  }
  const options = { root, platform: 'win32', arch: 'x64', probe() {}, log() {}, build() { assert.fail('unexpected build'); } };
  return { root, active, cache, write, options };
}

test('first platform build installs dependencies using a project-local npm cache', t => {
  const f = fixture(t);
  const source = path.join(f.root, 'vendor/genoffice');
  fs.mkdirSync(source, { recursive: true });
  fs.writeFileSync(path.join(source, 'package.json'), '{}');
  fs.writeFileSync(path.join(source, 'package-lock.json'), '{}');
  const output = path.join(f.root, 'build-output');
  const calls = [];
  buildCurrentPlatform(output, f.root, { runCommand(...args) { calls.push(args); } });
  assert.equal(calls.length, 2);
  assert.equal(calls[0][0], process.platform === 'win32' ? 'npm.cmd' : 'npm');
  assert.deepEqual(calls[0][1], ['ci', '--ignore-scripts', '--cache', path.join(f.root, '.cache/npm')]);
  assert.equal(calls[0][2], source);
  assert.equal(calls[1][3].GENOFFICE_OUTPUT, output);
});

test('switching platforms restores each separate cache without rebuilding', t => {
  const f = fixture(t);
  f.write(f.active, 'darwin', 'arm64', 'mac');
  f.write(f.cache('win32', 'x64'), 'win32', 'x64', 'windows');
  ensureGenOffice(f.options);
  assert.equal(fs.readFileSync(path.join(f.active, 'main/docs.cjs'), 'utf8'), 'windows');
  assert.equal(fs.readFileSync(path.join(f.cache('darwin', 'arm64'), 'main/docs.cjs'), 'utf8'), 'mac');
  ensureGenOffice({ ...f.options, platform: 'darwin', arch: 'arm64' });
  assert.equal(fs.readFileSync(path.join(f.active, 'main/docs.cjs'), 'utf8'), 'mac');
});

test('switching platforms refreshes a complete cache from the latest active build', t => {
  const f = fixture(t);
  f.write(f.active, 'darwin', 'arm64', 'rebuilt mac');
  f.write(f.cache('darwin', 'arm64'), 'darwin', 'arm64', 'old mac');
  f.write(f.cache('win32', 'x64'), 'win32', 'x64', 'windows');
  ensureGenOffice(f.options);
  ensureGenOffice({ ...f.options, platform: 'darwin', arch: 'arm64' });
  assert.equal(fs.readFileSync(path.join(f.active, 'main/docs.cjs'), 'utf8'), 'rebuilt mac');
  assert.deepEqual(fs.readdirSync(path.join(f.root, '.cache/genoffice')), ['darwin-arm64', 'win32-x64']);
});

test('a failed first build preserves active resources and removes staging and lock', t => {
  const f = fixture(t);
  f.write(f.active, 'darwin', 'arm64', 'mac');
  assert.throws(() => ensureGenOffice({ ...f.options, build(directory) {
    fs.writeFileSync(path.join(directory, 'partial'), 'interrupted');
    throw new Error('simulated compiler failure');
  } }), /simulated compiler failure/);
  assert.equal(fs.readFileSync(path.join(f.active, 'main/docs.cjs'), 'utf8'), 'mac');
  assert.deepEqual(fs.readdirSync(path.join(f.root, '.cache/genoffice')), ['darwin-arm64']);
});

test('first build is validated before activation and reused on later starts', t => {
  const f = fixture(t);
  f.write(f.active, 'darwin', 'arm64');
  let builds = 0;
  const options = { ...f.options, build(directory) { builds++; f.write(directory, 'win32', 'x64'); } };
  ensureGenOffice(options);
  ensureGenOffice(options);
  assert.equal(builds, 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(f.active, 'BUILD.json'))).platform, 'win32');
});

test('wrong-architecture build and unusable native runtime cannot replace the active package', t => {
  const f = fixture(t);
  f.write(f.active, 'darwin', 'arm64', 'mac');
  assert.throws(() => ensureGenOffice({ ...f.options, build(directory) { f.write(directory, 'win32', 'arm64'); } }), /组件架构/);
  f.write(f.cache('win32', 'x64'), 'win32', 'x64', 'broken runtime');
  assert.throws(() => ensureGenOffice({ ...f.options, probe() { throw new Error('native loader failure'); }, build(directory) { f.write(directory, 'win32', 'x64'); } }), /native loader failure/);
  assert.equal(fs.readFileSync(path.join(f.active, 'main/docs.cjs'), 'utf8'), 'mac');
});

test('partial foreign cache is repaired before switching and stale lock is recovered', t => {
  const f = fixture(t);
  f.write(f.active, 'darwin', 'arm64', 'mac');
  fs.mkdirSync(f.cache('darwin', 'arm64'), { recursive: true });
  fs.writeFileSync(path.join(f.root, '.cache/genoffice/.prepare-lock'), 'not-a-pid');
  f.write(f.cache('win32', 'x64'), 'win32', 'x64');
  ensureGenOffice(f.options);
  assert.equal(fs.readFileSync(path.join(f.cache('darwin', 'arm64'), 'main/docs.cjs'), 'utf8'), 'mac');
});

test('concurrent preparation is rejected without removing the owner lock', t => {
  const f = fixture(t);
  const lock = path.join(f.root, '.cache/genoffice/.prepare-lock');
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  fs.writeFileSync(lock, String(process.pid));
  assert.throws(() => ensureGenOffice(f.options), /另一个 GenOffice/);
  assert.equal(fs.readFileSync(lock, 'utf8'), String(process.pid));
});

test('native binary architecture is verified independently of BUILD.json', t => {
  const f = fixture(t);
  const file = path.join(f.root, 'engine.exe');
  const pe = Buffer.alloc(128);
  pe.write('MZ'); pe.writeUInt32LE(64, 0x3c); pe.write('PE\0\0', 64); pe.writeUInt16LE(0xaa64, 68);
  fs.writeFileSync(file, pe);
  assertNativeTarget(file, 'win32', 'arm64');
  assert.throws(() => assertNativeTarget(file, 'win32', 'x64'), /win32-arm64/);
  assert.throws(() => assertNativeTarget(file, 'darwin', 'arm64'), /win32-arm64/);
});


test('copied macOS native packages regain owner execution permission without rebuilding', t => {
  if (process.platform === 'win32') return t.skip('POSIX permission bits');
  const f = fixture(t);
  const file = path.join(f.root, 'xlsx-sidecar');
  const binary = Buffer.alloc(32);
  binary.writeUInt32LE(0xfeedfacf, 0); binary.writeUInt32LE(0x100000c, 4);
  fs.writeFileSync(file, binary, { mode: 0o644 });
  prepareNativeExecutable(file, 'darwin', 'arm64');
  assert.equal(fs.statSync(file).mode & 0o777, 0o744);
  prepareNativeExecutable(file, 'darwin', 'arm64');
  assert.equal(fs.statSync(file).mode & 0o777, 0o744);
  assert.deepEqual(fs.readFileSync(file), binary);
});

test('permission repair rejects foreign binaries and preserves existing permissions', t => {
  if (process.platform === 'win32') return t.skip('POSIX permission bits');
  const f = fixture(t);
  const file = path.join(f.root, 'xlsx-sidecar');
  const binary = Buffer.alloc(32);
  binary.writeUInt32LE(0xfeedfacf, 0); binary.writeUInt32LE(0x100000c, 4);
  fs.writeFileSync(file, binary, { mode: 0o644 });
  assert.throws(() => prepareNativeExecutable(file, 'darwin', 'x64'), /darwin-arm64/);
  assert.equal(fs.statSync(file).mode & 0o777, 0o644);
  fs.chmodSync(file, 0o755);
  prepareNativeExecutable(file, 'darwin', 'arm64');
  assert.equal(fs.statSync(file).mode & 0o777, 0o755);
});
