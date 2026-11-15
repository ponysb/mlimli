export function resolveIconDefinition(theme,name,directory=false,light=false){const map=light?{...theme,...theme.light}:theme;const lower=String(name).toLowerCase();let id;
 if(directory)id=map.folderNames?.[name]||map.folderNames?.[lower]||map.folder;
 else {id=map.fileNames?.[name]||map.fileNames?.[lower];if(!id){const parts=lower.split('.');for(let i=1;i<parts.length;i++){id=map.fileExtensions?.[parts.slice(i).join('.')];if(id)break;}}id ||= map.file;}
 return theme.iconDefinitions?.[id]||null;
}
export function themeResourcePath(root,relative){if(typeof relative!=='string'||relative.includes('\\')||relative.includes('\0')||/^[a-z]+:|^\/\//i.test(relative)||relative.startsWith('/'))throw new Error('图标必须引用主题目录内的本地资源');const parts=root.split('/').filter(Boolean);for(const part of relative.split('/')){if(part==='..'){if(!parts.length)throw new Error('图标资源越界');parts.pop();}else if(part&&part!=='.')parts.push(part);}return parts.join('/');}
export function validateIconTheme(theme){if(!theme||typeof theme!=='object'||!theme.iconDefinitions||typeof theme.iconDefinitions!=='object'||Array.isArray(theme.iconDefinitions))throw new Error('无效 VS Code 图标主题');if(Object.keys(theme.iconDefinitions).length>20000)throw new Error('图标定义过多');return theme;}
