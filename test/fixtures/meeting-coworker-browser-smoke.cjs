// Native recording and React UI; only speech/model responses are fixtures.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { app, BrowserWindow } = require('electron');
const runtime = require('../../electron/runtime.cjs');
const root = path.resolve(__dirname, '../..');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mli-coworker-ui-'));
app.setPath('userData', path.join(directory, 'electron'));
let instance, win;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const deadline = setTimeout(() => { console.error('Coworker UI timed out'); app.exit(1); }, 60000);
async function cleanup(code) {
  clearTimeout(deadline); win?.destroy();
  if (instance?.child.exitCode === null) { const exited = once(instance.child, 'exit'); instance.child.kill(); await exited; }
  fs.rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); app.exit(code);
}
app.whenReady().then(async () => {
  instance = runtime.startRuntime({ executable: process.execPath, runtimeRoot: root, dataRoot: directory });
  const { url } = await instance.ready;
  const anchor = await (await fetch(url + '/api/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: '会议数字员工执行详情' }) })).json();
  win = new BrowserWindow({ show: false, width: 1440, height: 1000, webPreferences: { offscreen: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } });
  const evaluate = async source => { try { return await win.webContents.executeJavaScript(source, true); } catch (error) { console.error("Renderer script:", source); console.error(await win.webContents.executeJavaScript("document.body.innerText")); throw error; } };
  const wait = async condition => { const until = Date.now() + 15000; while (Date.now() < until) { if (await evaluate(condition)) return; await delay(100); } throw new Error(condition + '\n' + await evaluate('document.body.innerText')); };
  await win.loadURL(url);
  await wait("Boolean(document.querySelector('.voice-button')) && !document.querySelector('.voice-button').disabled");
  await evaluate(`(() => {
    const original = window.fetch;
    window.__coworker = { sessions: [], synth: 0, aborted: 0, stops: 0, gains: [], sid: ${JSON.stringify(anchor.id)} };
    const reply = value => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
    window.fetch = async (url, options = {}) => {
      if (!String(url).startsWith('/api/speech/')) return original(url, options);
      const log = window.__coworker, meta = log.sessions.at(-1);
      if (url === '/api/speech/status') return reply({ ready: true, state: 'ready', model: '测试转写', modelId: 'paraformer', models: [] });
      if (url === '/api/speech/warmup') return reply({ dictation: { state: 'ready' } });
      if (url === '/api/speech/profiles') return reply({ profiles: [] });
      if (url === '/api/speech/sessions') {
        const body = JSON.parse(options.body);
        const value = { ...body, id: crypto.randomUUID(), state: 'recording', createdAt: Date.now(), segments: [], participants: {}, mediaBytes: 0 };
        if (body.coworkerEnabled) value.coworker = { enabled: true, phase: 'listening', revision: 0, sessionId: log.sid, messages: [], decisions: [], questions: [], tasks: [] };
        log.sessions.push(value); return reply(value);
      }
      if (url.endsWith('/coworker')) {
        if (options.method === 'POST') {
          const body = JSON.parse(options.body), state = meta.coworker;
          state.revision++;
          if (body.action === 'stop') { log.stops++; state.tasks.at(-1).status = 'aborted'; }
          else {
            state.decisions = ['使用 Cookie 登录']; state.questions = ['确认凭证有效期'];
            state.messages.push({ id: crypto.randomUUID(), role: 'user', text: body.text, revision: state.revision, at: Date.now() });
            state.messages.push({ id: crypto.randomUUID(), role: 'assistant', text: '收到，凭证有效期需要确认。', revision: state.revision, at: Date.now() });
            state.tasks = [{ id: 'task', instruction: '实现登录页面', status: 'running', sessionId: log.sid, progress: '正在读取项目文件' }];
          }
        }
        return reply(meta.coworker);
      }
      if (url === '/api/speech/tts/synthesize') {
        log.synth++;
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('fixture synthesis timeout')), 10000);
          options.signal.addEventListener('abort', () => { log.aborted++; clearTimeout(timer); reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
        });
      }
      if (url.endsWith('/ready')) return reply({ ready: true });
      if (url.endsWith('/pcm')) return reply(log.updates?.shift() || { segments: [], partial: '', speaking: false });
      if (url.endsWith('/media')) return reply({ ok: true });
      if (url.endsWith('/finish')) { meta.state = 'finished'; if (meta.coworker) { meta.coworker.phase = 'ended'; meta.coworker.tasks.forEach(task => { task.status = 'aborted'; }); } return reply(meta); }
      return reply(meta);
    };
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext(); await context.resume();
      const source = context.createOscillator(), gain = context.createGain(), output = context.createMediaStreamDestination();
      gain.gain.value = 0; source.connect(gain); gain.connect(output); source.start();
      window.__coworker.gains.push(gain); return output.stream;
    };
    dispatchEvent(new Event('speech-settings-changed'));
  })()`);
  await delay(200);
  const open = async () => { await evaluate("document.querySelector('.voice-button').click()"); await wait("Boolean(document.querySelector('#meeting-dialog'))"); };
  const clickText = text => evaluate(`Array.from(document.querySelectorAll('button')).find(button=>button.textContent.trim()===${JSON.stringify(text)}).click()`);
  const start = async () => { await evaluate("document.querySelector('.voice-dialog-footer .primary-action').click()"); await wait("Boolean(document.querySelector('.meeting-workspace')) && document.body.innerText.includes('结束会议')"); };
  await open(); assert.equal(await evaluate("document.querySelector('.voice-coworker-option input').checked"), false);
  await evaluate("document.querySelector('.voice-minutes-options input').click()");
  await start(); assert.equal(await evaluate("Boolean(document.querySelector('.meeting-coworker'))"), false);
  await evaluate("document.querySelector('[aria-label=结束会议]').click()"); await wait("Boolean(document.querySelector('[aria-label=关闭会议详情]'))");
  await evaluate("document.querySelector('[aria-label=关闭会议详情]').click()");
  await open(); await evaluate("document.querySelector('.voice-coworker-option input').click()");
  win.setSize(390, 844); await delay(200);
  assert.equal(await evaluate("document.querySelector('#meeting-dialog').scrollWidth > document.querySelector('#meeting-dialog').clientWidth + 2"), false);
  fs.mkdirSync(path.join(root, 'logs/coworker'), { recursive: true });
  fs.writeFileSync(path.join(root, 'logs/coworker/start-mobile.png'), (await win.webContents.capturePage()).toPNG());
  win.setSize(1440, 1000); await start(); await wait("document.querySelector('.meeting-coworker input') && !document.querySelector('.meeting-coworker input').disabled");
  const layout = await evaluate(`(() => {
    const rect = selector => { const r=document.querySelector(selector).getBoundingClientRect(); return {left:r.left,right:r.right,top:r.top,bottom:r.bottom}; };
    return { controls:rect('.meeting-control-panel'), transcript:rect('.meeting-transcript-panel'), coworker:rect('.meeting-coworker-panel'), main:rect('.meeting-workspace-main'), height:innerHeight };
  })()`);
  assert.ok(layout.controls.right <= layout.transcript.left && layout.transcript.right <= layout.coworker.left, JSON.stringify(layout));
  assert.ok(layout.main.bottom <= layout.height + 1, JSON.stringify(layout));
  await evaluate(`window.__coworker.updates = [{ segments:Array.from({length:50},(_,index)=>({id:index+1,start:index*3,end:index*3+2,speaker:'speaker-1',text:'连续发言 '+index+'：确认实时转写始终显示最新内容。'})), partial:'', speaking:false }]`);
  await wait("document.querySelectorAll('.meeting-transcript article').length === 50");
  const atEnd = "(() => { const el=document.querySelector('.meeting-transcript'); return el.scrollHeight-el.clientHeight-el.scrollTop < 3; })()";
  assert.equal(await evaluate(atEnd), true, 'new final segments follow the bottom');
  await evaluate("document.querySelector('.meeting-transcript-tools button').click(); document.querySelector('.meeting-transcript').scrollTop=0; window.__coworker.updates=[{segments:[{id:51,start:153,end:155,speaker:'speaker-1',text:'暂停跟随期间的新发言'}],partial:'',speaking:false}]");
  await wait("document.querySelectorAll('.meeting-transcript article').length === 51");
  assert.equal(await evaluate("document.querySelector('.meeting-transcript').scrollTop"), 0, 'pause preserves history position');
  await evaluate("document.querySelector('.meeting-transcript-tools button').click()");
  assert.equal(await evaluate(atEnd), true, 'resume returns to latest');
  for (const size of [20, 400]) {
    await evaluate(`window.__coworker.updates=[{segments:[],partial:'持续增长的临时转写。'.repeat(${size}),speaking:true,speaker:'speaker-1'}]`);
    await wait(`document.querySelector('.meeting-partial p')?.textContent.length === ${'持续增长的临时转写。'.length * size}`);
    assert.equal(await evaluate(atEnd), true, 'partial text growth follows the bottom');
  }
  await evaluate("window.__coworker.updates=[{segments:[],partial:'',speaking:false}]");
  await wait("!document.querySelector('.meeting-partial')");
  await evaluate(`(() => { const input=document.querySelector('.meeting-coworker input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'数字员工，请帮我实现登录页面'); input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await wait("!document.querySelector('.meeting-coworker form button').disabled");
  await evaluate("document.querySelector('.meeting-coworker form').requestSubmit()");
  await wait("document.querySelector('.meeting-coworker').innerText.includes('使用 Cookie 登录')");
  await wait('window.__coworker.synth > 0');
  await evaluate('window.__coworker.gains.forEach(gain=>gain.gain.value=0.2)');
  await wait('window.__coworker.aborted > 0');
  await evaluate('window.__coworker.gains.forEach(gain=>gain.gain.value=0)');
  await clickText('停止任务'); await wait('window.__coworker.stops === 1');
  assert.equal(await evaluate('window.__coworker.sessions.at(-1).state'), 'recording');
  await evaluate("window.__coworker.sessions.at(-1).coworker.messages.push(...Array.from({length:20},(_,index)=>({id:'history-'+index,role:'user',text:'历史交流记录 '+index})))");
  await wait("document.querySelectorAll('.meeting-coworker-log article').length === 22");
  assert.equal(await evaluate("(() => {const el=document.querySelector('.meeting-coworker-log');return el.scrollHeight-el.clientHeight-el.scrollTop<3})()"), true);
  const bounded = await evaluate("(() => {const r=document.querySelector('.meeting-coworker form').getBoundingClientRect();return r.bottom<=innerHeight && document.querySelector('.meeting-workspace-main').scrollHeight<=document.querySelector('.meeting-workspace-main').clientHeight+1})()");
  assert.equal(bounded, true, 'long transcript and coworker messages keep the composer visible');
  fs.writeFileSync(path.join(root, 'logs/coworker/meeting-desktop.png'), (await win.webContents.capturePage()).toPNG());
  win.setSize(900, 760); await delay(200);
  assert.equal(await evaluate("document.querySelector('.meeting-workspace-main').scrollWidth <= innerWidth"), true, 'compact desktop keeps all three columns within viewport');
  assert.equal(await evaluate(atEnd), true, 'resizing follows wrapped transcript');
  win.setSize(390, 844); await delay(300);
  const overflow = await evaluate("(() => {const panel=document.querySelector('.meeting-coworker');return {client:panel.clientWidth,scroll:panel.scrollWidth};})()");
  assert.ok(overflow.scroll <= overflow.client + 2, JSON.stringify(overflow));
  fs.writeFileSync(path.join(root, 'logs/coworker/meeting-mobile.png'), (await win.webContents.capturePage()).toPNG());
  win.setSize(1440, 1000); await clickText('查看执行详情'); await wait("!document.querySelector('.meeting-workspace')");
  assert.equal(await evaluate('window.__coworker.sessions.at(-1).state'), 'recording');
  await wait("Boolean(document.querySelector('.voice-button')) && !document.querySelector('.voice-button').disabled"); await evaluate("document.querySelector('.voice-button').click()"); await wait("Boolean(document.querySelector('.meeting-workspace'))");
  await evaluate("document.querySelector('[aria-label=结束会议]').click()"); await wait("document.querySelector('.meeting-coworker').innerText.includes('会议已结束')");
  assert.equal(await evaluate("Boolean(document.querySelector('.meeting-coworker form'))"), false);
  console.log('Coworker UI passed: three columns, bounded height, 51 final segments, growing partials, pause/resume follow, resize, independent coworker scrolling, visible composer, desktop/mobile layout, voice interruption and execution lifecycle.');
  await cleanup(0);
}).catch(async error => { console.error(error); await cleanup(1); });
