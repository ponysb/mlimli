import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Moon, Sun, Upload, Trash2, ImagePlus } from 'lucide-react';
import { APPEARANCE_KEY, applyAppearance, readAppearance, normalizeAppearance, validateBackground, loadBackground, saveBackground, removeBackground } from './appearance.mjs';
import './appearance.css';

const AppearanceContext = createContext(null);
const initialAppearance = (() => {
  try { return readAppearance(window.localStorage); }
  catch { return normalizeAppearance(); }
})();
applyAppearance(initialAppearance);

export function AppearanceProvider({ children }) {
  const [preferences, setPreferences] = useState(initialAppearance);
  const [background, setBackground] = useState(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    loadBackground().then(value => { if (active) setBackground(value || null); }).catch(error => { if (active) setError(error.message); }).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    applyAppearance(preferences);
  }, [preferences]);
  useEffect(() => {
    const root = document.documentElement;
    const url = background?.file ? URL.createObjectURL(background.file) : '';
    root.dataset.background = url ? 'true' : 'false';
    root.style.setProperty('--page-background-image', url ? `url("${url}")` : 'none');
    return () => { if (url) URL.revokeObjectURL(url); root.style.removeProperty('--page-background-image'); delete root.dataset.background; };
  }, [background]);
  useEffect(() => {
    const sync = event => { if (event.key === APPEARANCE_KEY || event.key === null) setPreferences(readAppearance(window.localStorage)); };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  function update(patch) {
    const next = normalizeAppearance({ ...preferences, ...patch });
    setPreferences(next);
    try { window.localStorage.setItem(APPEARANCE_KEY, JSON.stringify(next)); setError(''); }
    catch { setError('主题已应用，但无法保存到本机。请检查浏览器存储空间。'); }
  }
  return <AppearanceContext.Provider value={{ preferences, update, background, setBackground, ready, error, setError }}>{children}</AppearanceContext.Provider>;
}
export const useAppearance = () => useContext(AppearanceContext);
export function ThemeToggle({ className = '' }) {
  const { preferences, update } = useAppearance();
  const dark = preferences.mode === 'dark';
  const label = dark ? '切换到浅色模式' : '切换到暗色模式';
  return <button type="button" className={`theme-toggle ${className}`} title={label} aria-label={label} aria-pressed={dark} onClick={() => update({ mode: dark ? 'light' : 'dark' })}>{dark ? <Sun size={16}/> : <Moon size={16}/>}</button>;
}
export default function AppearanceSettings() {
  const { preferences, update, background, setBackground, ready, error, setError } = useAppearance();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState('');
  const picker = useRef(null);
  useEffect(() => {
    const url = background?.file ? URL.createObjectURL(background.file) : '';
    setPreview(url);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [background]);
  async function upload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true); setError('');
    let url;
    try {
      validateBackground(file);
      url = URL.createObjectURL(file);
      await new Promise((resolve, reject) => { const image = new Image(); image.onload = resolve; image.onerror = () => reject(new Error('无法读取此图片，请选择有效的背景图。')); image.src = url; });
      const next = { file, name: file.name };
      await saveBackground(next);
      setBackground(next);
    } catch (error) { setError(error.message); }
    finally { if (url) URL.revokeObjectURL(url); setBusy(false); }
  }
  async function remove() {
    setBusy(true); setError('');
    try { await removeBackground(); setBackground(null); }
    catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }
  return <div className="page-content appearance-settings">
    <section className="section-block">
      <div className="section-head"><div><h2>主题</h2><p>为工作台选择明暗外观和背景，修改后自动保存到本机。</p></div></div>
      <div className="appearance-modes" role="group" aria-label="界面模式">
        {[['light', '浅色', Sun], ['dark', '暗色', Moon]].map(([mode, label, Icon]) => <button key={mode} type="button" className={preferences.mode === mode ? 'active' : ''} aria-pressed={preferences.mode === mode} onClick={() => update({ mode })}><Icon size={19}/><b>{label}</b><small>{mode === 'light' ? '明亮清爽' : '柔和深色'}</small></button>)}
      </div>
      <div className="appearance-background-head"><div><h3>页面背景</h3><p>支持 GIF、PNG、JPG、WebP，最大 30 MB。GIF 保留动画。</p></div></div>
      <input ref={picker} type="file" hidden accept=".gif,.png,.jpg,.jpeg,.webp,image/gif,image/png,image/jpeg,image/webp" onChange={upload}/>
      <div className="appearance-background-card">
        <div className={`appearance-preview${preview ? ' has-image' : ''}`} aria-label="背景原图预览">{preview ? <img src={preview} alt={background?.name || '已上传的背景图'}/> : <div className="appearance-preview-empty"><ImagePlus size={28}/><span>上传一张图片作为工作台背景</span><small>图片将在这里完整预览</small></div>}</div>
        <div className="appearance-background-footer"><div className="appearance-background-info"><b>{background ? '当前背景' : '尚未设置背景'}</b><span title={background?.name}>{background?.name || '选择喜欢的图片，打造你的工作台'}</span></div><div className="appearance-actions"><button type="button" disabled={!ready || busy} onClick={() => picker.current?.click()}><Upload size={15}/>{busy ? '处理中…' : background ? '更换背景' : '上传背景'}</button>{background && <button type="button" disabled={busy} onClick={remove}><Trash2 size={15}/>移除</button>}</div></div>
      </div>
      <label className="appearance-opacity" htmlFor="page-opacity"><span><b>上层页面不透明度</b><output htmlFor="page-opacity">{preferences.opacity}%</output></span><input id="page-opacity" type="range" min="0" max="100" step="1" value={preferences.opacity} onChange={event => update({ opacity: Number(event.target.value) })}/><small>数值越低，背景越清晰；100% 为不透明。文字和图片保持清晰。</small></label>
      {error && <p className="appearance-error" role="alert">{error}</p>}
    </section>
  </div>;
}
