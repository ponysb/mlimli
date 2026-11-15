import React, { useEffect, useState } from 'react';
import { Download, Trash2, Volume2, LoaderCircle, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { stopTts } from './local-tts.mjs';
import SpeakMessageButton from './SpeakMessageButton.jsx';
import './tts.css';
async function api(action, method = 'GET', body) {
  let response;
  try { response = await fetch('/api/speech/tts/' + action, { method, signal: AbortSignal.timeout(10000), headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }); }
  catch { throw Object.assign(new Error('语音服务暂时无法连接，请等待网络恢复后重试；已下载数据会保留。'), { connection: true }); }
  const data = await response.json(); if (!response.ok) throw new Error(data.error || '语音设置失败'); return data;
}
export default function TtsSettings() {
  const [status, setStatus] = useState(null), [error, setError] = useState(''), [connectionError, setConnectionError] = useState(''), [busy, setBusy] = useState(false), [apiKey, setApiKey] = useState('');
  useEffect(() => {
    let alive = true, timer, refreshing = false, reconnect = false;
    const refresh = async () => {
      if (refreshing) { reconnect = true; return; }
      clearTimeout(timer); refreshing = true;
      try { const data = await api('status'); if (alive) { setStatus(data); setConnectionError(''); } }
      catch (e) { if (alive) setConnectionError(e.message); }
      finally { refreshing = false; if (alive) { timer = setTimeout(refresh, reconnect ? 0 : 3000); reconnect = false; } }
    };
    window.addEventListener('online', refresh);
    refresh(); return () => { alive = false; clearTimeout(timer); window.removeEventListener('online', refresh); };
  }, []);
  async function update(action, method, body) {
    stopTts(); setBusy(true); setError('');
    try { const data = await api(action, method, body); setStatus(action === 'hardware' ? await api('status') : data); setConnectionError(''); if (body?.apiKey || body?.clearKey) setApiKey(''); window.dispatchEvent(new Event('tts-settings-changed')); } catch (e) { if (e.connection) setConnectionError(e.message); else setError(e.message); } finally { setBusy(false); }
  }
  const local = status?.settings.provider === 'local', installing = status?.state === 'installing', locked = busy || installing;
  const progress = status?.fileTotalBytes ? Math.min(100, Math.round(status.fileDownloadedBytes / status.fileTotalBytes * 100)) : 0;
  return <section className="section-block tts-settings" aria-label="语音合成设置">
    <div className="section-head"><div><h2><Volume2 size={18}/>语音播报</h2></div><span className="tts-badge">{status?.ready ? '已就绪' : installing ? '安装中' : '待配置'}</span></div>
    {status && <>
      <section className="tts-module tts-source-module" aria-label="语音来源">
        <div className="tts-module-heading"><h3>语音来源</h3></div>
        <div className="tts-preferences"><label><span>选择方案</span><select aria-label="语音来源" disabled={locked} value={status.settings.provider} onChange={e => update('settings', 'PATCH', { provider: e.target.value })}><option value="bailian">在线 Qwen3-TTS · 自有百炼 API</option><option value="local">本地 CosyVoice 3</option></select></label></div>
      </section>
      {local ? <>
        <section className="tts-module tts-model-module" aria-label="本地模型">
          <div className="tts-model-row"><div className="tts-model-title"><strong>CosyVoice 3 <span>0.5B</span></strong><details className="tts-model-details"><summary>安装要求</summary><p>Windows/Linux x64、NVIDIA GPU、16GB 内存、8GB 显存、25GB 可用磁盘。模型约 5.1GB，需 CUDA 推理环境。</p></details></div><div className="tts-model-actions"><button type="button" className="tts-text-action" disabled={locked} onClick={() => update('hardware', 'POST', {})}><RefreshCw size={14}/>重新检测</button>{status.removable && <button type="button" className="tts-text-action tts-delete" disabled={locked || status.busy} onClick={() => update('models/' + status.model.id, 'DELETE')}><Trash2 size={14}/>删除模型</button>}</div></div>
          <div className={`tts-hardware ${status.hardware?.eligible ? 'is-ready' : 'is-blocked'}`} role="status">{status.hardware?.eligible ? <><CheckCircle2 size={16}/><span>配置检测通过</span><small>{status.hardware.gpu?.name} · {status.hardware.memoryGB?.toFixed(1)} GB 内存</small></> : <><AlertCircle size={16}/><div>{status.hardware?.reasons?.map(reason => <p key={reason}>{reason}</p>) || <p>正在检测设备配置…</p>}</div></>}</div>
          {installing ? <div className="tts-install" role="status"><div className="tts-install-copy"><span>{status.stage}{status.currentSource ? ` · ${status.currentSource}` : ''}</span><b>{progress}%</b></div><progress max="100" value={progress}/><button type="button" className="tts-cancel" disabled={busy} onClick={() => update('cancel', 'POST', {})}>取消安装</button></div> : !status.localReady ? <div className="tts-install-start"><button type="button" className="primary-action" disabled={locked || !status.hardware?.eligible} onClick={() => update('install', 'POST', {})}><Download size={15}/>安装模型</button><span>{status.hardware?.eligible ? '模型约 5.1 GB' : '设备配置需满足要求后才能安装'}</span></div> : <><div className="tts-installed-state"><CheckCircle2 size={16}/>模型已安装，可以使用本地语音</div>{status.performance && <p className="tts-performance-note">本机生成速度可能较慢：首包 {status.performance.firstAudioSeconds?.toFixed(2)} 秒，实时系数 {status.performance.rtf?.toFixed(2)}。模型仍可正常使用。</p>}</>}
        </section>
      </> : <section className="tts-module tts-online-module" aria-label="百炼 API 配置"><div className="tts-module-heading"><h3>百炼 API 配置</h3></div><div className="tts-api-config"><div className="tts-preferences"><label><span>地域</span><select aria-label="百炼地域" disabled={locked} value={status.settings.region} onChange={e => update('settings', 'PATCH', { region: e.target.value })}><option value="beijing">北京</option><option value="singapore">新加坡</option></select></label><label><span>模型</span><input readOnly value="qwen3-tts-flash-realtime"/></label><label><span>API Key</span><input type="password" autoComplete="new-password" aria-label="百炼 API Key" placeholder={status.keyConfigured ? '已保存，留空保留' : '输入百炼 API Key'} value={apiKey} onChange={e => setApiKey(e.target.value)}/></label><button className="secondary-action" disabled={locked || !apiKey.trim()} onClick={() => update('settings', 'PATCH', { apiKey })}>保存密钥</button>{status.keyConfigured && <button className="secondary-action" disabled={locked} onClick={() => update('settings', 'PATCH', { clearKey: true })}>清除密钥</button>}</div></div></section>}
      <section className="tts-module tts-voice-module" aria-label="朗读设置"><div className="tts-module-heading"><h3>朗读设置</h3></div><div className="tts-preferences"><label><span>音色</span><select aria-label="朗读音色" disabled={locked} value={status.settings.voice} onChange={e => update('settings', 'PATCH', { voice: e.target.value })}>{status.voices.map(voice => <option key={voice.id} value={voice.id}>{voice.name}</option>)}</select></label><label><span>语速</span><select aria-label="朗读语速" disabled={locked} value={status.settings.speed} onChange={e => update('settings', 'PATCH', { speed: Number(e.target.value) })}>{(local ? [1] : [0.75, 1, 1.25, 1.5, 2]).map(speed => <option key={speed} value={speed}>{speed} 倍</option>)}</select></label><SpeakMessageButton label="试听音色" disabled={!status.ready || locked} text="你好，我是你的数字员工。我们可以开始讨论今天的工作。"/></div></section>
      {status.legacyInstalled && <p className="tts-note">旧 Kokoro 已停用。<button className="secondary-action" disabled={locked} onClick={() => update('models/kokoro-int8-v1_0', 'DELETE')}>清理旧 Kokoro 文件</button></p>}
    </>}
    {(connectionError || error || (local && status?.error)) && <p className="voice-error" role="alert">{connectionError || error || status.error}</p>}
  </section>;
}
