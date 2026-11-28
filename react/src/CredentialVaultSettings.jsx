import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Plus, Save, ShieldCheck, Trash2, X, Globe, Sparkles, SlidersHorizontal, ChevronRight } from 'lucide-react';
import './credential-vault.css';

const EMPTY_FIELD = { name: '', label: '', type: 'text', description: '', exposeToAgent: false, value: '' };
const TYPE_LABELS = { text: '文本', password: '密码', secret: '密钥', url: '网址', number: '数字', boolean: '布尔值' };
const TEMPLATE_ICONS = { 'website-login': Globe, 'aigc-service': Sparkles };

function blankForm(template) {
  return {
    id: '',
    name: template?.name || '自定义存储项',
    description: template?.description || '',
    templateId: template?.id || '',
    fields: (template?.fields || [{ ...EMPTY_FIELD, name: 'field_1', label: '新字段' }]).map(field => ({ ...EMPTY_FIELD, ...field, value: '' })),
  };
}

export default function CredentialVaultSettings({ get, post, onError }) {
  const [entries, setEntries] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [visibleFields, setVisibleFields] = useState({});
  const [notice, setNotice] = useState('');

  async function load() {
    const result = await get('/api/credentials');
    setEntries(result.entries || []);
    setTemplates(result.templates || []);
  }

  useEffect(() => { load().catch(onError); }, []);

  function newEntry(template) {
    setForm(blankForm(template));
    setRevealed(false);
    setVisibleFields({});
    setNotice('');
  }

  function editEntry(entry) {
    setForm({ ...entry, fields: entry.fields.map(field => ({ ...field, value: '' })) });
    setRevealed(false);
    setVisibleFields({});
    setNotice('');
  }

  async function revealSavedValues() {
    if (!form?.id || revealed) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/credentials/${encodeURIComponent(form.id)}/reveal`, { method: 'POST', headers: { 'content-type': 'application/json' } });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '无法回显');
      setForm(current => ({ ...current, fields: current.fields.map(field => ({ ...field, value: result.values?.[field.name] ?? '' })) }));
      setRevealed(true);
    } catch (error) { onError?.(error); } finally { setBusy(false); }
  }

  function updateField(index, patch) {
    setForm(current => ({ ...current, fields: current.fields.map((field, i) => i === index ? { ...field, ...patch } : field) }));
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await post('/api/credentials', {
        ...form,
        fields: form.fields.map(({ value, ...field }) => field),
        values: Object.fromEntries(form.fields.filter(field => field.value !== '').map(field => [field.name, field.value])),
      });
      setNotice('已安全保存');
      setForm(null);
      await load();
    } catch (error) {
      onError?.(error);
    } finally {
      setBusy(false);
    }
  }

  async function remove(entry) {
    if (!window.confirm(`删除“${entry.name}”？`)) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/credentials/${encodeURIComponent(entry.id)}`, { method: 'DELETE', headers: { 'content-type': 'application/json' } });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '删除失败');
      await load();
      setNotice('已删除');
    } catch (error) {
      onError?.(error);
    } finally {
      setBusy(false);
    }
  }

  return <div className="page-content credential-vault-page">
    <section className="section-block credential-vault-main">
      <div className="section-head">
        <div className="credential-vault-title"><h2><KeyRound size={18}/>密码存储</h2><details className="credential-vault-security">
          <summary aria-label="安全存储方式" title="安全存储方式"><ShieldCheck size={15}/></summary>
          <div><span>系统密钥环优先</span><span>加密保存</span><span>AI 默认只用变量</span></div>
        </details></div>
        <button className="primary-action" onClick={() => newEntry()}><Plus size={14}/>新建</button>
      </div>
      {notice && <div className="credential-vault-notice" role="status">{notice}</div>}
      <div className="credential-entry-list">
        {entries.map(entry => <article className="credential-entry" key={entry.id}>
          <div>
            <h3>{entry.name}</h3>
            <p>{entry.description || '自定义存储项'}</p>
            <div className="credential-entry-fields">{entry.fields.map(field => <span key={field.name} className={field.exposeToAgent ? 'allowed' : 'variable-only'}>{field.label}{field.exposeToAgent ? ' · 可读明文' : ' · 可用变量'}</span>)}</div>
          </div>
          <div className="credential-entry-actions">
            <button onClick={() => editEntry(entry)} disabled={busy}>编辑</button>
            <button className="danger-action" onClick={() => remove(entry)} disabled={busy}><Trash2 size={13}/>删除</button>
          </div>
        </article>)}
      </div>
      {!entries.length && <div className="credential-empty">保存常用网站账号，或图片、视频等 AI 服务信息</div>}
    </section>

    {form && <div className="credential-dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setForm(null); }}>
      <form className="credential-dialog" onSubmit={save}>
        <header>
          <div><h2>{form.id ? '编辑存储项' : '填写信息'}</h2></div>
          <button type="button" aria-label="关闭" onClick={() => setForm(null)} disabled={busy}><X size={17}/></button>
        </header>

        {!form.id && <div className="credential-inline-templates" aria-label="选择信息类型">
          {templates.map(template => {
            const Icon = TEMPLATE_ICONS[template.id] || KeyRound;
            const selected = form.templateId === template.id;
            return <button type="button" className={`credential-inline-template ${selected ? 'selected' : ''}`} key={template.id} onClick={() => newEntry(template)}>
              <span className="credential-template-icon"><Icon size={18}/></span>
              <span className="credential-template-copy"><b>{template.id === 'website-login' ? '网站账号' : template.id === 'aigc-service' ? 'AI 服务' : template.name}</b><small>{template.id === 'website-login' ? '网址、用户名和密码' : template.id === 'aigc-service' ? 'API Key、地址和模型名称' : template.description}</small></span>
              <ChevronRight size={16}/>
            </button>;
          })}
          <button type="button" className={`credential-inline-template ${!form.templateId ? 'selected' : ''}`} onClick={() => newEntry(null)}>
            <span className="credential-template-icon"><SlidersHorizontal size={18}/></span>
            <span className="credential-template-copy"><b>自己设置</b><small>自己添加字段</small></span>
            <ChevronRight size={16}/>
          </button>
        </div>}

        <label className="credential-name-label">名称<input required maxLength={100} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} placeholder="例如：公司官网账号"/></label>

        {form.id && <button type="button" className="credential-reveal-button" onClick={revealSavedValues} disabled={busy || revealed}>{revealed ? <><EyeOff size={14}/>已回显</> : <><Eye size={14}/>回显已保存值</>}</button>}

        <div className="credential-simple-fields">
          {form.fields.map((field, index) => <article className="credential-simple-field" key={`${index}-${field.name}`}>
            <span>{!form.templateId ? <input className="credential-field-label-input" aria-label="字段名称" value={field.label} onChange={event => updateField(index, { label: event.target.value })} placeholder="字段名称"/> : field.label || '新字段'}</span>
            <div className="credential-value-control"><input aria-label={field.label || '字段值'} id={`credential-value-${index}`} type={['password', 'secret'].includes(field.type) && !visibleFields[field.name] ? 'password' : 'text'} value={field.value} onChange={event => updateField(index, { value: event.target.value })} placeholder={form.id && !revealed ? '点击上方回显' : form.id ? '留空表示不修改' : `填写${field.label || '内容'}`}/>{revealed && ['password', 'secret'].includes(field.type) && <button type="button" aria-label={visibleFields[field.name] ? '隐藏值' : '显示值'} onClick={() => setVisibleFields(current => ({ ...current, [field.name]: !current[field.name] }))}>{visibleFields[field.name] ? <EyeOff size={15}/> : <Eye size={15}/>}</button>}</div>
          </article>)}
        </div>

        <details className="credential-entry-advanced credential-ai-settings">
          <summary>允许 AI 读取明文</summary>
          <p className="credential-access-hint">未勾选的字段可直接作为变量使用，勾选后才会把值交给 AI。</p>
          <div className="credential-ai-permissions">
            {form.fields.map((field, index) => <label key={`${index}-${field.name}`}><input type="checkbox" checked={field.exposeToAgent} onChange={event => updateField(index, { exposeToAgent: event.target.checked })}/>{field.label || '新字段'}</label>)}
          </div>
        </details>

        <details className="credential-entry-advanced credential-field-settings">
          <summary>字段设置</summary>
          <div className="credential-advanced-fields">
            <div className="credential-advanced-field-head"><span>显示名称</span><span>变量名</span><span>类型</span><span>说明</span><span></span></div>
            {form.fields.map((field, index) => <div className="credential-advanced-field-row" key={`${index}-${field.name}`}>
              <input aria-label="显示名称" required value={field.label} onChange={event => updateField(index, { label: event.target.value })}/>
              <input aria-label="变量名" required pattern="[A-Za-z_][A-Za-z0-9_.-]*" title="以英文字母或下划线开头" value={field.name} onChange={event => updateField(index, { name: event.target.value })}/>
              <select aria-label="类型" value={field.type} onChange={event => updateField(index, { type: event.target.value })}>{Object.entries(TYPE_LABELS).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select>
              <input aria-label="说明" value={field.description} onChange={event => updateField(index, { description: event.target.value })} placeholder="选填"/>
              <button type="button" className="credential-remove-field" onClick={() => setForm(current => ({ ...current, fields: current.fields.filter((_, fieldIndex) => fieldIndex !== index) }))} disabled={form.fields.length <= 1}><Trash2 size={13}/></button>
            </div>)}
            <button type="button" className="credential-add-field" onClick={() => setForm(current => ({ ...current, fields: [...current.fields, { ...EMPTY_FIELD, name: `field_${current.fields.length + 1}`, label: '新字段' }] }))}><Plus size={14}/>添加字段</button>
          </div>
        </details>

        <footer>
          <span className="credential-save-hint"><ShieldCheck size={14}/>本机加密保存</span>
          <button type="button" onClick={() => setForm(null)} disabled={busy}>取消</button>
          <button className="primary-action" type="submit" disabled={busy}><Save size={14}/>{busy ? '保存中…' : '保存'}</button>
        </footer>
      </form>
    </div>}
  </div>;
}
