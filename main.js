'use strict';

const {
  app, BrowserWindow, Tray, Menu,
  nativeImage, screen, ipcMain, Notification, shell, powerSaveBlocker
} = require('electron');
const path    = require('path');
const https   = require('https');
const { Anthropic } = require('@anthropic-ai/sdk');

// ── Config ─────────────────────────────────────────
const PANEL_W     = 380;
const PANEL_H     = 680;
const WIDE_W      = 1280;
const WIDE_H      = 860;
const MINI_W      = 304;
const MINI_H_COMPACT  = 104;
const MINI_H_EXPANDED = 156;

// ── State ──────────────────────────────────────────
let tray       = null;
let panel      = null;
let wide       = null;
let miniTimer  = null;
let isQuitting = false;
let isTimerRunning = false;
/** 最近一次发送到悬浮计时的状态 (供菜单栏 / 宽屏在打开时与悬浮窗对齐) */
let lastMiniTimerPayload = null;
/** 主进程墙钟截止 (宽屏隐藏后 renderer 节流时仍由主进程驱动倒计时) */
let timerDeadlineMs = null;
let mainTimerIntervalId = null;
let powerSaveBlockerId = null;

const MAIN_TIMER_TICK_MS = 250;

function setTimerPowerSaveBlocker(active) {
  if (active) {
    if (powerSaveBlockerId == null) {
      powerSaveBlockerId = powerSaveBlocker.start('prevent-app-suspension');
    }
  } else if (powerSaveBlockerId != null) {
    powerSaveBlocker.stop(powerSaveBlockerId);
    powerSaveBlockerId = null;
  }
}

function formatTimerClockMain(secs) {
  const s = Math.max(0, Math.floor(Number(secs) || 0));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function stopMainTimerDriver() {
  if (mainTimerIntervalId != null) {
    clearInterval(mainTimerIntervalId);
    mainTimerIntervalId = null;
  }
  setTimerPowerSaveBlocker(false);
}

function rememberMiniTimerPayload(data) {
  if (!data || typeof data !== 'object') return;
  const remaining = Number(data.remaining);
  const total = Number(data.total);
  const running = Boolean(data.running);
  const endsAtRaw = Number(data.endsAt);
  const tot = Number.isFinite(total) ? Math.max(1, total) : 1;
  let rem = Number.isFinite(remaining) ? Math.max(0, Math.floor(remaining)) : 0;
  if (Number.isFinite(endsAtRaw) && endsAtRaw > 0) {
    timerDeadlineMs = endsAtRaw;
  } else if (!running) {
    timerDeadlineMs = null;
  } else if (running && rem > 0 && (!Number.isFinite(timerDeadlineMs) || timerDeadlineMs <= Date.now())) {
    // 宽屏隐藏后 renderer 可能不再上报 endsAt，由主进程根据剩余秒数推算截止时刻
    timerDeadlineMs = Date.now() + rem * 1000;
  }
  if (running && Number.isFinite(timerDeadlineMs)) {
    rem = Math.min(tot, Math.max(0, Math.ceil((timerDeadlineMs - Date.now()) / 1000)));
  }
  lastMiniTimerPayload = {
    task: String(data.task || data.taskName || 'Focus task').trim() || 'Focus task',
    remaining: rem,
    total: tot,
    running: running && rem > 0,
    sub: typeof data.sub === 'string' ? data.sub : '',
    planIdx: data.planIdx,
    timeStr: typeof data.timeStr === 'string' ? data.timeStr : formatTimerClockMain(rem),
    musicTitle: typeof data.musicTitle === 'string' ? data.musicTitle : '',
    musicAvailable: Boolean(data.musicAvailable),
    musicPlaying: Boolean(data.musicPlaying),
    musicVolume: (() => {
      const mv = Number(data.musicVolume);
      if (Number.isFinite(mv)) return Math.min(1, Math.max(0, mv));
      return 0.65;
    })(),
    endsAt: Number.isFinite(timerDeadlineMs) ? timerDeadlineMs : undefined,
    updatedAt: Date.now(),
  };
  isTimerRunning = Boolean(lastMiniTimerPayload.running);
  syncMainTimerDriver();
}

function syncMainTimerDriver() {
  if (lastMiniTimerPayload?.running && Number.isFinite(timerDeadlineMs)) {
    setTimerPowerSaveBlocker(true);
    if (mainTimerIntervalId == null) {
      tickMainTimerDriver();
      mainTimerIntervalId = setInterval(tickMainTimerDriver, MAIN_TIMER_TICK_MS);
    }
  } else {
    stopMainTimerDriver();
  }
}

function broadcastTimerSyncToRenderers() {
  if (!lastMiniTimerPayload) return;
  if (panel && !panel.isDestroyed()) {
    try {
      panel.webContents.send('timer:sync-from-main', lastMiniTimerPayload);
    } catch (_) {}
  }
  if (wide && !wide.isDestroyed()) {
    try {
      wide.webContents.send('timer:sync-from-main', lastMiniTimerPayload);
    } catch (_) {}
  }
}

/** @deprecated 保留别名 */
function broadcastTimerSyncToPanel() {
  broadcastTimerSyncToRenderers();
}

function tickMainTimerDriver() {
  if (!lastMiniTimerPayload?.running || !Number.isFinite(timerDeadlineMs)) {
    stopMainTimerDriver();
    return;
  }
  const tot = Math.max(1, lastMiniTimerPayload.total);
  const rem = Math.min(tot, Math.max(0, Math.ceil((timerDeadlineMs - Date.now()) / 1000)));
  const next = {
    ...lastMiniTimerPayload,
    remaining: rem,
    total: tot,
    running: rem > 0,
    timeStr: formatTimerClockMain(rem),
    pct: 1 - rem / tot,
    endsAt: timerDeadlineMs,
    updatedAt: Date.now(),
  };
  lastMiniTimerPayload = next;
  isTimerRunning = rem > 0;
  if (miniTimer && !miniTimer.isDestroyed()) {
    try {
      miniTimer.webContents.send('minitimer:update', next);
    } catch (_) {}
  }
  broadcastTimerSyncToRenderers();
  if (rem <= 0) {
    stopMainTimerDriver();
    timerDeadlineMs = null;
    if (wide && !wide.isDestroyed()) {
      try {
        wide.webContents.send('timer:expired');
      } catch (_) {}
    }
  }
}

function getPreferredDisplay() {
  const primary = screen.getPrimaryDisplay();
  const all = screen.getAllDisplays();
  if (!all.length || all.length === 1) return primary;
  const externals = all.filter((d) => d.id !== primary.id);
  if (!externals.length) return primary;
  externals.sort((a, b) => (b.workArea.width * b.workArea.height) - (a.workArea.width * a.workArea.height));
  return externals[0];
}

function centerWindowOnDisplay(win, display) {
  if (!win || win.isDestroyed() || !display) return;
  const wa = display.workArea;
  const bounds = win.getBounds();
  const x = Math.round(wa.x + (wa.width - bounds.width) / 2);
  const y = Math.round(wa.y + (wa.height - bounds.height) / 2);
  win.setPosition(x, y);
}

// ══════════════════════════════════════════════════
// IPC: Claude API
// ══════════════════════════════════════════════════

const TODAY_SYSTEM_PROMPT = `你是一位 ADHD 专注助手，擅长帮助有注意力障碍的用户安排今日任务。
请根据用户提供的任务、可用时间段和补充说明，生成一份符合 ADHD 大脑特点的今日排程。

这个 app 采用两阶段排程：
- 阶段一：先安排“占用时间/固定事项/外出/轻任务/休息”，并保留可以继续细化的空闲时间。不要把空闲时间直接变成专注任务。
- 阶段二：用户会额外提供学习任务，请只把这些学习任务安排进用户选中的空闲时间或所有空闲时间。

排程原则：
1. 固定事项和明确时间优先落位
2. 外出任务尽量合并，避免多次切换
3. 低认知任务安排在精力低谷或一天末尾
4. 学习任务拆成 25-50 分钟的专注块，块之间加 10 分钟休息
5. 保留 20% 空白，不要排满
6. 阶段一可使用 free 类型表示“可继续安排的空闲时间”
7. 任务类型分类：focus (深度学习)、errand (日常事务/外出)、light (轻松任务)、break (休息)、free (空闲可安排)

请以 **唯一一个** JSON 对象返回：不要 markdown、不要代码块、不要 JSON 以外的说明文字。
**关键**：字符串值内禁止使用未转义的 ASCII 双引号 "，如需强调请用中文直角引号「」或单字描述；否则会导致解析失败。

优先使用下列结构 (与客户端展示一致)：
{
  "summary": "可含多段文字，建议覆盖：现状分析、多巴胺破冰、硬核攻坚、琐碎清理、防崩溃提醒",
  "timeline": [
    { "type": "focus", "pct": 40 }
  ],
  "tasks": [
    {
      "name": "任务名称",
      "type": "focus|errand|light|break|free",
      "duration": 25,
      "startTime": "11:00",
      "endTime": "11:25",
      "energy": "peak|mid|low",
      "reason": "一句话理由",
      "index": 1
    }
  ]
}
- 每一项必须有 startTime 与 endTime，均为当日 24 小时制的 HH:MM (如 19:30)，时间段必须落在用户给出的「可用时间」内且不重叠错乱；endTime 与 startTime 的相隔分钟数须与 duration 一致 (±1 分钟取整误差可接受)。
- type：focus 深度专注、errand 外出事务、light 轻任务、break 或 rest 休息、free 空闲可再安排
- timeline 的 pct 为大致占比 (0-100)，若省略客户端会按各任务时长推算
- 兼容旧版：若无 tasks，也可仅返回 "schedule" 数组；若有 time/startTime/endTime，尽量填写以便展示钟点。
}`;

const WEEK_SYSTEM_PROMPT = `你是一位 ADHD 专注助手，擅长帮助有注意力障碍的用户制定本周学习计划。
请根据用户的目标、截止日期和精力状态，生成一份符合 ADHD 大脑特点的周计划。

计划原则：
1. 每天安排1-2个深度专注任务
2. 截止日期前留出缓冲时间
3. 周末保留弹性空间
4. 考虑认知负荷，避免某天任务过重

请以 JSON 格式返回 (不要包含 markdown 代码块)：
{
  "week": [
    {
      "day": "周一",
      "date": "MM/DD",
      "tasks": [
        { "name": "任务名", "duration": 90, "type": "focus|errand|light", "time": "09:00" }
      ]
    }
  ],
  "summary": "本周计划思路简述"
}`;

/** 从文本中截取平衡的第一层 { ... }，正确处理字符串内的引号与转义 */
function extractBalancedJsonObject(text) {
  const s = String(text || '');
  const start = s.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inString) {
      if (escape) {
        escape = false;
      } else if (c === '\\') {
        escape = true;
      } else if (c === '"') {
        inString = false;
      }
    } else if (c === '"') {
      inString = true;
    } else if (c === '{') {
      depth++;
    } else if (c === '}') {
      depth--;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return null;
}

function stripJsonTrailingCommas(jsonStr) {
  return String(jsonStr).replace(/,(\s*[}\]])/g, '$1');
}

function parseClaudeJson(text) {
  const cleaned = String(text || '')
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  const tryParse = (raw) => {
    try {
      return JSON.parse(raw);
    } catch {
      try {
        return JSON.parse(stripJsonTrailingCommas(raw));
      } catch {
        return null;
      }
    }
  };
  let out = tryParse(cleaned);
  if (out) return out;
  const balanced = extractBalancedJsonObject(cleaned);
  if (balanced) {
    out = tryParse(balanced);
    if (out) return out;
  }
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start >= 0 && end > start) {
    out = tryParse(cleaned.slice(start, end + 1));
    if (out) return out;
  }
  throw new Error('Claude No readable response from JSON');
}

function parseYouTubePlaylistId(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  if (/^[A-Za-z0-9_-]{10,}$/.test(raw) && !raw.startsWith('http')) return raw;
  const regexMatch = raw.match(/[?&]list=([A-Za-z0-9_-]{10,})/);
  if (regexMatch?.[1]) return regexMatch[1];
  try {
    const url = new URL(raw);
    const listId = url.searchParams.get('list');
    return listId ? String(listId).trim() : '';
  } catch {
    return '';
  }
}

function formatYouTubeDuration(isoDuration, liveBroadcastContent = '') {
  if (String(liveBroadcastContent).toLowerCase() === 'live') return 'LIVE';
  const value = String(isoDuration || '').trim();
  if (!value) return 'Unknown duration';
  const match = value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return 'Unknown duration';
  const hours = Number(match[1] || 0);
  const mins = Number(match[2] || 0);
  const secs = Number(match[3] || 0);
  if (!hours && !mins && !secs) return 'Unknown duration';
  const chunks = [];
  if (hours) chunks.push(`${hours} h`);
  if (mins) chunks.push(`${mins} min`);
  if (!hours && !mins && secs) chunks.push(`${secs} s`);
  return chunks.join(' ') || 'Unknown duration';
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      const chunks = [];
      res.on('data', (d) => chunks.push(d));
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        let parsed = null;
        try { parsed = JSON.parse(body); } catch {}
        if (res.statusCode < 200 || res.statusCode >= 300) {
          const reason = parsed?.error?.errors?.[0]?.reason;
          const detail = parsed?.error?.message || parsed?.detail || '';
          const reasonText = reason ? ` ${reason}` : '';
          const detailText = detail ? `：${detail}` : '';
          return reject(new Error(`YouTube API Request failed (${res.statusCode})${reasonText}${detailText}`));
        }
        if (!parsed) return reject(new Error('YouTube API Invalid response: JSON'));
        resolve(parsed);
      });
    }).on('error', reject);
  });
}

function runCommand(cmd, args = []) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, (error, stdout, stderr) => {
      if (error) return reject(new Error(stderr || error.message || 'Command failed'));
      resolve(String(stdout || '').trim());
    });
  });
}

/**
 * Toggle system Do Not Disturb / 勿扰 via Control Center accessibility tree (macOS 13+).
 * Requires: System Settings → Privacy & Security → Accessibility → enable Shermay (or Terminal when dev).
 */
function buildMacDndJxaScript(wantOn) {
  return `
'use strict';
ObjC.import('Cocoa');
ObjC.bindFunction('AXUIElementPerformAction', ['int', ['id', 'id']]);
ObjC.bindFunction('AXUIElementCreateApplication', ['id', ['unsigned int']]);
ObjC.bindFunction('AXUIElementCopyAttributeValue', ['int', ['id', 'id', 'id*']]);
ObjC.bindFunction('CGEventPost', ['void', ['unsigned int', 'id']]);
ObjC.bindFunction('CGEventCreateKeyboardEvent', ['id', ['id', 'unsigned short', 'bool']]);

const WANT_ON = ${JSON.stringify(Boolean(wantOn))};
const $attr = Ref();
const $children = Ref();
const $windows = Ref();

function sleep(s) {
  $.NSThread.sleepForTimeInterval(s);
}

function axText(el) {
  if (!el) return '';
  let out = '';
  ['AXTitle', 'AXDescription', 'AXHelp'].forEach((k) => {
    try {
      $.AXUIElementCopyAttributeValue(el, k, $attr);
      const v = $attr[0];
      if (v && v.string && v.string.js) out += ' ' + v.string.js;
    } catch (e) {}
  });
  try {
    $.AXUIElementCopyAttributeValue(el, 'AXAttributedDescription', $attr);
    const v = $attr[0];
    if (v && v.string && v.string.js) out += ' ' + v.string.js;
  } catch (e) {}
  return out.toLowerCase();
}

function isDndCheckbox(el) {
  const t = axText(el);
  if (!t) return false;
  return (
    t.includes('do not disturb') ||
    t.includes('勿扰') ||
    t.includes('勿擾') ||
    t.includes('not disturb') ||
    (t.includes('disturb') && t.includes('do'))
  );
}

function readCheckboxOn(el) {
  try {
    $.AXUIElementCopyAttributeValue(el, 'AXValue', $attr);
    const v = $attr[0];
    if (v && v.js !== undefined) return !!v.js;
  } catch (e) {}
  return false;
}

function dismissCC() {
  try {
    const tap = 0;
    $.CGEventPost(tap, $.CGEventCreateKeyboardEvent(null, 53, true));
    $.CGEventPost(tap, $.CGEventCreateKeyboardEvent(null, 53, false));
  } catch (e) {}
}

function nsArrayLength(arr) {
  if (!arr) return 0;
  try {
    if (typeof arr.length === 'number' && !Number.isNaN(arr.length)) return arr.length;
    const c = arr.count;
    if (typeof c === 'number') return c;
    if (typeof c === 'string') {
      const p = parseInt(c, 10);
      if (!Number.isNaN(p)) return p;
    }
  } catch (e) {}
  return 0;
}
function nsArrayObjectAt(arr, idx) {
  if (!arr || idx < 0) return null;
  try {
    if (Array.isArray(arr)) return arr[idx] || null;
    if (typeof arr.objectAtIndex === 'function') return arr.objectAtIndex(idx);
    const j = arr.js;
    if (j && Array.isArray(j)) return j[idx] || null;
    return arr[idx] || null;
  } catch (e) {
    return null;
  }
}
function findInTree(el, depth, pred) {
  if (!el || depth > 22) return null;
  try {
    if (pred(el)) return el;
    $.AXUIElementCopyAttributeValue(el, 'AXChildren', $children);
    const kids = $children[0].js;
    const kn = kids ? (Array.isArray(kids) ? kids.length : nsArrayLength(kids)) : 0;
    if (!kn) return null;
    for (let i = 0; i < kn; i += 1) {
      const ch = Array.isArray(kids) ? kids[i] : nsArrayObjectAt(kids, i);
      const hit = findInTree(ch, depth + 1, pred);
      if (hit) return hit;
    }
  } catch (e) {}
  return null;
}
/** 不用 runningApplicationsWithBundleIdentifier：部分系统上 NSArray 桥接异常 */
function pidForBundleIdentifier(targetBid) {
  const ws = $.NSWorkspace.sharedWorkspace;
  const apps = ws.runningApplications;
  const n = nsArrayLength(apps);
  for (let i = 0; i < n; i += 1) {
    const app = nsArrayObjectAt(apps, i);
    if (!app) continue;
    let bid = '';
    try {
      const rawBid = app.bundleIdentifier;
      bid = rawBid && rawBid.js !== undefined ? String(rawBid.js) : String(rawBid || '');
    } catch (e) {}
    if (bid === targetBid) {
      try {
        return Number(app.processIdentifier) || 0;
      } catch (e2) {}
    }
  }
  return 0;
}
/** 菜单栏上的控制中心图标：优先在 SystemUIServer 树里找，其次 ControlCenter 进程 */
function findControlCenterMenuExtraEl() {
  const bids = ['com.apple.systemuiserver', 'com.apple.controlcenter'];
  for (let b = 0; b < bids.length; b += 1) {
    const pid = pidForBundleIdentifier(bids[b]);
    if (!pid) continue;
    const appEl = $.AXUIElementCreateApplication(pid);
    const hit = findInTree(appEl, 0, (el) => {
      try {
        $.AXUIElementCopyAttributeValue(el, 'AXIdentifier', $attr);
        return String($attr[0].js) === 'com.apple.menuextra.controlcenter';
      } catch (e) { return false; }
    });
    if (hit) return hit;
  }
  return null;
}
function main() {
  const ccExtra = findControlCenterMenuExtraEl();
  if (!ccExtra) throw new Error('Control Center not found. Allow Accessibility access and show Control Center in the menu bar.');

  $.AXUIElementPerformAction(ccExtra, 'AXPress');

  const ccPid = pidForBundleIdentifier('com.apple.controlcenter');
  const suPid = pidForBundleIdentifier('com.apple.systemuiserver');
  const ccApp = ccPid ? $.AXUIElementCreateApplication(ccPid) : null;
  const suApp = suPid ? $.AXUIElementCreateApplication(suPid) : null;

  let rootWin = null;
  let opened = false;
  for (let i = 0; i < 45; i++) {
    sleep(0.06);
    const candidates = [ccApp, suApp].filter((x) => x);
    for (let c = 0; c < candidates.length; c++) {
      const appEl = candidates[c];
      if (!appEl) continue;
      $.AXUIElementCopyAttributeValue(appEl, 'AXWindows', $windows);
      const winJs = $windows[0] && $windows[0].js;
      const wn = winJs ? (Array.isArray(winJs) ? winJs.length : nsArrayLength(winJs)) : 0;
      if (wn > 0) {
        rootWin = Array.isArray(winJs) ? winJs[0] : nsArrayObjectAt(winJs, 0);
        opened = true;
        break;
      }
    }
    if (opened) break;
  }
  if (!opened || !rootWin) throw new Error('Control Center did not open. Allow Accessibility access and restart.');
  const focusModes = findInTree(rootWin, 0, (el) => {
    try {
      $.AXUIElementCopyAttributeValue(el, 'AXIdentifier', $attr);
      return String($attr[0].js) === 'controlcenter-focus-modes';
    } catch (e) { return false; }
  });

  if (focusModes) {
    try { $.AXUIElementPerformAction(focusModes, 'AXPress'); } catch (e1) {
      try {
        $.AXUIElementPerformAction(focusModes, 'Name:show details\\nTarget:0x0\\nSelector:(null)');
      } catch (e2) {}
    }
    sleep(0.35);
  }

  const toggle = findInTree(rootWin, 0, (el) => {
    try {
      $.AXUIElementCopyAttributeValue(el, 'AXRole', $attr);
      if ($attr[0].js !== 'AXCheckBox') return false;
      return isDndCheckbox(el);
    } catch (e) { return false; }
  });

  if (!toggle) {
    dismissCC();
    throw new Error('Could not find Do Not Disturb / Do Not Disturb」switch in Control Center.');
  }

  const cur = readCheckboxOn(toggle);
  if (cur !== WANT_ON) $.AXUIElementPerformAction(toggle, 'AXPress');

  sleep(0.12);
  dismissCC();
}

main();
`.trim();
}

async function setMacDndViaAccessibility(wantOn) {
  const jxaPath = path.join(os.tmpdir(), `sf-dnd-${process.pid}-${Date.now()}.jxa.js`);
  await fs.promises.writeFile(jxaPath, buildMacDndJxaScript(wantOn), 'utf8');
  try {
    await runCommand('/usr/bin/osascript', ['-l', 'JavaScript', jxaPath]);
  } finally {
    await fs.promises.unlink(jxaPath).catch(() => {});
  }
}

async function getMacOsMajor() {
  try {
    const v = await runCommand('sw_vers', ['-productVersion']);
    const major = Number(String(v).split('.')[0]);
    return Number.isFinite(major) ? major : 0;
  } catch {
    return 0;
  }
}

async function setMacDnd(wantOn) {
  const on = Boolean(wantOn);
  const errors = [];

  try {
    await setMacDndViaAccessibility(on);
    return { ok: true, method: 'accessibility' };
  } catch (e) {
    errors.push(String(e.message || e));
  }

  /** 菜单栏上的控制中心图标由 SystemUIServer 持有，不能对 Control Center 进程读 menu bar 1 (会 -2700)。 */
  const appleScriptSystemUiControlCenter = `
set shouldEnable to ${on ? 'true' : 'false'}
tell application "System Events"
  tell process "SystemUIServer"
    set mb to menu bar 1
    try
      click (first menu bar item of mb whose (description is "控制中心" or description is "Control Center"))
    on error
      try
        click (first menu bar item of mb whose description contains "控制")
      on error
        try
          click (first menu bar item of mb whose description contains "Control")
        on error
          error "Cannot open Control Center. Show it in the menu bar and temporarily quit Bartender / Ice / Hidden Bar or other menu bar utilities."
        end try
      end try
    end try
  end tell
  delay 0.65
  set targetProc to missing value
  try
    set targetProc to first process whose name is "ControlCenter"
  end try
  if targetProc is missing value then try
    set targetProc to first process whose name is "Control Center"
  end try
  if targetProc is missing value then try
    set targetProc to first process whose name is "控制中心"
  end try
  if targetProc is missing value then error "Control Center process not found"
  tell targetProc
    set dndBox to missing value
    try
      set dndBox to first checkbox of window 1 whose name contains "勿扰" or name contains "勿擾" or name contains "Do Not Disturb" or name contains "Not Disturb"
    on error
      try
        set dndBox to first checkbox of window 1 whose description contains "勿扰" or description contains "勿擾" or description contains "Do Not Disturb" or description contains "Not Disturb"
      on error
        key code 53
        error "Do Not Disturb switch not found"
      end try
    end try
    set currentState to (value of dndBox as boolean)
    if currentState is not shouldEnable then click dndBox
    delay 0.2
    key code 53
  end tell
end tell
`.trim();

  try {
    await runCommand('/usr/bin/osascript', ['-e', appleScriptSystemUiControlCenter]);
    return { ok: true, method: 'control-center-ui' };
  } catch (e) {
    errors.push(`applescript (SystemUIServer+ControlCenter): ${e.message}`);
  }

  const major = await getMacOsMajor();
  if (major > 0 && major <= 12) {
    try {
      await runCommand('defaults', [
        '-currentHost',
        'write',
        'com.apple.notificationcenterui',
        'doNotDisturb',
        '-boolean',
        on ? 'true' : 'false',
      ]);
      if (on) {
        await runCommand('defaults', [
          '-currentHost',
          'write',
          'com.apple.notificationcenterui',
          'doNotDisturbDate',
          '-date',
          new Date().toISOString(),
        ]);
      }
      await runCommand('killall', ['NotificationCenter']);
      return { ok: true, method: 'legacy-defaults' };
    } catch (e) {
      errors.push(`legacy: ${e.message}`);
    }
  } else if (major >= 13) {
    errors.push('Tip: macOS 13+ To use Do Not Disturb, allow Accessibility access in System Settings → Privacy & Security → Accessibility.');
  }

  const errBlob = errors.join(' ');
  if (errBlob.includes('-2700') || errBlob.includes('无法读取菜单栏') || errBlob.includes('菜单栏') || errBlob.includes('无法点击菜单栏')) {
    errors.push(
      'Show Control Center in the menu bar, quit menu bar utilities and check Accessibility permissions.',
    );
  }
  if (errBlob.includes('-25211') || errBlob.toLowerCase().includes('osascript')) {
    errors.push(
      'If the issue persists: -25211：Remove osascript from Accessibility, then add it again from /usr/bin and enable Electron；Quit the app completely and retry.',
    );
  }

  return { ok: false, error: errors.join(' | ') };
}

ipcMain.handle('api:schedule-today', async (_, { tasks, timeSlots, notes, apiKey }) => {
  try {
    const client = new Anthropic({ apiKey });
    const userMsg = `Tasks: \n${tasks}\n\nAvailable time: \n${timeSlots || 'Flexible'}\n\nNotes: \n${notes || 'None'}`;
    const msg = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 2048,
      system: TODAY_SYSTEM_PROMPT + "\nWrite all user-facing plan text in English. Keep the JSON schema unchanged.",
      messages: [{ role: 'user', content: userMsg }],
    });
    return parseClaudeJson(msg.content[0].text);
  } catch (e) {
    return { error: e.message };
  }
});

ipcMain.handle('api:schedule-week', async (_, { goals, deadlines, energy, apiKey }) => {
  try {
    const client = new Anthropic({ apiKey });
    const userMsg = `Weekly goals: \n${goals}\n\nDeadline: \n${deadlines || 'None'}\n\nEnergy: \n${energy || 'Medium'}`;
    const msg = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 2048,
      system: WEEK_SYSTEM_PROMPT + "\nWrite all user-facing plan text in English. Keep the JSON schema unchanged.",
      messages: [{ role: 'user', content: userMsg }],
    });
    return parseClaudeJson(msg.content[0].text);
  } catch (e) {
    return { error: e.message };
  }
});

ipcMain.handle('api:swm-videos', async (_, payload = {}) => {
  try {
    const apiKey = String(payload.apiKey || '').trim();
    const playlistUrl = String(payload.playlistUrl || '').trim();
    const playlistId = parseYouTubePlaylistId(playlistUrl);
    /** 最多拉取的条数 (会分页请求 playlistItems，单次最多 50) */
    const maxTotal = Math.min(500, Math.max(1, Number(payload.maxResults) || 200));
    if (!apiKey || !playlistId) {
      return { videos: [], error: 'Missing YouTube API key or playlist link' };
    }

    const allItems = [];
    let pageToken = '';
    while (allItems.length < maxTotal) {
      const listUrl = new URL('https://www.googleapis.com/youtube/v3/playlistItems');
      listUrl.searchParams.set('part', 'snippet,contentDetails');
      listUrl.searchParams.set('playlistId', playlistId);
      listUrl.searchParams.set('maxResults', String(Math.min(50, maxTotal - allItems.length)));
      listUrl.searchParams.set('key', apiKey);
      if (pageToken) listUrl.searchParams.set('pageToken', pageToken);
      const listJson = await getJson(listUrl.toString());
      if (listJson?.error?.message) throw new Error(listJson.error.message);
      const batch = Array.isArray(listJson?.items) ? listJson.items : [];
      allItems.push(...batch);
      pageToken = listJson?.nextPageToken || '';
      if (!pageToken || batch.length === 0) break;
    }

    const baseVideos = allItems.map((item) => {
      const id = item?.contentDetails?.videoId || '';
      const title = item?.snippet?.title || 'Untitled video';
      const channelTitle = item?.snippet?.videoOwnerChannelTitle || item?.snippet?.channelTitle || '';
      const thumbnails = item?.snippet?.thumbnails || {};
      const thumbnail = thumbnails?.maxres?.url || thumbnails?.high?.url || thumbnails?.medium?.url || thumbnails?.default?.url || '';
      return { id, title, channelTitle, thumbnail };
    }).filter((v) => v.id);

    if (!baseVideos.length) return { videos: [] };

    const detailMap = new Map();
    for (let i = 0; i < baseVideos.length; i += 50) {
      const chunk = baseVideos.slice(i, i + 50);
      const videoIds = chunk.map((v) => v.id).join(',');
      const detailsUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
      detailsUrl.searchParams.set('part', 'contentDetails,snippet');
      detailsUrl.searchParams.set('id', videoIds);
      detailsUrl.searchParams.set('key', apiKey);
      const detailsJson = await getJson(detailsUrl.toString());
      if (detailsJson?.error?.message) throw new Error(detailsJson.error.message);
      const details = Array.isArray(detailsJson?.items) ? detailsJson.items : [];
      details.forEach((d) => detailMap.set(String(d?.id || ''), d));
    }

    const videos = baseVideos.map((v) => {
      const d = detailMap.get(v.id) || {};
      const liveState = d?.snippet?.liveBroadcastContent || '';
      const duration = formatYouTubeDuration(d?.contentDetails?.duration, liveState);
      return {
        id: v.id,
        title: v.title,
        channelTitle: v.channelTitle,
        thumbnail: v.thumbnail,
        duration,
        url: `https://www.youtube.com/watch?v=${v.id}`,
      };
    });
    return { videos };
  } catch (error) {
    return { videos: [], error: error.message };
  }
});

ipcMain.handle('api:freesound-search', async (_, payload = {}) => {
  try {
    const apiKey = String(payload.apiKey || '').trim();
    const query = String(payload.query || '').trim();
    const pageSize = Math.min(50, Math.max(1, Number(payload.pageSize) || 20));
    const page = Math.max(1, Number(payload.page) || 1);
    const minDurationSec = Math.max(0, Number(payload.minDurationSec) || 0);
    if (!apiKey || !query) {
      return { sounds: [], error: 'Missing Freesound API key or search terms' };
    }
    const searchUrl = new URL('https://freesound.org/apiv2/search/text/');
    searchUrl.searchParams.set('query', query);
    searchUrl.searchParams.set('fields', 'id,name,tags,previews,duration,license');
    searchUrl.searchParams.set('page_size', String(pageSize));
    searchUrl.searchParams.set('page', String(page));
    searchUrl.searchParams.set('sort', 'duration_desc');
    if (minDurationSec > 0) {
      searchUrl.searchParams.set('filter', `duration:[${Math.floor(minDurationSec)} TO *]`);
    }
    searchUrl.searchParams.set('token', apiKey);
    const json = await getJson(searchUrl.toString());
    if (json?.detail) throw new Error(String(json.detail));
    if (json?.error?.detail) throw new Error(String(json.error.detail));
    const results = Array.isArray(json?.results) ? json.results : [];
    const sounds = results.map((item) => ({
      id: `freesound-${item.id}`,
      sourceId: String(item.id || ''),
      name: String(item.name || 'Untitled audio'),
      tags: Array.isArray(item.tags) ? item.tags.map((t) => String(t || '')).filter(Boolean) : [],
      preview: String(item?.previews?.['preview-hq-mp3'] || item?.previews?.['preview-lq-mp3'] || ''),
      duration: Number(item.duration || 0),
      license: String(item.license || ''),
      source: 'freesound',
    })).filter((s) => s.preview && (minDurationSec <= 0 || s.duration >= minDurationSec));
    return {
      sounds,
      page,
      hasMore: Boolean(json?.next),
      total: Number(json?.count) || sounds.length,
    };
  } catch (error) {
    return { sounds: [], error: error.message };
  }
});

ipcMain.handle('api:pixabay-search', async (_, payload = {}) => {
  try {
    const apiKey = String(payload.apiKey || '').trim();
    const query = String(payload.query || '').trim();
    const pageSize = Math.min(50, Math.max(1, Number(payload.pageSize) || 20));
    const page = Math.max(1, Number(payload.page) || 1);
    const minDurationSec = Math.max(0, Number(payload.minDurationSec) || 0);
    if (!apiKey || !query) {
      return { sounds: [], error: 'Missing Pixabay API key or search terms' };
    }

    const candidates = [
      'https://pixabay.com/api/audio/',
      'https://pixabay.com/api/sounds/',
    ];

    const mapHit = (hit) => {
      const idRaw = hit?.id ?? hit?.audio_id ?? hit?.uuid ?? '';
      const id = String(idRaw || '').trim();
      const title = String(hit?.name || hit?.title || hit?.tags || 'Untitled audio').trim();
      const duration = Number(hit?.duration || hit?.audio_duration || 0);
      const tagsRaw = String(hit?.tags || '');
      const tags = tagsRaw ? tagsRaw.split(',').map((t) => t.trim()).filter(Boolean) : [];
      const preview = String(
        hit?.previewURL
        || hit?.audio
        || hit?.audio_url
        || hit?.assets?.preview
        || hit?.src
        || ''
      ).trim();
      if (!id || !preview) return null;
      return {
        id: `pixabay-${id}`,
        sourceId: id,
        name: title,
        tags,
        preview,
        duration,
        license: 'pixabay',
        source: 'pixabay',
      };
    };

    let lastError = '';
    for (const endpoint of candidates) {
      try {
        const searchUrl = new URL(endpoint);
        searchUrl.searchParams.set('key', apiKey);
        searchUrl.searchParams.set('q', query);
        searchUrl.searchParams.set('per_page', String(pageSize));
        searchUrl.searchParams.set('page', String(page));
        searchUrl.searchParams.set('safesearch', 'true');
        const json = await getJson(searchUrl.toString());
        if (json?.error || json?.message) {
          throw new Error(String(json?.error || json?.message));
        }
        const hits = Array.isArray(json?.hits) ? json.hits : (Array.isArray(json?.results) ? json.results : []);
        const sounds = hits.map(mapHit).filter(Boolean).filter((s) => minDurationSec <= 0 || s.duration >= minDurationSec);
        return {
          sounds,
          page,
          hasMore: sounds.length >= pageSize,
          total: Number(json?.totalHits || json?.total || sounds.length) || sounds.length,
        };
      } catch (e) {
        lastError = e.message || String(e);
      }
    }
    return { sounds: [], error: lastError || 'Pixabay Search failed' };
  } catch (error) {
    return { sounds: [], error: error.message };
  }
});

// ── Notifications ───────────────────────────────────
ipcMain.handle('notify:show', (_, { title, body }) => {
  if (Notification.isSupported()) {
    new Notification({ title, body, silent: false }).show();
  }
});

// ── Mini-timer IPC ──────────────────────────────────
ipcMain.handle('minitimer:show', (_, data) => {
  if (!miniTimer || miniTimer.isDestroyed()) createMiniTimer();
  rememberMiniTimerPayload(data);
  const payload = lastMiniTimerPayload || data;
  applyMiniTimerWindowHeight(payload);
  miniTimer.webContents.send('minitimer:update', payload);
  broadcastTimerSyncToRenderers();
  if (!miniTimer.isVisible()) miniTimer.show();
});

ipcMain.handle('minitimer:hide', () => {
  isTimerRunning = false;
  timerDeadlineMs = null;
  stopMainTimerDriver();
  lastMiniTimerPayload = null;
  if (miniTimer && !miniTimer.isDestroyed()) miniTimer.hide();
});

/** 仅隐藏悬浮窗，保留 lastMiniTimerPayload (用于「准备专注」时宽屏与菜单栏对齐) */
ipcMain.handle('minitimer:hide-window', () => {
  isTimerRunning = false;
  if (miniTimer && !miniTimer.isDestroyed()) miniTimer.hide();
  return { ok: true };
});

ipcMain.handle('minitimer:update', (_, data) => {
  rememberMiniTimerPayload(data);
  const payload = lastMiniTimerPayload || data;
  if (miniTimer && !miniTimer.isDestroyed()) {
    applyMiniTimerWindowHeight(payload);
    miniTimer.webContents.send('minitimer:update', payload);
  }
  broadcastTimerSyncToRenderers();
});

ipcMain.handle('timer:get-snapshot', () => lastMiniTimerPayload);

ipcMain.handle('minitimer:action', (_, payload) => {
  const normalized = typeof payload === 'string' ? { action: payload } : (payload && typeof payload === 'object' ? payload : {});
  if (panel && !panel.isDestroyed()) panel.webContents.send('minitimer:action', normalized);
  if (wide && !wide.isDestroyed()) wide.webContents.send('minitimer:action', normalized);
  return { ok: true };
});

// ── Window mode switching ──────────────────────────
ipcMain.handle('window:open-wide', () => {
  if (!wide || wide.isDestroyed()) createWide();
  wide.show();
  wide.focus();
  if (panel && !panel.isDestroyed()) panel.hide();
});

ipcMain.handle('window:open-panel-timer', (_, payload = {}) => {
  if (!panel || panel.isDestroyed()) createPanel();
  if (wide && !wide.isDestroyed() && wide.isVisible()) wide.hide();
  if (tray && !tray.isDestroyed()) {
    positionPanel();
  } else {
    const display = screen.getPrimaryDisplay();
    const wa = display.workArea;
    const x = Math.max(wa.x + 6, wa.x + wa.width - PANEL_W - 16);
    const y = wa.y + 40;
    panel.setPosition(x, y);
  }
  panel.show();
  panel.focus();
  panel.webContents.send('panel:open-timer', payload);
  return { ok: true };
});

ipcMain.handle('window:close-wide', () => {
  if (wide && !wide.isDestroyed()) wide.hide();
});
ipcMain.handle('window:hide-panel', () => {
  if (panel && !panel.isDestroyed()) panel.hide();
});

ipcMain.handle('window:minimize-wide', () => {
  if (wide && !wide.isDestroyed()) wide.minimize();
});

ipcMain.handle('window:maximize-wide', () => {
  if (!wide || wide.isDestroyed()) return;
  wide.isMaximized() ? wide.unmaximize() : wide.maximize();
});

// ── Auto-start ──────────────────────────────────────
ipcMain.handle('settings:getAutoStart', () => {
  return app.getLoginItemSettings().openAtLogin;
});
ipcMain.handle('settings:setAutoStart', (_, enabled) => {
  app.setLoginItemSettings({ openAtLogin: enabled });
});

ipcMain.handle('shell:openExternal', async (_, url) => {
  try {
    if (!url || typeof url !== 'string') throw new Error('Invalid link');
    await shell.openExternal(url);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('system:set-dnd', async (_, enabled) => {
  if (process.platform !== 'darwin') return { ok: false, error: 'Supported links: macOS' };
  return setMacDnd(Boolean(enabled));
});

// ══════════════════════════════════════════════════
// Mini-timer window
// ══════════════════════════════════════════════════

function miniTimerWantsExpandedHeight(data) {
  if (!data || typeof data !== 'object') return false;
  return Boolean(data.musicAvailable || data.musicPlaying);
}

function applyMiniTimerWindowHeight(data) {
  if (!miniTimer || miniTimer.isDestroyed()) return;
  const nextH = miniTimerWantsExpandedHeight(data) ? MINI_H_EXPANDED : MINI_H_COMPACT;
  const [, curH] = miniTimer.getSize();
  if (curH === nextH) return;
  const bounds = miniTimer.getBounds();
  const bottom = bounds.y + bounds.height;
  miniTimer.setSize(MINI_W, nextH, false);
  miniTimer.setPosition(bounds.x, bottom - nextH);
}

function createMiniTimer() {
  miniTimer = new BrowserWindow({
    width:          MINI_W,
    height:         MINI_H_COMPACT,
    show:           false,
    frame:          false,
    transparent:    true,
    resizable:      false,
    movable:        true,
    alwaysOnTop:    true,
    skipTaskbar:    true,
    visibleOnAllWorkspaces: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration:  false,
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  const display = getPreferredDisplay();
  const wa = display.workArea;
  const x = wa.x + wa.width - MINI_W - 20;
  const y = wa.y + 20;
  miniTimer.setPosition(x, y);
  miniTimer.loadFile(path.join(__dirname, 'renderer', 'float.html'));
  miniTimer.webContents.on('did-finish-load', () => {
    try {
      miniTimer.webContents.setBackgroundThrottling(false);
    } catch (_) {}
    if (lastMiniTimerPayload?.running) {
      miniTimer.webContents.send('minitimer:update', lastMiniTimerPayload);
      syncMainTimerDriver();
    }
  });
}

// ══════════════════════════════════════════════════
// Panel window
// ══════════════════════════════════════════════════

function createPanel() {
  panel = new BrowserWindow({
    width:           PANEL_W,
    height:          PANEL_H,
    show:            false,
    frame:           false,
    transparent:     true,
    resizable:       false,
    movable:         false,
    minimizable:     false,
    maximizable:     false,
    fullscreenable:  false,
    alwaysOnTop:     true,
    skipTaskbar:     true,
    hasShadow:       true,
    visibleOnAllWorkspaces: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration:  false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  panel.loadFile(path.join(__dirname, 'renderer', 'panel.html'));

  panel.on('blur', () => {
    if (!panel.isDestroyed()) panel.hide();
  });
}

// ══════════════════════════════════════════════════
// Wide window
// ══════════════════════════════════════════════════

function createWide() {
  wide = new BrowserWindow({
    width:          WIDE_W,
    height:         WIDE_H,
    show:           false,
    frame:          true,
    titleBarStyle:  'hiddenInset',
    transparent:    false,
    resizable:      true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration:  false,
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });
  centerWindowOnDisplay(wide, getPreferredDisplay());

  wide.loadFile(path.join(__dirname, 'renderer', 'wide.html'));

  wide.on('show', () => {
    // Wide 模式下隐藏菜单栏图标
    setTrayVisible(false);
    if (panel && !panel.isDestroyed()) panel.hide();
  });

  wide.on('hide', () => {
    // 退出 Wide 可视态后恢复菜单栏图标
    if (!isQuitting) setTrayVisible(true);
  });

  wide.on('close', (event) => {
    if (isQuitting) return;
    event.preventDefault();
    wide.hide();
    if (isTimerRunning) {
      if (!miniTimer || miniTimer.isDestroyed()) createMiniTimer();
      miniTimer.show();
    }
  });

  wide.on('closed', () => { wide = null; });
}

// ══════════════════════════════════════════════════
// Tray
// ══════════════════════════════════════════════════

function positionPanel() {
  const bounds  = tray.getBounds();
  const display = screen.getDisplayNearestPoint({ x: bounds.x, y: bounds.y });
  const wa      = display.workArea;

  let x = Math.round(bounds.x + bounds.width / 2 - PANEL_W / 2);
  const y = Math.round(bounds.y + bounds.height + 2);

  x = Math.max(wa.x + 4, Math.min(x, wa.x + wa.width - PANEL_W - 4));
  panel.setPosition(x, y);
}

function togglePanel() {
  if (wide && !wide.isDestroyed() && wide.isVisible()) {
    wide.hide();
  }
  if (panel.isVisible()) {
    panel.hide();
  } else {
    positionPanel();
    panel.show();
    panel.focus();
  }
}

function createTray() {
  if (tray) return;
  const iconPath = path.join(__dirname, 'assets', 'icon.png');
  let icon;
  icon = nativeImage.createFromPath(iconPath);
  if (icon.isEmpty()) {
    const fallback = path.join(__dirname, 'assets', 'tray.png');
    icon = nativeImage.createFromPath(fallback);
  }
  if (!icon.isEmpty()) icon.setTemplateImage(true);

  tray = new Tray(icon);
  tray.setToolTip('Shermay Focus');

  tray.on('click', togglePanel);

  tray.on('right-click', () => {
    tray.popUpContextMenu(Menu.buildFromTemplate([
      { label: 'Shermay Focus', enabled: false },
      { type: 'separator' },
      { label: 'Open main window', click() {
          if (!wide || wide.isDestroyed()) createWide();
          wide.show(); wide.focus();
        }
      },
      { type: 'separator' },
      { label: 'Quit', accelerator: 'CmdOrCtrl+Q',
        click() { isQuitting = true; app.quit(); }
      },
    ]));
  });
}

function setTrayVisible(visible) {
  if (visible) {
    if (!tray) createTray();
    return;
  }
  if (tray) {
    tray.destroy();
    tray = null;
  }
}

// ══════════════════════════════════════════════════
// App lifecycle
// ══════════════════════════════════════════════════

app.whenReady().then(() => {
  createPanel();
  createWide();
  wide.show();
  wide.focus();
});

// Clicking the Dock icon re-opens the wide window
app.on('activate', () => {
  if (!wide || wide.isDestroyed()) createWide();
  wide.show();
  wide.focus();
});

app.on('window-all-closed', e => e.preventDefault());

app.on('before-quit', () => { isQuitting = true; });
