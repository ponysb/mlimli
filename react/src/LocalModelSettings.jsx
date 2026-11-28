import React, { useEffect, useRef, useState } from 'react';
import { Check, Download, FolderOpen, LoaderCircle, Pause, Play, RefreshCw, Square, Trash2, ArrowLeft, ArrowRight, Cpu } from 'lucide-react';
import { confirmAction } from './ActionPopover.jsx';
import './local-models.css';
import { contextChoices, contextLabel, validateContext } from '../../shared/local-model-context.mjs';

async function api(action, body) {
  const response = await fetch('/api/local-models/' + action, { method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(60000) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '自部署模型操作失败');
  return data;
}
function bytes(value) { return `${(Number(value || 0) / 1024 ** 3).toFixed(1)} GiB`; }
const STATES = { checking: '等待检查', testing: '测试线路', downloading: '下载中', installing: '安装中', starting: '准备模型', verifying: '验证 API', ready: '运行中', paused: '已暂停', pausing: '暂停中', stopped: '已停止', error: '失败' };

export default function LocalModelSettings({ onSaved }) {
  const [status, setStatus] = useState(null), [error, setError] = useState(''), [pending, setPending] = useState(null);
  const [directory, setDirectory] = useState(''), [selected, setSelected] = useState([]), [context, setContext] = useState(32768);
  const [family, setFamily] = useState('all'), [search, setSearch] = useState(''), [customContext, setCustomContext] = useState('32768');
  const [step, setStep] = useState('models');
  const [routes, setRoutes] = useState(null), [preflight, setPreflight] = useState(null);
  const saved = useRef(onSaved), previous = useRef(''); saved.current = onSaved;
  useEffect(() => {
    let alive = true, timer;
    const refresh = async () => {
      try {
        const data = await api('status'); if (!alive) return;
        setStatus(data); setDirectory(value => value || data.directory || data.defaultDirectory); setRoutes(value => value || data.routes);
        const version = data.models.map(m => `${m.id}:${m.state}:${m.baseUrl}`).join('|');
        if (previous.current && previous.current !== version) saved.current?.();
        previous.current = version;
      } catch (e) { if (alive) setError(e.message); }
      finally { if (alive) timer = setTimeout(refresh, 2000); }
    };
    refresh(); return () => { alive = false; clearTimeout(timer); };
  }, []);
  const locked = Boolean(pending || status?.busy);
  const effectiveContext = context === 'custom' ? Number(customContext) : Number(context);
  const payload = ids => ({ directory, modelIds: ids, context: effectiveContext, routes });
  async function execute(action, body) {
    setPending(action); setError('');
    try { await api(action, body); const next = await api('status'); setStatus(next); await saved.current?.(); }
    catch (e) { setError(e.message); } finally { setPending(null); }
  }
  async function inspect(action = 'inspect') {
    setPending(action); setError(''); setPreflight(null);
    try {
      const plan = await api('preflight', payload(selected));
      setPreflight({ plan });
      return plan;
    } catch (e) { setPreflight({ error: e.message }); }
    finally { setPending(null); }
  }
  async function deploySelected() {
    if (await inspect('deploy')) { setStep('progress'); await execute('deploy', payload(selected)); }
  }
  async function chooseDirectory() {
    try { const value = await window.desktop?.chooseDirectory?.(); if (value) { setDirectory(value); setPreflight(null); } }
    catch (e) { setError(e.message); }
  }
  async function remove(modelId, kind) {
    const model = status.models.find(m => m.id === modelId);
    const labels = { model: `删除 ${model?.name} 的模型文件和 API 配置`, cache: '删除下载缓存（中断的运行时下载将重新开始）', runtime: '卸载 PolyStrata 引擎和 Python 运行时，保留模型文件', all: '删除全部受管模型、运行时、缓存和相关 API 配置' };
    if (!await confirmAction(`${labels[kind]}？\n目录：${status.directory}\n此操作会停止相关服务，已删除的文件需要重新下载。`)) return;
    await execute('remove', { modelId, kind }); setPreflight(null);
  }
  function toggle(id) { setSelected(value => value.includes(id) ? value.filter(x => x !== id) : [...value, id]); setPreflight(null); }
  if (!status) return <section className="local-model-settings"><div className="local-model-scroll"><p role="status"><LoaderCircle className="spin" size={16}/> 正在检测本机配置…</p>{error && <p role="alert" className="local-model-error">{error}</p>}</div></section>;
  const hw = status.hardware;
  const gpu = hw.gpu;
  const gpuDetails = [
    gpu?.backend !== 'metal' && gpu?.memoryGB != null ? `${gpu.memoryGB} GB 显存` : '',
    gpu?.driver ? `驱动 ${gpu.driver}` : '',
  ].filter(Boolean).join(' · ') || gpu?.note;
  const selectedModels = status.models.filter(model => selected.includes(model.id));
  const choices = contextChoices(selectedModels.length ? selectedModels : status.models);
  const families = [...new Map(status.models.map(model => [model.family, model.familyTitle])).entries()];
  const visibleModels = status.models.filter(model => (step !== 'progress' || Boolean(model.state)) && (family === 'all' || model.family === family) && `${model.name} ${model.family} ${model.quant}`.toLowerCase().includes(search.trim().toLowerCase()));
  let contextError = '';
  try { validateContext(effectiveContext, selectedModels); } catch (e) { contextError = e.message; }
  const extended = selectedModels.some(model => (model.testedContext || model.trainedContext) && effectiveContext > (model.testedContext || model.trainedContext));
  const checkDisabled = Boolean(locked || !selected.length || !hw.supported || contextError);
  const plan = preflight?.plan;

  return <section className="local-model-settings" aria-label="自部署模型">
    <div className="local-model-scroll">
      <div className="local-model-intro">
        <div><span className="local-model-eyebrow">POLYSTRATA · {status.release}</span><h2>自部署模型</h2></div>
        <details className="local-model-machine"
          onPointerEnter={event => { if (event.pointerType === 'mouse') event.currentTarget.open = true; }}
          onPointerLeave={event => { if (event.pointerType === 'mouse') event.currentTarget.open = false; }}
          onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}
          onKeyDown={event => { if (event.key === 'Escape') event.currentTarget.open = false; }}>
          <summary>
            <Cpu size={15}/><span>{hw.memoryGB} GB · {gpu?.name || hw.arch}</span>
          </summary>
          <div className="local-model-machine-popover">
            <div className="local-model-machine-details">
              <strong>{hw.cpu} · {hw.cores} 核心</strong>
              <small>{hw.platform} · {hw.arch} · 可用内存 {hw.availableGB} GB</small>
              {gpuDetails && <div><strong>{gpu.name}</strong><small>{gpuDetails}</small></div>}
              {hw.dependencies?.map(d => <div key={d.name}><strong>{d.name}</strong><small>{d.detail}</small></div>)}
            </div>
          </div>
        </details>
      </div>
      <nav className="local-model-steps" aria-label="部署步骤">{[['models', '选择模型'], ['setup', '部署设置'], ['progress', '部署进度']].map(([id, label], i) => <button key={id} type="button" aria-current={step === id ? 'step' : undefined} disabled={id === 'setup' && !selected.length} onClick={() => { setStep(id); setFamily('all'); setSearch(''); }}><span>{i + 1}</span>{label}</button>)}</nav>
      {!hw.supported && <p className="local-model-error" role="status">{hw.reason}</p>}
      {step === 'setup' && <div className="local-model-setup"><div className="local-model-selection">{selectedModels.map(m => <span key={m.id}>{m.name}<button aria-label={`取消选择 ${m.name}`} disabled={locked} onClick={() => toggle(m.id)}>×</button></span>)}<small><Download size={13}/>约 {selectedModels.reduce((total, m) => total + Number(m.downloadGB || 0), 0).toFixed(1)} GB</small></div>
      <div className="local-model-storage"><label htmlFor="local-model-directory">模型存储目录</label><div><input id="local-model-directory" value={directory} disabled={locked || Boolean(status.directory)} onChange={e => { setDirectory(e.target.value); setPreflight(null); }} placeholder="选择空间充足的 SSD 目录"/><button type="button" className="secondary-action" onClick={chooseDirectory} disabled={locked || Boolean(status.directory) || !window.desktop?.chooseDirectory}><FolderOpen size={15}/>选择目录</button></div></div>
      <div className="local-model-options"><label htmlFor="local-model-context">上下文长度 <select id="local-model-context" value={context} disabled={locked} onChange={e => { if (e.target.value === 'custom') setCustomContext(String(effectiveContext)); setContext(e.target.value === 'custom' ? 'custom' : Number(e.target.value)); setPreflight(null); }}>{context !== 'custom' && !choices.includes(Number(context)) && <option value={context}>{contextLabel(Number(context))}（超出所选模型范围）</option>}{choices.map(n => <option key={n} value={n}>{contextLabel(n)}</option>)}<option value="custom">自定义 tokens</option></select></label>{context === 'custom' && <label className="local-model-custom-context" htmlFor="local-model-custom-context">Token 数 <input id="local-model-custom-context" type="number" min={1024} step={1} value={customContext} disabled={locked} onChange={e => { setCustomContext(e.target.value); setPreflight(null); }}/></label>}</div>
      {contextError && <p className="local-model-error" role="alert">{contextError}</p>}
      {!contextError && extended && <p className="local-model-hint" role="status">扩展上下文 · 内存需求将在部署时验证。</p>}
      </div>}
      {step === 'models' && <div className="local-model-catalog-toolbar"><label htmlFor="local-model-family">模型家族 <select id="local-model-family" value={family} onChange={e => setFamily(e.target.value)}><option value="all">全部家族（{families.length}）</option>{families.map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></label><input type="search" aria-label="搜索模型或量化版本" placeholder="搜索模型或量化版本" value={search} onChange={e => setSearch(e.target.value)}/><small>{visibleModels.length} 个版本</small></div>}
      {step !== 'setup' && <>
      {visibleModels.length === 0 && <p role="status">{step === 'progress' ? '暂无部署任务' : '没有匹配的模型'}</p>}
      <div className="local-model-catalog">{visibleModels.map(model => {
        const active = ['checking', 'testing', 'downloading', 'installing', 'starting', 'verifying', 'pausing'].includes(model.state);
        const progress = model.progressKind === 'file' && model.state === 'downloading' && model.fileTotalBytes > 0;
        return <article key={model.id} className={`local-model-card ${selected.includes(model.id) ? 'selected' : ''}`}>
          <div className="local-model-card-main"><label><input type="checkbox" checked={selected.includes(model.id)} disabled={locked || !model.supported} onChange={() => toggle(model.id)}/><div><strong>{model.name}</strong></div></label><span className={`local-model-state ${model.state || ''}`}>{STATES[model.state] || (!model.supported ? '不支持' : model.recommended ? '推荐' : '低于建议配置')}</span></div>
          <div className="local-model-facts"><span><Download size={12}/>{model.downloadGB} GB</span><span><Cpu size={12}/>{model.ramGB} GB</span><span>{model.quant}</span></div>
          <details className="local-model-info"><summary>模型详情</summary><p>{model.purpose}</p>{model.reasons?.length > 0 && <p>{model.reasons.join('；')}</p>}</details>
          {model.state && <div className="local-model-task" role="status"><div><span>{model.stage}</span>{active && <LoaderCircle size={14} className="spin"/>}</div>
            {progress && <><progress max={model.fileTotalBytes} value={Math.min(model.fileDownloadedBytes, model.fileTotalBytes)}/><small>{bytes(model.fileDownloadedBytes)} / {bytes(model.fileTotalBytes)}</small></>}
            {active && model.currentFile && <small>当前文件：{model.currentFile} · {model.currentSource || '正在选择线路'}</small>}
            {active && model.networkBytes > 0 && <small>本次网络传输 {bytes(model.networkBytes)}，已完成的下载会保留。</small>}
            {model.error && <p className="local-model-error" role="alert">{model.error}</p>}
            {model.baseUrl && model.installed && <div className="local-model-endpoint"><code>{model.baseUrl}</code><span>{model.state === 'ready' ? 'API 已配置' : '启动后可用'}</span></div>}
            {model.sourceChecks?.length > 0 && <details><summary>下载线路测试结果</summary>{model.sourceChecks.map(s => <div className="local-model-source" key={s.url}><span>{s.name}</span><span>{s.available ? `${s.latencyMs} ms · ${(s.speedBps / 1024 / 1024).toFixed(1)} MiB/s` : s.error}</span></div>)}</details>}
            {model.logs?.length > 0 && <details><summary>部署日志</summary><pre>{model.logs.join('\n')}</pre></details>}
          </div>}
          {model.state && <div className="local-model-actions">{model.state === 'ready' ? <button className="secondary-action" disabled={locked} onClick={() => execute('stop', { modelId: model.id })}><Square size={14}/>停止服务</button> : <button className="secondary-action" disabled={locked || !model.supported || Boolean(contextError) || Boolean(model.maxContext && effectiveContext > model.maxContext)} onClick={() => execute('deploy', payload([model.id]))}>{model.installed ? <Play size={14}/> : <RefreshCw size={14}/>} {model.installed ? '启动' : '继续部署'}</button>}<button className="secondary-action" disabled={locked} onClick={() => remove(model.id, 'model')}><Trash2 size={14}/>删除模型</button></div>}
        </article>;
      })}</div>
      </>}
      {step === 'setup' && <details className="local-model-network"><summary>下载线路与代理</summary>{['github', 'huggingface'].map(kind => <label key={kind}>{kind === 'github' ? '运行时与引擎线路' : '模型文件线路'}<textarea rows={3} value={(routes?.[kind] || []).join('\n')} disabled={locked} onChange={e => setRoutes(value => ({ ...value, [kind]: e.target.value.split('\n').map(x => x.trim()).filter(Boolean) }))}/></label>)}<small>每行一个 HTTPS 地址 · 最多 6 条 · 自动测速选路</small></details>}
      {status.directory && <details className="local-model-cleanup"><summary>清理与卸载</summary><small>{status.directory}</small><div><button className="secondary-action" disabled={locked} onClick={() => remove(null, 'cache')}>清理下载缓存</button><button className="secondary-action" disabled={locked} onClick={() => remove(null, 'runtime')}>卸载运行时，保留模型</button><button className="secondary-action" disabled={locked} onClick={() => remove(null, 'all')}><Trash2 size={14}/>完全卸载</button></div></details>}
    </div>
    <footer className="local-model-footer">
      {step === 'setup' && plan && <div className="local-model-preflight" role="status"><Check size={16}/><span>存储与上下文检查通过 · 可用 {bytes(plan.disk.freeBytes)} · 需要 {bytes(plan.requiredBytes)}<small>目标目录 {plan.root}</small></span></div>}
      {step === 'setup' && preflight?.error && <p className="local-model-error" role="alert">{preflight.error}</p>}
      {error && <p className="local-model-error" role="alert">{error}</p>}
      <div className="local-model-deploy-bar">
        <span>{step === 'progress' ? `${status.models.filter(m => m.state === 'ready').length} 个运行中` : `已选 ${selected.length} 个模型`}
          {step === 'models' && selected.length > 0 && <button className="local-model-text-button" disabled={locked} onClick={() => { setSelected([]); setPreflight(null); }}>清空</button>}
        </span>
        <div>{status.busy ? <button className="secondary-action" disabled={Boolean(pending)} onClick={() => execute('pause', {})}><Pause size={15}/>暂停部署</button>
          : step === 'models' ? <button className="primary-action" disabled={locked || !selected.length || !hw.supported} onClick={() => setStep('setup')}>下一步<ArrowRight size={15}/></button>
          : step === 'setup' ? <>
            <button className="secondary-action" onClick={() => setStep('models')}><ArrowLeft size={15}/>返回</button>
            <button className="secondary-action" disabled={checkDisabled} onClick={() => inspect()}>
              {pending === 'inspect' ? <LoaderCircle size={15} className="spin"/> : <Check size={15}/>} {pending === 'inspect' ? '检测中…' : '检测部署条件'}
            </button>
            <button className="primary-action" disabled={checkDisabled} onClick={deploySelected}>
              {pending === 'deploy' ? <LoaderCircle size={15} className="spin"/> : <Download size={15}/>} {pending === 'deploy' ? '检查配置…' : '部署'}
            </button>
          </> : <button className="secondary-action" onClick={() => setStep('models')}>添加模型<ArrowRight size={15}/></button>}
        </div>
      </div>
    </footer>
  </section>;
}
