import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { once, EventEmitter } from 'node:events';
import { PassThrough, Writable } from 'node:stream';
import test from 'node:test';
import qwen from '../shared/qwen-tts.cjs';
import { assessTtsHardware } from '../plugins/local-speech/tts-hardware.mjs';
import { speechText, speechChunks } from '../react/src/tts-text.mjs';
import { ttsOptions, TTS_MODEL, TTS_VOICES } from '../plugins/local-speech/tts-models.mjs';
import { MeetingSpeechQueue } from '../react/src/meeting-speech-queue.mjs';
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'mli-tts-test-'));
process.env.MLI_AGENT_DATA_DIR = temporary;
const runtime = await import('../plugins/local-speech/tts-runtime.mjs');
const { ttsRoute } = await import('../core/tts.mjs');
test.after(() => { runtime.shutdownTts(); fs.rmSync(temporary, { recursive: true, force: true }); });

test('speech cleaning removes code and URLs and bounds Unicode chunks', () => {
  assert.equal(speechText('**你好** https://example.com\n```js\nsecret\n```'), '你好 。');
  const chunks = speechChunks('你好。'+'🎉'.repeat(400)); assert.ok(chunks.every(s=>s.length<=220)); assert.equal(chunks.join(''),'你好。'+'🎉'.repeat(400));
});
test('CosyVoice hardware gate rejects unsupported OS, RAM, disk, CUDA and occupied GPU', () => {
  const good={platform:'win32',arch:'x64',memoryGB:16,freeMemoryGB:8,freeDiskGB:30,gpus:[{index:0,memoryMB:8192,freeMB:7000,compute:8.6,driver:'550'}]};
  assert.equal(assessTtsHardware(good).eligible,true);
  for(const change of [{platform:'darwin'},{arch:'ia32'},{memoryGB:8},{freeMemoryGB:3},{freeDiskGB:20},{freeDiskGB:null},{gpus:[]},{gpus:[{...good.gpus[0],freeMB:4000}]},{gpus:[{...good.gpus[0],compute:6.1}]},{gpus:[{...good.gpus[0],driver:'510'}]}]) assert.equal(assessTtsHardware({...good,...change}).eligible,false,JSON.stringify(change));
});
test('hidden platform settings fall back to personal API while preserving voice preferences', () => {
  assert.equal(runtime.readTtsOptions().provider, 'bailian');
  const home = path.join(temporary, 'local-tts');
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ provider: 'platform', voice: 'Ethan', speed: 1.25, region: 'singapore' }));
  assert.deepEqual(runtime.readTtsOptions(), { provider: 'bailian', voice: 'Ethan', speed: 1.25, region: 'singapore', model: 'qwen3-tts-flash-realtime' });
  fs.unlinkSync(path.join(home, 'settings.json'));
});

test('provider settings persist and never revive old Kokoro receipts', async () => {
  assert.equal(runtime.ttsStatus().ready,false);
  assert.equal(runtime.saveTtsSettings({provider:'bailian',voice:'Ethan',speed:1.25}).settings.voice,'Ethan');
  assert.equal(runtime.saveTtsSettings({provider:'local'}).settings.voice,'default');
  assert.equal(TTS_VOICES.length,2);
  assert.equal(runtime.saveTtsSettings({voice:'cross-lingual'}).settings.voice,'cross-lingual');
  assert.throws(()=>runtime.saveTtsSettings({voice:'zf_xiaoxiao'}));
  assert.throws(()=>ttsOptions({region:'elsewhere'})); assert.throws(()=>ttsOptions({speed:NaN}));
  const home=path.join(temporary,'local-tts');fs.writeFileSync(path.join(home,'installed.json'),JSON.stringify({modelId:'kokoro-int8-v1_0'}));
  assert.equal(runtime.localTtsReady(),false);assert.equal(runtime.ttsStatus().legacyInstalled,true);
  runtime.removeTtsModel('kokoro-int8-v1_0'); assert.equal(fs.existsSync(path.join(home,'installed.json')),false);
  assert.throws(()=>runtime.removeTtsModel('../runtime'));
  await assert.rejects(runtime.streamLocalTts({text:'你好'},null,()=>{}),/请先安装/);
  assert.equal(TTS_MODEL.id,'cosyvoice3-0.5b-2512');
});
test('Qwen official character accounting and fractional pricing', () => {
  assert.equal(qwen.characters('你好'),4); assert.equal(qwen.characters('中文。'),5); assert.equal(qwen.characters('中 文。'),6);
  assert.equal(qwen.characters('abc 123'),7); assert.deepEqual(qwen.price(5,1,100),{cost:0.0005,amount:0.05});
  assert.throws(()=>qwen.price(NaN,1)); assert.throws(()=>qwen.price(1,-1));
});
const input={text:'你好。',region:'beijing',model:'qwen3-tts-flash-realtime',voice:'Cherry',speed:1,apiKey:'fixture'};
function fakeSocket(run) {
  let socket;return {factory:()=>{socket=new EventEmitter();socket.close=()=>{};socket.send=raw=>run(JSON.parse(raw),event=>socket.emit('message',Buffer.from(JSON.stringify(event))));queueMicrotask(()=>socket.emit('open'));return socket;},get socket(){return socket;}};
}
test('Qwen sends config before text, streams PCM before completion and deduplicates usage',async()=>{
  let played=false,usage=[];const sent=[];
  const ws=fakeSocket((event,emit)=>{sent.push(event.type);if(event.type==='session.update')emit({type:'session.updated'});if(event.type==='session.finish'){emit({type:'response.audio.delta',delta:Buffer.from([1,2]).toString('base64')});emit({type:'response.done',response:{id:'r',status:'completed',usage:{characters:5}}});emit({type:'response.done',response:{id:'r',usage:{characters:5}}});emit({type:'session.finished'});}});
  const result=await qwen.synthesize(input,{socketFactory:ws.factory,onAudio:()=>{played=true;},onUsage:n=>{assert.equal(played,true);usage.push(n);}});
  assert.deepEqual(sent,['session.update','input_text_buffer.append','input_text_buffer.commit','session.finish']);assert.deepEqual(usage,[5]);assert.equal(result.audioBytes,2);
});
test('Qwen missing usage and disconnect are errors rather than guessed successful bills',async()=>{
  const ws=fakeSocket((event,emit)=>{if(event.type==='session.update')emit({type:'session.updated'});if(event.type==='session.finish'){emit({type:'response.audio.delta',delta:'AQI='});emit({type:'session.finished'});}});
  await assert.rejects(qwen.synthesize(input,{socketFactory:ws.factory,onAudio:()=>{}}),/计费用量/);
  const abort=new AbortController();const waiting=fakeSocket(()=>{});const pending=qwen.synthesize(input,{socketFactory:waiting.factory,onAudio:()=>{},signal:abort.signal});abort.abort(new Error('stopped'));await assert.rejects(pending,/stopped/);
});
test('local HTTP streams frames and propagates disconnect to synthesis', async context => {
  let enter,cancel;const entered=new Promise(r=>enter=r),cancelled=new Promise(r=>cancel=r);
  const json=(res,status,body)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body));};
  const server=http.createServer(async(req,res)=>{try{await ttsRoute(req,res,req.url,{json,readBody:async()=>{let raw='';for await(const chunk of req)raw+=chunk;return JSON.parse(raw);},synthesize:async(body,signal,emit)=>{if(body.text==='wait'){enter();await new Promise(r=>signal.addEventListener('abort',()=>{cancel();r();},{once:true}));return;}await emit({type:'audio',audio:'AQI=',sampleRate:24000});await emit({type:'done'});}});}catch(e){json(res,400,{error:e.message});}});
  server.listen(0,'127.0.0.1');await once(server,'listening');context.after(()=>{server.closeAllConnections();server.close();});
  const url=`http://127.0.0.1:${server.address().port}/api/speech/tts/synthesize`;const response=await fetch(url,{method:'POST',body:JSON.stringify({text:'你好'})});assert.match(response.headers.get('content-type'),/ndjson/);assert.equal(response.headers.get('cache-control'),'no-store');assert.equal((await response.text()).split('\n').filter(Boolean).length,2);
  const abort=new AbortController();const pending=fetch(url,{method:'POST',body:JSON.stringify({text:'wait'}),signal:abort.signal}).catch(()=>{});await entered;abort.abort();await pending;await cancelled;
});
test('PCM playback starts before synthesis ends and stopping aborts the reader',async context=>{
  const {playTts,stopTts,getTtsPlayback}=await import('../react/src/local-tts.mjs');let started,aborted=false,stream;const began=new Promise(r=>started=r);
  class Audio{currentTime=0;resume(){return Promise.resolve();}close(){return Promise.resolve();}createBuffer(_n,length,rate){return{duration:length/rate,getChannelData:()=>new Float32Array(length)}}createBufferSource(){return{connect(){},start(){started();}}}}
  const old=globalThis.AudioContext;globalThis.AudioContext=Audio;context.after(()=>{stopTts();globalThis.AudioContext=old;});
  context.mock.method(globalThis,'fetch',async(_url,options)=>{const body=new ReadableStream({start(controller){stream=controller;controller.enqueue(new TextEncoder().encode(JSON.stringify({type:'audio',audio:'AQI=',sampleRate:24000})+'\n'));},cancel(){aborted=true;}});options.signal.addEventListener('abort',()=>{aborted=true;try{stream.close();}catch{}});return new Response(body);});
  const playing=playTts('first','你好。');await began;assert.equal(getTtsPlayback().phase,'playing');stopTts('other');assert.equal(getTtsPlayback().owner,'first');stopTts('first');await playing;assert.equal(aborted,true);assert.equal(getTtsPlayback().phase,'idle');
});

test('interrupting local speech cancels only the utterance and reuses the loaded process', async context => {
  const child = new EventEmitter(), sent = []; let killed = false, heard = 0;
  Object.assign(child, { stdout: new PassThrough(), stderr: new PassThrough(), exitCode: null,
    stdin: new Writable({ write(chunk, _encoding, done) { sent.push(JSON.parse(chunk)); done(); } }), kill() { killed = true; } });
  const worker = new runtime.TtsWorker({ launch: () => child }); context.after(() => worker.close());
  child.stdout.write('{"ready":true}\n');
  const interrupted = worker.request('旧话', 1, () => { heard++; }); await new Promise(resolve => setImmediate(resolve));
  const rejected = assert.rejects(interrupted, /打断/);
  worker.cancel(new Error('被打断')); assert.equal(killed, false); assert.equal(sent.at(-1).cancel, 1);
  child.stdout.write(JSON.stringify({ id: 1, type: 'audio', audio: 'AQI=', sampleRate: 24000 }) + '\n');
  child.stdout.write('{"id":1,"type":"done"}\n'); await rejected; assert.equal(heard, 0);
  const next = worker.request('新话', 1, () => { heard++; }); await new Promise(resolve => setImmediate(resolve));
  child.stdout.write('{"id":2,"type":"audio","audio":"AQI=","sampleRate":24000}\n{"id":2,"type":"done"}\n');
  await next; assert.equal(heard, 1); assert.equal(killed, false); assert.equal(worker.closed, false);
});

test('PCM playback preserves signed samples, schedules continuous frames and fades boundaries', async context => {
  const { playTts, stopTts } = await import('../react/src/local-tts.mjs');
  const starts = [], samples = [], envelopes = []; let audioOptions, audio;
  class Audio {
    currentTime = 0;
    constructor(options) { audioOptions = options; audio = this; }
    resume() { return Promise.resolve(); } close() { return Promise.resolve(); }
    createBuffer(_channels, length, rate) { const values = new Float32Array(length); samples.push(values); return { duration: length / rate, getChannelData: () => values }; }
    createGain() { const events = []; envelopes.push(events); return { gain: { setValueAtTime: (...args) => events.push(args), linearRampToValueAtTime: (...args) => events.push(args) }, connect() {}, disconnect() {} }; }
    createBufferSource() { const source = { connect() {}, start(at) { starts.push(at); } }; (this.sources ||= []).push(source); return source; }
  }
  const old = globalThis.AudioContext; globalThis.AudioContext = Audio;
  context.after(() => { stopTts(); globalThis.AudioContext = old; });
  const pcm = Buffer.alloc(4800); pcm.writeInt16LE(-32768, 0); pcm.writeInt16LE(32767, 2);
  context.mock.method(globalThis, 'fetch', async () => new Response([JSON.stringify({ type: 'audio', audio: pcm.toString('base64'), sampleRate: 24000 }), JSON.stringify({ type: 'audio', audio: pcm.toString('base64'), sampleRate: 24000 }), '{"type":"done"}', ''].join('\n')));
  const playing = playTts('pcm', '音频测试。'); await new Promise(resolve => setImmediate(resolve));
  assert.equal(audioOptions.sampleRate, 24000); assert.equal(samples[0][0], -1); assert.equal(samples[0][1], 32767 / 32768);
  assert.equal(starts[1], starts[0] + 0.1, 'consecutive frames share a sample timeline');
  assert.equal(envelopes[0][0][0], 0); assert.equal(envelopes[0].at(-1)[0], 0);
  for (const source of audio.sources) source.onended(); await playing;
});

test('meeting speech starts from the first streamed sentence and later text uses the same playback', async context => {
  const { playTtsStream, stopTts, getTtsPlayback } = await import('../react/src/local-tts.mjs');
  const requested = [], sources = []; let contexts = 0;
  class Audio {
    currentTime = 0;
    constructor() { contexts++; } resume() { return Promise.resolve(); } close() { return Promise.resolve(); }
    createBuffer(_n, length, rate) { return { duration: length / rate, getChannelData: () => new Float32Array(length) }; }
    createBufferSource() { const source = { connect() {}, start() { sources.push(source); } }; return source; }
  }
  const old = globalThis.AudioContext; globalThis.AudioContext = Audio;
  context.after(() => { stopTts(); globalThis.AudioContext = old; });
  context.mock.method(globalThis, 'fetch', async (_url, options) => {
    requested.push(JSON.parse(options.body).text);
    return new Response('{"type":"audio","audio":"AQI=","sampleRate":24000}\n{"type":"done"}\n');
  });
  const queue = new MeetingSpeechQueue({ id: 'stream', text: '第一版先做客户管理。', status: 'streaming' });
  const playing = playTtsStream('meeting-stream', queue); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requested, ['第一版先做客户管理。']); assert.equal(getTtsPlayback().phase, 'playing');
  queue.update({ text: '第一版先做客户管理。然后加入跟进记录。', status: 'done' });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requested, ['第一版先做客户管理。', '然后加入跟进记录。']); assert.equal(contexts, 1);
  for (const source of sources) source.onended(); await playing;
  assert.equal(getTtsPlayback().phase, 'idle');
});
