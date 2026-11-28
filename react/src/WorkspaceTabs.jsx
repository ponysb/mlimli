import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { Plus, X } from 'lucide-react';

export default function WorkspaceTabs({ tabs, activeId, onSelect, onClose, onNew }) {
  const listRef = useRef(null);
  const closingFocus = useRef(null);
  useLayoutEffect(() => {
    const list = listRef.current;
    const active = list?.querySelector('[role="tab"][aria-selected="true"]');
    if (!active || !list) return;
    if (closingFocus.current && !tabs.some(tab => tab.id === closingFocus.current)) {
      active.focus({ preventScroll: true });
      closingFocus.current = null;
    }
    // Scroll only the tab strip; scrollIntoView can also move the workspace.
    const reveal = () => {
      const item = active.parentElement;
      const left = list.scrollLeft + item.getBoundingClientRect().left - list.getBoundingClientRect().left;
      if (left < list.scrollLeft) list.scrollLeft = left;
      else if (left + item.offsetWidth > list.scrollLeft + list.clientWidth) list.scrollLeft = left + item.offsetWidth - list.clientWidth;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    return () => observer.disconnect();
  }, [activeId, tabs.length]);

  useEffect(() => {
    const cycle = event => {
      if (event.defaultPrevented || !event.ctrlKey || event.altKey || event.metaKey) return;
      if (!['Tab', 'PageUp', 'PageDown'].includes(event.key)) return;
      event.preventDefault();
      const step = event.key === 'PageUp' || event.key === 'Tab' && event.shiftKey ? -1 : 1;
      const index = tabs.findIndex(tab => tab.id === activeId);
      onSelect(tabs[(index + step + tabs.length) % tabs.length].id);
    };
    window.addEventListener('keydown', cycle);
    return () => window.removeEventListener('keydown', cycle);
  }, [tabs, activeId, onSelect]);

  function close(id) {
    const focused = document.activeElement;
    closingFocus.current = focused?.closest('.workspace-file-tab')?.querySelector('[role="tab"]')?.dataset.tabId === id ? id : null;
    onClose(id);
  }

  function onKeyDown(event) {
    if (event.target.getAttribute('role') !== 'tab') return;
    const index = tabs.findIndex(tab => tab.id === event.target.dataset.tabId);
    let next;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = tabs.length - 1;
    if (next == null) return;
    event.preventDefault();
    onSelect(tabs[next].id);
    listRef.current.querySelectorAll('[role="tab"]')[next]?.focus({ preventScroll: true });
  }

  return <div className="workspace-tabs" role="tablist" aria-label="工作区标签页" ref={listRef} onKeyDown={onKeyDown}>
    {tabs.map(tab => <div key={tab.id} className={`workspace-file-tab ${activeId === tab.id ? 'active' : ''}`} onMouseDown={event => { if (event.button === 1) event.preventDefault(); }} onAuxClick={event => { if (event.button === 1 && tab.closable) { event.preventDefault(); close(tab.id); } }}>
      <button role="tab" data-tab-id={tab.id} aria-selected={activeId === tab.id} tabIndex={activeId === tab.id ? 0 : -1} title={tab.title || tab.label} onClick={() => onSelect(tab.id)}>{tab.icon}<span>{tab.label}</span></button>
      {tab.closable && <button className="workspace-tab-close" aria-label={`关闭 ${tab.label}`} title="关闭标签页" onClick={() => close(tab.id)}><X size={12}/></button>}
    </div>)}
    <button className="workspace-new-tab" title="新建网页标签页" aria-label="新建网页标签页" onClick={onNew}><Plus size={17}/></button>
  </div>;
}
