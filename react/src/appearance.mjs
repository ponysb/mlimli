export const APPEARANCE_KEY = 'mli.appearance.v1';
export const DEFAULT_APPEARANCE = Object.freeze({ mode: 'light', opacity: 88 });
export const MAX_BACKGROUND_BYTES = 30 * 1024 * 1024;
export function normalizeAppearance(value = {}) {
  const opacity = Number(value.opacity);
  return { mode: value.mode === 'dark' ? 'dark' : 'light', opacity: Number.isFinite(opacity) ? Math.min(100, Math.max(0, opacity)) : 88 };
}
export function readAppearance(storage) {
  try { return normalizeAppearance(JSON.parse(storage.getItem(APPEARANCE_KEY)) || {}); }
  catch { return { ...DEFAULT_APPEARANCE }; }
}
export function validateBackground(file) {
  if (!file || !/\.(gif|png|jpe?g|webp)$/i.test(file.name) || (file.type && !['image/gif', 'image/png', 'image/jpeg', 'image/webp'].includes(file.type))) throw new Error('请选择 GIF、PNG、JPG 或 WebP 图片。');
  if (!file.size || file.size > MAX_BACKGROUND_BYTES) throw new Error('背景图大小须在 0～30 MB 之间。');
}
export function applyAppearance(preferences, root = document.documentElement) {
  root.dataset.theme = preferences.mode;
  root.style.colorScheme = preferences.mode;
  root.style.setProperty('--page-opacity', String(preferences.opacity / 100));
}
function backgroundStore(action, value) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('mli-appearance', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('background');
    request.onerror = () => reject(new Error('无法访问本机背景存储，请检查浏览器存储权限。'));
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction('background', action === 'read' ? 'readonly' : 'readwrite');
      const store = transaction.objectStore('background');
      const operation = action === 'read' ? store.get('image') : action === 'remove' ? store.delete('image') : store.put(value, 'image');
      transaction.oncomplete = () => { db.close(); resolve(operation.result); };
      transaction.onabort = transaction.onerror = () => { db.close(); reject(new Error('背景图保存失败，本机存储空间可能不足。')); };
    };
  });
}
export const loadBackground = () => backgroundStore('read');
export const saveBackground = value => backgroundStore('save', value);
export const removeBackground = () => backgroundStore('remove');
