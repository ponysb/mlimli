// plugins/computer-use —— 桌面操作插件（仅 Windows，L3 敏感操作）
// Node 不直接碰 GUI：全部通过 PowerShell 脚本桥接（System.Drawing 截图 / user32 鼠标键盘 / UIA 控件树）
// 使用守则：能走 API 就不走 GUI；UIA 文本定位优先于像素坐标；每步操作后通过 UIA 或截图验证。
import fs from 'node:fs';
import path from 'node:path';
import { powershell } from './process.mjs';
import { agentDataDir, resolveInWorkspace } from '../../core/paths.mjs';

const psq = (s) => `'${String(s).replace(/'/g, "''")}'`;

const DPI = `[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();`;
const WINDOWS = `using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public class DesktopWindow { public IntPtr Handle; public uint Pid; public string Title; }
public class W {
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc callback, IntPtr p);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int command);
  public static List<DesktopWindow> Visible() {
    var windows = new List<DesktopWindow>();
    EnumWindows((h, p) => { var text = new StringBuilder(4096); uint pid;
      if (IsWindowVisible(h) && GetWindowText(h, text, text.Capacity) > 0) {
        GetWindowThreadProcessId(h, out pid); windows.Add(new DesktopWindow { Handle=h, Pid=pid, Title=text.ToString() });
      } return true; }, IntPtr.Zero);
    return windows;
  }
}`;

const SCRIPTS = {
  screenshot: (out) => `$ErrorActionPreference='Stop'
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class W { ${DPI} }'
[W]::SetProcessDPIAware() | Out-Null
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$b = [System.Windows.Forms.SystemInformation]::VirtualScreen
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.X, $b.Y, 0, 0, $bmp.Size)
$bmp.Save(${psq(out)}, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
Write-Output ('OK ' + $b.Width + 'x' + $b.Height)`,

  list_windows: () => `$ErrorActionPreference='Stop'
Add-Type -TypeDefinition ${psq(WINDOWS)}
[W]::Visible() | ForEach-Object {
  $process = Get-Process -Id $_.Pid -ErrorAction SilentlyContinue
  '{0}|{1}|{2}' -f $_.Pid, $process.ProcessName, $_.Title.Replace('|','/')
}`,

  focus_window: (title, pid) => `$ErrorActionPreference='Stop'
Add-Type -TypeDefinition ${psq(WINDOWS)}
$p = [W]::Visible() | Where-Object { ${pid ? `$_.Pid -eq ${pid}` : `$_.Title.IndexOf(${psq(title)}, [StringComparison]::OrdinalIgnoreCase) -ge 0`} } | Select-Object -First 1
if (-not $p) { throw '未找到目标窗口' }
[W]::ShowWindow($p.Handle, 9) | Out-Null
Start-Sleep -Milliseconds 120
[W]::SetForegroundWindow($p.Handle) | Out-Null
Start-Sleep -Milliseconds 120
if ([W]::GetForegroundWindow() -ne $p.Handle) { throw '目标窗口未能获得焦点，请手动切换到该窗口后重试' }
Write-Output ('OK 已聚焦：' + $p.Title)`,

  mouse_click: (x, y, dbl) => `$ErrorActionPreference='Stop'
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class W { ${DPI} [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr e); }'
[W]::SetProcessDPIAware() | Out-Null
[W]::SetCursorPos(${x}, ${y}) | Out-Null
Start-Sleep -Milliseconds 100
[W]::mouse_event(2,0,0,0,[UIntPtr]::Zero); [W]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
${dbl ? 'Start-Sleep -Milliseconds 90\n[W]::mouse_event(2,0,0,0,[UIntPtr]::Zero); [W]::mouse_event(4,0,0,0,[UIntPtr]::Zero)' : ''}
Write-Output "OK 点击 (${x}, ${y})${dbl ? ' 双击' : ''}"`,

  type_text: (text) => `$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.SendKeys]::SendWait(${psq(text)})
Write-Output 'OK 已输入文本'`,

  read_screen: (depth) => `$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$timer = [Diagnostics.Stopwatch]::StartNew()
$script:visited = 0
$script:truncated = $false
$f = $null
try { $f = [System.Windows.Automation.AutomationElement]::FocusedElement } catch {}
if (-not $f) { throw '无法读取聚焦窗口，请先 focus_window 聚焦目标窗口或使用 screenshot；不会扫描整个桌面' }
else {
  $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
  $current = $f
  while ($current -and $current.Current.ControlType -ne [System.Windows.Automation.ControlType]::Window) {
    if ($timer.ElapsedMilliseconds -ge 4000) { break }
    $parent = $walker.GetParent($current)
    if (-not $parent -or $parent -eq [System.Windows.Automation.AutomationElement]::RootElement) { break }
    $current = $parent
  }
  if ($current) { $f = $current }
}
function Walk($e, $d) {
  if ($script:visited -ge 300 -or $timer.ElapsedMilliseconds -ge 4000) { $script:truncated = $true; return }
  $script:visited++
  try {
    $n = $e.Current.Name
    if ($n -and $n.Length -gt 300) { $n = $n.Substring(0,300) }
    $t = $e.Current.ControlType.ProgrammaticName -replace 'ControlType.', ''
    $rect = $e.Current.BoundingRectangle
    $pos = ''
    if ($rect -and $rect.Width -gt 0) { $pos = ' @' + [int]$rect.X + ',' + [int]$rect.Y }
    if (-not $n) { $n = '(无名称)' }
    Write-Output (('  ' * $d) + '[' + $t + '] ' + $n + $pos)
    if ($d -lt ${depth}) {
      $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
      $k = $walker.GetFirstChild($e)
      while ($k) {
        if ($script:visited -ge 300 -or $timer.ElapsedMilliseconds -ge 4000) { $script:truncated = $true; break }
        Walk $k ($d + 1)
        if ($script:truncated) { break }
        $k = $walker.GetNextSibling($k)
      }
    }
  } catch {}
}
Walk $f 0
if ($script:truncated) { Write-Output '[控件树达到 300 节点或 4 秒读取上限，请聚焦更小范围或使用截图]' }`,

  key_tap: (key) => `$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.SendKeys]::SendWait(${psq(key)})
Write-Output 'OK 已发送按键'`,
};

/** SendKeys 特殊字符转义（+^%~(){}[] 有控制含义） */
function escapeSendKeys(text) {
  return String(text).replace(/([+^%~(){}[\]])/g, '{$1}');
}

function desktopOptions(ctx = {}, timeoutMs) {
  return { signal: ctx.signal, timeoutMs: Math.min(Number(ctx.timeoutMs) > 0 ? Number(ctx.timeoutMs) : timeoutMs, timeoutMs) };
}

export default async function setup(ctx) {
  if (process.platform !== 'win32') {
    ctx.log('非 Windows 平台，computer use 插件工具不可用（跳过注册）');
    return;
  }

  const command = {
    description: '操作系统界面或原生桌面软件；网页任务使用内置浏览器',
    template: '先核对用户目标：普通网页使用 open_url/browser_*；应用台中的已保存应用使用 app_*，不进入桌面循环；只有用户明确要求操作系统界面、桌面软件或外部浏览器时，才按桌面操作技能执行，先 screenshot 与 read_screen，能走 API/office_* 就不要点 GUI。用户目标：{{args}}。每个改变界面的桌面动作后用 read_screen 或 screenshot 验证；DOM/UIA 已能确认结果时不重复截图。工具超时后先核对界面，不能盲目重放点击或输入。',
  };
  ctx.registerCommand('/computer-use', command);
  ctx.registerCommand('/desktop', { ...command, description: 'computer use 桌面操作（兼容旧命令）' });

  ctx.registerTool({
    name: 'screenshot',
    description: '截取宿主整个屏幕为 PNG，用于用户明确要求的桌面任务。普通网页使用 open_url/browser_*，应用台使用 app_*，不以本工具作为网页操作失败的自动替代路径。坐标体系与 mouse_click 一致（物理像素）。',
    parameters: { type: 'object', properties: {} },
    permission: 'L3',
    capability: 'desktop',
    async run(args, ctx) {
      const dir = path.join(agentDataDir(), 'screenshots');
      fs.mkdirSync(dir, { recursive: true });
      const out = path.join(dir, `shot-${Date.now()}.png`);
      const info = await powershell(SCRIPTS.screenshot(out), desktopOptions(ctx, 12000));
      const b64 = fs.readFileSync(out).toString('base64');
      const dataUrl = `data:image/png;base64,${b64}`;
      return { content: `截图完成（${info}），已保存 ${path.relative(process.cwd(), out)}`, image: dataUrl, ui: { kind: 'image', dataUrl, title: '屏幕截图' } };
    },
  });

  ctx.registerTool({
    name: 'list_windows',
    description: '列出宿主可见顶层窗口：PID、进程名、窗口标题（只读）。仅用于已开启桌面会话的桌面任务；内置浏览器页面用 app_list/app_snapshot 查询，不需要枚举桌面窗口。',
    parameters: { type: 'object', properties: {} },
    permission: 'L0',
    capability: 'desktop',
    async run(_args, ctx) {
      const out = await powershell(SCRIPTS.list_windows(), desktopOptions(ctx, 8000));
      return { content: out || '(没有可见窗口)' };
    },
  });

  ctx.registerTool({
    name: 'read_screen',
    description: '读取当前聚焦窗口的 UI 控件树（UIA）：控件类型+文本。用于精确定位按钮/输入框，优先于像素坐标点击。',
    parameters: {
      type: 'object',
      properties: { depth: { type: 'number', description: '遍历深度（默认 4，最大 8）；最多 300 节点及 4 秒遍历' } },
    },
    permission: 'L3',
    capability: 'desktop',
    async run({ depth }, ctx) {
      const level = Number.isFinite(Number(depth)) ? Math.min(Math.max(Math.floor(Number(depth)), 1), 8) : 4;
      const out = await powershell(SCRIPTS.read_screen(level), desktopOptions(ctx, 10000));
      return { content: out ? out.split('\n').slice(0, 301).join('\n') : '(窗口无文本控件)' };
    },
  });

  ctx.registerTool({
    name: 'focus_window',
    description: '把指定窗口带到前台并聚焦。用 title 子串模糊匹配，或给 pid。',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '窗口标题（子串匹配）' },
        pid: { type: 'number' },
      },
    },
    permission: 'L3',
    capability: 'desktop',
    async run({ title, pid }, ctx) {
      if (!title && !pid) throw new Error('需要 title 或 pid');
      return { content: await powershell(SCRIPTS.focus_window(title ?? '', pid), desktopOptions(ctx, 8000)) };
    },
  });

  ctx.registerTool({
    name: 'mouse_click',
    description: '移动鼠标并单击（x,y 为截图中的物理像素坐标；double=true 双击）。坐标必须来自最新 screenshot。',
    parameters: {
      type: 'object',
      properties: {
        x: { type: 'number' }, y: { type: 'number' },
        double: { type: 'boolean' },
      },
      required: ['x', 'y'],
    },
    permission: 'L3',
    capability: 'desktop',
    async run({ x, y, double: dbl }, ctx) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('坐标必须为有效数字');
      return { content: await powershell(SCRIPTS.mouse_click(Math.round(x), Math.round(y), !!dbl), desktopOptions(ctx, 8000)) };
    },
  });

  ctx.registerTool({
    name: 'type_text',
    description: '向当前聚焦窗口键入文本（自动转义 SendKeys 特殊字符；raw=true 时按控制序列原样发送，如 {ENTER}^c）。',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        raw: { type: 'boolean' },
      },
      required: ['text'],
    },
    permission: 'L3',
    capability: 'desktop',
    async run({ text, raw }, ctx) {
      if (typeof text !== 'string' || text.length > 10000) throw new Error('桌面输入文本须为 10000 字符以内的字符串');
      return { content: await powershell(SCRIPTS.type_text(raw ? text : escapeSendKeys(text)), desktopOptions(ctx, 12000)) };
    },
  });

  ctx.registerTool({
    name: 'key_tap',
    description: '发送单个按键/组合键到聚焦窗口（SendKeys 语法：{ENTER}、{TAB}、^c、%{F4} 等）。',
    parameters: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'] },
    permission: 'L3',
    capability: 'desktop',
    async run({ key }, ctx) {
      if (typeof key !== 'string' || key.length > 200) throw new Error('按键序列过长或无效');
      return { content: await powershell(SCRIPTS.key_tap(key), desktopOptions(ctx, 8000)) };
    },
  });
}
