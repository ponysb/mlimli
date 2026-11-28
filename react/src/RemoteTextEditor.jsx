import { useAppearance } from './Appearance.jsx';
import React, { useMemo, useRef } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { EditorState } from '@codemirror/state';
import { drawSelection, keymap } from '@codemirror/view';
import { openSearchPanel, searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { markdown } from '@codemirror/lang-markdown';
import { python } from '@codemirror/lang-python';
import { sql } from '@codemirror/lang-sql';
import { latexLanguage, typstLanguage } from './typesetting-language.mjs';
export function languageExtensions(name = '') {
  const ext = name.split('.').pop().toLowerCase();
  if (['js','jsx','mjs','cjs','ts','tsx'].includes(ext)) return [javascript({jsx: /x$/.test(ext), typescript: /^ts/.test(ext)})];
  if (['json','jsonc'].includes(ext)) return [json()];
  if (['css','scss','less'].includes(ext)) return [css()];
  if (['html','htm','xml','svg','vue'].includes(ext)) return [html()];
  if (['md','mdx'].includes(ext)) return [markdown()];
  if (ext === 'py') return [python()];
  if (ext === 'sql') return [sql()];
  if (['tex','latex','sty','cls'].includes(ext)) return [latexLanguage];
  if (ext === 'typ') return [typstLanguage];
  return [];
}
export default function RemoteTextEditor({name, value, onChange, onSave}) {
  const { preferences } = useAppearance();
  const view = useRef(null), save = useRef(onSave); save.current = onSave;
  const extensions = useMemo(() => [
    ...languageExtensions(name), EditorState.allowMultipleSelections.of(true), drawSelection(), highlightSelectionMatches(),
    keymap.of([{key:'Mod-s',run:()=>{save.current?.();return true;}}, ...searchKeymap]),
  ], [name]);
  return <div className="remote-text-editor"><div className="remote-editor-tools"><button type="button" onClick={()=>view.current && openSearchPanel(view.current)}>查找 / 替换</button><small>⌘/Ctrl F · Alt/Option 点击添加光标</small></div><CodeMirror className="code-editor" value={value} height="100%" extensions={extensions} onCreateEditor={v=>{view.current=v;}} onChange={onChange} basicSetup={{lineNumbers:true,foldGutter:true,highlightActiveLine:true,searchKeymap:true,highlightSelectionMatches:true,allowMultipleSelections:true}} theme={preferences.mode}/></div>;
}
