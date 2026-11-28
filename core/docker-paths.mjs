import path from 'node:path';

// Stable aliases let the Linux container address Windows drive paths.
export function dockerDirectoryMappings(root, roots = [root], platform = process.platform) {
  const api = platform === 'win32' ? path.win32 : path.posix;
  const equal = (a, b) => platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
  const unique = roots.filter((directory, index) => !roots.slice(0, index).some(previous => equal(directory, previous)));
  return [{ source: root, target: '/workspace' }, ...unique.filter(directory => !equal(directory, root)).map((source, index) => {
    if (platform === 'win32' && (!/^[a-z]:\\/i.test(source) || source.startsWith('\\\\'))) throw new Error('Docker 额外目录必须是本机盘符绝对路径');
    if (!api.isAbsolute(source)) throw new Error('Docker 目录必须使用绝对路径');
    return { source, target: platform === 'win32' ? `/mli-directories/${index + 1}` : source };
  })];
}

export function dockerProtectedTarget(item, mappings, platform = process.platform) {
  const api = platform === 'win32' ? path.win32 : path.posix;
  const owner = mappings.find(mapping => mapping.source === item.root) || mappings[0];
  const relative = api.relative(owner.source, item.source);
  if (relative === '..' || relative.startsWith('..' + api.sep) || api.isAbsolute(relative)) throw new Error('Docker 保护路径超出挂载目录');
  return path.posix.join(owner.target, relative.split(api.sep).join('/'));
}
