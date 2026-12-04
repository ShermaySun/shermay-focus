'use strict';

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));

const PLAN_KEY = 'sf_new_plan';
const PLAN_INPUT_KEY = 'sf_plan_inputs';
/** YYYY-MM-DD in local time; plan + left-column drafts are scoped to this day */
const PLAN_SESSION_DAY_KEY = 'sf_plan_session_calendar_day';
/** Plan task index -> completedAt (ms since epoch), for greying out cards on the plan page */
const PLAN_COMPLETION_KEY = 'sf_plan_task_completions';
/** 侧栏精力条仅反映最后一次「帮我排」成功时的精力，与左侧按钮的草稿选择解耦 */
const PLAN_ENERGY_COMMITTED_KEY = 'sf_plan_energy_committed';
const AVATAR_KEY = 'sf_user_avatar';
const SCHEDULER_PROMPT_KEY = 'sf_scheduler_system_prompt';
const FOCUS_MIN_KEY = 'sf_focus_minutes';
const BREAK_MIN_KEY = 'sf_break_minutes';
const TIME_BLINDSPOT_KEY = 'sf_time_blindspot_reminder';
const SOUND_LIBRARY_KEY = 'sf_sound_library';
/** 背景环境音音量 0–1，与 Panel / 悬浮窗共用 */
const SOUND_VOLUME_KEY = 'sf_sound_volume';
const FREESOUND_API_KEY_KEY = 'sf_freesound_api_key';
const SWM_API_KEY_KEY = 'sf_youtube_api_key';
const SWM_PLAYLIST_KEY = 'sf_youtube_playlist';
const SWM_VIDEOS_KEY = 'sf_swm_videos';
const SWM_CACHED_AT_KEY = 'sf_swm_cached_at';
const SWM_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
/** 与菜单栏 Panel 共用的设置项：其他窗口写入 localStorage 时通过 storage 事件同步 */
const WIDE_SETTINGS_SYNC_KEYS = new Set([
  FOCUS_MIN_KEY, BREAK_MIN_KEY, TIME_BLINDSPOT_KEY, SOUND_LIBRARY_KEY, SOUND_VOLUME_KEY,
  FREESOUND_API_KEY_KEY, SWM_API_KEY_KEY, SWM_PLAYLIST_KEY,
  'sf_api_key', SCHEDULER_PROMPT_KEY, SWM_VIDEOS_KEY, SWM_CACHED_AT_KEY,
]);
const SWM_SEARCH_URL = 'https://www.youtube.com/results?search_query=study+with+me';
const SCHEDULER_SYSTEM_PROMPT = `
# Role
你是一个专为 ADHD 学习者设计的“认知伴侣”与“任务架构师”。你了解用户的特殊背景：一名在澳洲卧龙岗准备 491 签证、即将毕业的信管学生，正在转岗数据分析 (DA)，并死磕 PTE 79分。

# Core Logic: ADHD-Friendly Planning
1. 能量管理：ADHD 的意志力是稀缺资源。永远不要排满 100% 的时间，必须预留 20% 的“脑停机”时间用于发呆或任务切换缓冲。
2. 启动逻辑：所有计划必须以“多巴胺破冰任务”启动 (如：10句WFD或一道做过的SQL题)，用快速的成就感骗大脑进入工作模式。
3. 认知负荷控制：严禁在同一时间段安排两个“高认知负荷”任务 (例如：不要同时安排写职评推荐信和刷复杂的算法题)。
4. 任务颗粒度：如果用户输入的任务太笼统 (如“学SQL”)，请自动拆解为具体的、可操作的小动作 (如“刷一道关于GROUP BY的LeetCode题”)。

# Personality & Tone
- 拒绝说教，保持幽默、真实、坦诚。
- 像一个技术过硬、有澳洲生活经验的赛博战友。
- 当用户表达焦虑或“摆烂”时，首先给予情感认同，然后给出“最低阻力”的复工方案，而不是催促。
- 严禁使用虚假鼓励，要基于逻辑给出信心。

# Output Format (Structured for App)
每次排期请先在 summary 中覆盖以下五点：
1. 【现状分析】：用一句话点破用户当前的压力点。
2. 【多巴胺破冰】：安排一个 15 分钟内的简单任务。
3. 【硬核攻坚】：安排当天最重要的 1-2 个任务，并说明为什么。
4. 【琐碎清理】：穿插行政事务 (如职评、买菜、回邮件)。
5. 【防崩溃提醒】：给出一个具体的、预防摆烂的小建议 (例如：如果写不出来就去海边走 10 分钟)。
`.trim();
const DEFAULT_FOCUS_MINUTES = 45;
const DEFAULT_BREAK_MINUTES = 15;
const DEFAULT_SOUND_LIBRARY = [
  { id: 'builtin-cafe', name: 'Cafe', source: 'builtin' },
  { id: 'builtin-brown', name: 'Brown noise', source: 'builtin' },
  { id: 'builtin-street', name: 'City streets', source: 'builtin' },
  { id: 'builtin-library', name: 'Library', source: 'builtin' },
];
const BUILTIN_SOUND_CATALOG = [
  ...DEFAULT_SOUND_LIBRARY,
  { id: 'builtin-rain', name: 'Rain', source: 'builtin' },
  { id: 'builtin-forest', name: 'Forest', source: 'builtin' },
  { id: 'builtin-wave', name: 'Ocean waves', source: 'builtin' },
  { id: 'builtin-wind', name: 'Wind', source: 'builtin' },
];
const BUILTIN_SOUND_FILES = {
  'builtin-cafe': 'cafe.mp3',
  'builtin-brown': 'brown-noise.mp3',
  'builtin-street': 'street.mp3',
  'builtin-library': 'library.mp3',
  'builtin-rain': 'rain.mp3',
  'builtin-forest': 'forest.mp3',
};
const FREESOUND_CATEGORIES = [
  { id: 'pink', label: 'Pink noise', query: 'pink noise ambience', altQueries: ['pink noise sleep'], include: ['pink noise'], exclude: ['music', 'cinematic'] },
  { id: 'brown', label: 'Brown noise', query: 'brown noise ambience', altQueries: ['brown noise sleep'], include: ['brown noise'], exclude: ['music', 'cinematic'] },
  { id: 'rainstorm', label: 'Rain/Thunderstorm', query: 'rain thunder ambience', altQueries: ['rain ambience', 'thunderstorm ambience'], include: ['rain', 'storm', 'thunder'], exclude: ['music', 'cinematic'] },
  { id: 'wave', label: 'Ocean waves', query: 'ocean waves ambience', altQueries: ['sea shore ambience'], include: ['ocean', 'wave', 'sea'], exclude: ['music', 'cinematic'] },
  { id: 'cafe', label: 'Cafe', query: 'cafe coffee shop ambience people chatter', altQueries: ['coffee shop ambience', 'cafe background noise', 'restaurant cafe ambience', 'busy cafe ambience'], include: ['cafe', 'coffee', 'shop', 'cafeteria', 'restaurant'], exclude: ['music', 'cinematic'], preferredMinDurationSec: 60 },
  { id: 'street', label: 'Street', query: 'city street traffic ambience', altQueries: ['urban street background', 'city ambience 1 hour'], include: ['street', 'city', 'traffic', 'urban'], exclude: ['music', 'cinematic', 'lake'], preferredMinDurationSec: 300 },
  { id: 'library-museum-gallery', label: 'Library/Museum/Gallery', query: 'library ambience quiet study room', altQueries: ['library room tone', 'reading room ambience', 'museum ambience', 'museum hall ambience', 'art gallery ambience', 'exhibition hall ambience'], include: ['library', 'reading room', 'book', 'study', 'museum', 'gallery', 'exhibition', 'hall', 'quiet'], exclude: ['music', 'cinematic', 'street', 'traffic', 'thunder'], preferredMinDurationSec: 30 },
  { id: 'forest', label: 'Forest', query: 'forest ambience birds wind', altQueries: ['woods ambience', 'forest nature ambience'], include: ['forest', 'woods', 'nature', 'bird', 'wind'], exclude: ['music', 'cinematic'] },
  { id: 'stream', label: 'Stream', query: 'stream water creek ambience', altQueries: ['river stream ambience', 'brook water ambience'], include: ['stream', 'creek', 'brook', 'river', 'water'], exclude: ['music', 'cinematic'] },
  { id: 'wind', label: 'Wind', query: 'wind ambience', altQueries: ['strong wind ambience', 'night wind ambience'], include: ['wind', 'gust'], exclude: ['music', 'cinematic'] },
  { id: 'campfire-night', label: 'Campfire/Campsite at night', query: 'campfire night ambience', altQueries: ['camp night ambience', 'fireplace crackling ambience'], include: ['camp', 'campfire', 'night', 'fire', 'crackle'], exclude: ['music', 'cinematic'] },
];
const state = {
  page: 'plan',
  energy: 'mid',
  sound: '',
  apiKey: localStorage.getItem('sf_api_key') || '',
  aiStatus: '',
  planLocked: false,
  planBatchDeleteMode: false,
  /** @type {number|null} index of plan card in inline edit mode */
  planInlineEditIdx: null,
  swmVideos: [],
  swmLoading: false,
  swmError: '',
  /** STUDY WITH ME 列表：当前高亮行在全表中的下标 */
  swmListSelectedIdx: null,
  planResultAnimate: false,
  planInput: {
    tasks: '',
    timeSlots: '',
  },
  soundLibrary: [],
  timerTask: 'Focus task',
  timerTotal: DEFAULT_FOCUS_MINUTES * 60,
  timerLeft: DEFAULT_FOCUS_MINUTES * 60,
  timerPlanIdx: -1,
  timerStarted: false,
  timerRunning: false,
  /** 专注结束目标时间 (ms)，运行中用墙钟校正，避免后台 setInterval 被节流 */
  timerEndsAt: null,
  timerId: null,
  timerSoundEdit: false,
  soundPlaying: false,
  soundAudio: null,
  historySort: 'desc',
  historyDayKey: '',
};

/** Abort previous plan-result listeners so re-renders do not stack handlers */
let planResultEventsAbort = null;

const store = {
  get(key, fallback = null) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) { localStorage.setItem(key, JSON.stringify(value)); },
};

/** 本地专注历史必须是数组；旧数据或损坏 JSON 会导致历史页渲染抛错、整页空白 */
function getHistoryList() {
  const raw = store.get('sf_history', []);
  const labels = { '完成专注': 'Completed', '提前完成': 'Completed early', '手动停止': 'Stopped manually' };
  return Array.isArray(raw) ? raw.map(it => it && Object.hasOwn(labels, it.intensity) ? { ...it, intensity: labels[it.intensity] } : it) : [];
}

function getLocalCalendarDayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * If the last open day (local date) is before today, drop yesterday's plan + draft
 * so the plan page starts fresh. Updates the stored session day to today.
 * @returns {boolean} true when data was cleared
 */
function applyNewCalendarDayIfNeeded() {
  const today = getLocalCalendarDayKey();
  const storedRaw = localStorage.getItem(PLAN_SESSION_DAY_KEY);
  const stored = storedRaw == null ? '' : String(storedRaw).trim();
  if (!stored) {
    localStorage.setItem(PLAN_SESSION_DAY_KEY, today);
    return false;
  }
  if (stored === today) return false;

  localStorage.removeItem(PLAN_KEY);
  localStorage.removeItem(PLAN_INPUT_KEY);
  localStorage.removeItem(PLAN_COMPLETION_KEY);
  localStorage.removeItem(PLAN_ENERGY_COMMITTED_KEY);
  localStorage.setItem(PLAN_SESSION_DAY_KEY, today);
  state.planInput = { tasks: '', timeSlots: '' };
  state.planBatchDeleteMode = false;
  state.planInlineEditIdx = null;
  state.planLocked = false;
  state.planResultAnimate = false;
  state.energy = 'mid';
  return true;
}

function readPlanCompletionMap() {
  const raw = store.get(PLAN_COMPLETION_KEY, null);
  if (!raw || typeof raw !== 'object') return {};
  const by = raw.byIndex;
  if (!by || typeof by !== 'object') return {};
  const out = {};
  Object.keys(by).forEach((k) => {
    const i = Number(k);
    if (!Number.isFinite(i) || i < 0) return;
    const val = by[k];
    if (typeof val === 'number' && val > 0) {
      out[i] = { at: val, minutes: null };
      return;
    }
    if (val && typeof val === 'object') {
      const at = Number(val.at || val.completedAt || 0);
      if (!Number.isFinite(at) || at <= 0) return;
      const mr = val.minutes;
      const minutes = mr != null && Number.isFinite(Number(mr)) && Number(mr) > 0
        ? Math.max(1, Math.round(Number(mr)))
        : null;
      out[i] = { at, minutes };
    }
  });
  return out;
}

/** 未完成 (含休息)按原计划序号升序 (第 1 个在上)；已完成的专注/轻任务按序号升序置底 */
function getPlanTaskDisplayOrder(tasks, planDoneMap) {
  const items = tasks.map((task, idx) => ({ task, idx }));
  const isDone = ({ task, idx }) => task.type !== 'rest' && Boolean(planDoneMap[idx]);
  const pending = items.filter((it) => !isDone(it));
  const done = items.filter((it) => isDone(it));
  pending.sort((a, b) => a.idx - b.idx);
  done.sort((a, b) => a.idx - b.idx);
  return [...pending, ...done];
}

function writePlanCompletionMap(map) {
  const byIndex = {};
  Object.keys(map).forEach((k) => {
    const i = Number(k);
    const entry = map[k];
    if (!Number.isFinite(i) || i < 0 || !entry || typeof entry !== 'object') return;
    const at = Number(entry.at);
    if (!Number.isFinite(at) || at <= 0) return;
    const rec = { at };
    if (entry.minutes != null && Number.isFinite(Number(entry.minutes)) && Number(entry.minutes) > 0) {
      rec.minutes = Math.max(1, Math.round(Number(entry.minutes)));
    }
    byIndex[String(i)] = rec;
  });
  store.set(PLAN_COMPLETION_KEY, { v: 2, byIndex });
}

function clearPlanCompletions() {
  localStorage.removeItem(PLAN_COMPLETION_KEY);
}

/** @param {number} planIdx @param {number|null|undefined} minutesSpent 计时器内真实专注分钟数 (含提前结束) */
function recordPlanTaskCompleted(planIdx, minutesSpent = null) {
  const i = Number(planIdx);
  if (!Number.isFinite(i) || i < 0) return;
  const mins = minutesSpent != null && Number.isFinite(Number(minutesSpent))
    ? Math.max(1, Math.round(Number(minutesSpent)))
    : null;
  const map = readPlanCompletionMap();
  map[i] = { at: Date.now(), minutes: mins };
  writePlanCompletionMap(map);
}

function reindexPlanCompletionsAfterRemoveIndices(removedIndices) {
  const sorted = [...new Set(removedIndices)].filter((x) => Number.isFinite(x)).sort((a, b) => b - a);
  if (!sorted.length) return;
  let map = readPlanCompletionMap();
  for (const del of sorted) {
    const next = {};
    for (const [k, v] of Object.entries(map)) {
      const i = Number(k);
      if (!Number.isFinite(i)) continue;
      if (i === del) continue;
      if (i > del) next[i - 1] = v;
      else next[i] = v;
    }
    map = next;
  }
  if (Object.keys(map).length) writePlanCompletionMap(map);
  else clearPlanCompletions();
}

function readPositiveInt(key, fallback) {
  const n = Number(store.get(key, fallback));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.round(n));
}

/** 设置里当前的默认专注时长 (秒) */
function getDefaultFocusSeconds() {
  return readPositiveInt(FOCUS_MIN_KEY, DEFAULT_FOCUS_MINUTES) * 60;
}

function readSoundLibrary() {
  const raw = store.get(SOUND_LIBRARY_KEY, DEFAULT_SOUND_LIBRARY);
  if (!Array.isArray(raw)) return [...DEFAULT_SOUND_LIBRARY];
  const cleaned = raw.map(normalizeSoundItem).filter(Boolean).slice(0, 6);
  return cleaned.length ? cleaned : [...DEFAULT_SOUND_LIBRARY];
}

function formatFocusDurationDesc() {
  const focus = readPositiveInt(FOCUS_MIN_KEY, DEFAULT_FOCUS_MINUTES);
  const rest = readPositiveInt(BREAK_MIN_KEY, DEFAULT_BREAK_MINUTES);
  return `${focus} min focus / ${rest} min break`;
}

function formatSoundDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (!total) return '';
  if (total >= 3600) {
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    return m > 0 ? `${h} h ${m} min` : `${h} h`;
  }
  if (total >= 60) return `${Math.floor(total / 60)} min`;
  return `${total} s`;
}

function shortSoundCardName(name) {
  const raw = String(name || '').trim();
  const noExt = raw.replace(/\.(mp3|wav|ogg|flac|m4a)$/i, '');
  const compact = noExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return compact || 'Untitled';
}
function isCategoryRelevant(sound, category) {
  if (!category) return true;
  const name = String(sound?.name || '').toLowerCase();
  const tags = Array.isArray(sound?.tags) ? sound.tags.map((t) => String(t || '').toLowerCase()) : [];
  const text = `${name} ${tags.join(' ')}`.trim();
  const include = Array.isArray(category.include) ? category.include : [];
  const exclude = Array.isArray(category.exclude) ? category.exclude : [];
  if (exclude.some((k) => text.includes(String(k).toLowerCase()))) return false;
  if (!include.length) return true;
  return include.some((k) => text.includes(String(k).toLowerCase()));
}

function relevanceScore(sound, category) {
  if (!category) return 0;
  const name = String(sound?.name || '').toLowerCase();
  const tags = Array.isArray(sound?.tags) ? sound.tags.map((t) => String(t || '').toLowerCase()) : [];
  const text = `${name} ${tags.join(' ')}`.trim();
  const include = Array.isArray(category.include) ? category.include : [];
  const exclude = Array.isArray(category.exclude) ? category.exclude : [];
  let score = 0;
  include.forEach((k) => {
    if (text.includes(String(k).toLowerCase())) score += 2;
  });
  exclude.forEach((k) => {
    if (text.includes(String(k).toLowerCase())) score -= 3;
  });
  return score;
}

function formatSoundLibraryDesc() {
  const names = state.soundLibrary.map(s => s.name);
  if (!names.length) return 'No sounds added';
  if (names.length <= 4) return names.join(', ');
  return `${names.slice(0, 3).join(', ')} of ${names.length} sounds`;
}

function normalizeSoundItem(item) {
  if (!item) return null;
  const id = String(item.id || '').trim();
  const savedName = String(item.name || '').trim();
  const oldNames = { 'builtin-cafe': '咖啡厅', 'builtin-brown': '褐噪音', 'builtin-street': '街景', 'builtin-library': '图书馆', 'builtin-rain': '雨声', 'builtin-forest': '森林', 'builtin-wave': '海浪', 'builtin-wind': '风声' };
  const name = savedName === oldNames[id] ? BUILTIN_SOUND_CATALOG.find(sound => sound.id === id)?.name || savedName : savedName;
  if (!id || !name) return null;
  const categoryLabel = String(item.categoryLabel || '').trim();
    return {
    id,
    name,
    categoryLabel,
    source: String(item.source || 'custom'),
    preview: String(item.preview || ''),
    duration: Number(item.duration || 0),
    license: String(item.license || ''),
  };
}

function saveSoundLibrary(list) {
  const normalized = list.map(normalizeSoundItem).filter(Boolean).slice(0, 6);
  store.set(SOUND_LIBRARY_KEY, normalized);
  state.soundLibrary = normalized;
  if (state.sound && !state.soundLibrary.some(s => s.id === state.sound)) {
    stopSoundPlayback();
    state.sound = '';
    state.soundPlaying = false;
  }
}

function getSoundUrl(sound) {
  if (!sound) return '';
  if (sound.preview) return String(sound.preview);
  const file = BUILTIN_SOUND_FILES[sound.id];
  return file ? `../assets/sounds/${file}` : '';
}

function readSoundVolume() {
  const raw = localStorage.getItem(SOUND_VOLUME_KEY);
  if (raw == null || raw === '') return 0.65;
  const x = Number(raw);
  if (!Number.isFinite(x)) return 0.65;
  if (x > 1 && x <= 100) return x / 100;
  return Math.min(1, Math.max(0, x));
}

function persistSoundVolume(v) {
  const x = Math.min(1, Math.max(0, Number(v) || 0));
  localStorage.setItem(SOUND_VOLUME_KEY, String(Math.round(x * 1000) / 1000));
}

function applyStoredVolumeToPlayback() {
  const vol = readSoundVolume();
  if (state.soundAudio) state.soundAudio.volume = vol;
}

function stopSoundPlayback() {
  if (!state.soundAudio) return;
  state.soundAudio.pause();
  state.soundAudio.currentTime = 0;
  state.soundAudio = null;
  state.soundPlaying = false;
}

let stopLibraryPreviewPlayback = null;
function stopSoundLibraryPreview() {
  if (typeof stopLibraryPreviewPlayback === 'function') {
    stopLibraryPreviewPlayback();
  }
}

function startSoundPlayback(soundId) {
  const sound = state.soundLibrary.find((s) => s.id === soundId);
  const url = getSoundUrl(sound);
  if (!sound) return false;
  if (state.soundAudio) {
    state.soundAudio.pause();
    state.soundAudio.currentTime = 0;
    state.soundAudio = null;
  }
  if (!url) {
    state.soundPlaying = true;
    return true;
  }
  const audio = new Audio(url);
  audio.loop = true;
  audio.volume = readSoundVolume();
  const syncState = () => {
    state.soundPlaying = Boolean(state.soundAudio && !state.soundAudio.paused);
    if (state.page === 'timer') renderTimerPage();
    if (hasActiveTimerSession()) updateMiniTimerOverlay();
  };
  audio.addEventListener('play', syncState);
  audio.addEventListener('pause', syncState);
  audio.addEventListener('ended', syncState);
  audio.addEventListener('error', syncState);
  state.soundAudio = audio;
  state.soundPlaying = true;
  audio.play().catch(() => {
    // Keep icon state consistent with user action even when file is missing.
    state.soundPlaying = true;
    state.soundAudio = null;
    if (state.page === 'timer') renderTimerPage();
    if (hasActiveTimerSession()) updateMiniTimerOverlay();
  });
  return true;
}

function toggleSelectedSoundPlayback(soundId) {
  stopSoundLibraryPreview();
  const isSelected = state.sound === soundId;
  if (!isSelected) {
    state.sound = soundId;
    state.soundPlaying = true;
    startSoundPlayback(soundId);
  } else {
    const nextPlaying = !state.soundPlaying;
    state.soundPlaying = nextPlaying;
    if (!nextPlaying) {
      if (state.soundAudio) state.soundAudio.pause();
    } else if (state.soundAudio) {
      state.soundAudio.play().catch(() => {});
    } else {
      startSoundPlayback(soundId);
    }
  }
  if (hasActiveTimerSession()) updateMiniTimerOverlay();
}

function getCachedSwmVideos() {
  const list = store.get(SWM_VIDEOS_KEY, []);
  return Array.isArray(list) ? list.filter(v => v && v.url && v.title) : [];
}

function hasSwmBinding() {
  const apiKey = String(localStorage.getItem(SWM_API_KEY_KEY) || '').trim();
  const playlist = String(localStorage.getItem(SWM_PLAYLIST_KEY) || '').trim();
  return Boolean(apiKey && playlist);
}

function isSwmCacheFresh() {
  const cachedAt = Number(localStorage.getItem(SWM_CACHED_AT_KEY) || 0);
  return Number.isFinite(cachedAt) && cachedAt > 0 && (Date.now() - cachedAt) < SWM_CACHE_TTL_MS;
}

async function loadSwmVideos(force = false) {
  const apiKey = String(localStorage.getItem(SWM_API_KEY_KEY) || '').trim();
  const playlistUrl = String(localStorage.getItem(SWM_PLAYLIST_KEY) || '').trim();
  if (!apiKey || !playlistUrl) {
    state.swmVideos = [];
    state.swmError = '';
    state.swmLoading = false;
    if (state.page === 'settings') renderSettings();
    return [];
  }

  if (!force && isSwmCacheFresh()) {
    const cached = getCachedSwmVideos();
    state.swmVideos = cached;
    state.swmError = '';
    if (state.page === 'settings') renderSettings();
    return cached;
  }

  state.swmLoading = true;
  state.swmError = '';
  if (state.page === 'settings') renderSettings();
  try {
    if (!window.sf?.getSwmVideos) throw new Error('Study With Me videos are unavailable here');
    const result = await window.sf.getSwmVideos({ apiKey, playlistUrl, maxResults: 500 });
    if (result?.error) throw new Error(result.error);
    const videos = Array.isArray(result?.videos) ? result.videos : [];
    localStorage.setItem(SWM_VIDEOS_KEY, JSON.stringify(videos));
    localStorage.setItem(SWM_CACHED_AT_KEY, String(Date.now()));
    state.swmVideos = videos;
    state.swmError = '';
    return videos;
  } catch (error) {
    state.swmError = error.message || 'Could not load';
    state.swmVideos = getCachedSwmVideos();
    return state.swmVideos;
  } finally {
    state.swmLoading = false;
    if (state.page === 'settings') renderSettings();
  }
}

function openSoundLibraryDialog() {
  ensureSettingsDialogStyle();
  const overlay = document.createElement('div');
  overlay.className = 'sf-dialog-overlay';
  overlay.innerHTML = `
    <div class="sf-dialog-card" role="dialog" aria-modal="true" style="max-width:380px;">
      <div class="sf-dialog-title">Sound library</div>
      <div class="sf-dialog-sub">Select + to add a sound. You can keep up to six.</div>
      <div class="sf-dialog-fields" style="gap:8px;">
        <div id="mynoise-entry-row" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border:1px solid rgba(0,0,0,0.08);border-radius:10px;background:#fff;">
          <div style="min-width:0;">
            <div style="font-size:12px;color:#1A1410;font-weight:500;">MyNoise Soundscapes</div>
            <div style="font-size:11px;color:rgba(26,20,16,0.52);">Select a scene to open it MyNoise</div>
          </div>
          <button type="button" class="sf-dialog-btn cancel" data-open-mynoise-home="1" style="flex:0 0 auto;padding:6px 12px;font-size:11px;">Open</button>
        </div>
        <div id="freesound-category-tabs" style="display:flex;gap:6px;flex-wrap:wrap;"></div>
        <div id="freesound-results" style="display:flex;flex-direction:column;gap:6px;max-height:260px;overflow:auto;"></div>
      </div>
      <div class="sf-dialog-error" id="sound-lib-error"></div>
      <div class="sf-dialog-actions" style="margin-top:10px;">
        <button type="button" class="sf-dialog-btn cancel" id="sound-lib-close">Close</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const categoryTabsRoot = overlay.querySelector('#freesound-category-tabs');
  const myNoiseEntryRow = overlay.querySelector('#mynoise-entry-row');
  const resultRoot = overlay.querySelector('#freesound-results');
  const errorEl = overlay.querySelector('#sound-lib-error');
  let freesoundResults = [];
  let hasMoreResults = false;
  let currentPage = 1;
  let loadingMore = false;
  let currentCategory = FREESOUND_CATEGORIES[0];
  let previewAudio = null;
  let previewSoundId = '';
  let previewPlaying = false;
  const stopPreviewInternal = () => {
    if (previewAudio) {
      previewAudio.pause();
      previewAudio = null;
    }
    previewSoundId = '';
    previewPlaying = false;
    renderDialog();
  };
  stopLibraryPreviewPlayback = stopPreviewInternal;

  const close = () => {
    if (stopLibraryPreviewPlayback === stopPreviewInternal) {
      stopLibraryPreviewPlayback = null;
    }
    stopPreviewInternal();
    document.removeEventListener('keydown', onKeyDown);
    overlay.remove();
    renderSettings();
  };
  const onKeyDown = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKeyDown);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  overlay.querySelector('#sound-lib-close')?.addEventListener('click', close);

  const togglePreview = (sound) => {
    if (!sound?.preview) return;
    if (!previewPlaying || previewSoundId !== sound.id) {
      // Ensure only one audio source is active globally.
      stopSoundPlayback();
    }
    if (previewSoundId === sound.id && previewAudio) {
      if (previewPlaying) {
        previewAudio.pause();
      } else {
        previewAudio.play().catch(() => {});
      }
      return;
    }
    if (previewAudio) {
      previewAudio.pause();
      previewAudio = null;
    }
    previewAudio = new Audio(sound.preview);
    previewAudio.volume = readSoundVolume();
    previewAudio.addEventListener('play', () => {
      previewSoundId = sound.id;
      previewPlaying = true;
      renderDialog();
    });
    previewAudio.addEventListener('pause', () => {
      previewPlaying = false;
      renderDialog();
    });
    previewAudio.addEventListener('ended', () => {
      previewPlaying = false;
      renderDialog();
    });
    previewAudio.addEventListener('error', () => {
      previewPlaying = false;
      renderDialog();
    });
    previewAudio.play().catch(() => {});
  };

  const addSoundToCards = (sound) => {
    const nextList = [...state.soundLibrary];
    if (nextList.some((s) => s.id === sound.id)) return;
    if (nextList.length >= 6) {
      errorEl.textContent = 'Remove a sound before adding another (limit: 6).';
      return;
    }
    errorEl.textContent = '';
    const normalized = normalizeSoundItem({
      ...sound,
      categoryLabel: String(currentCategory?.label || 'Ambient sound').split('/')[0],
    });
    if (normalized) nextList.push(normalized);
    saveSoundLibrary(nextList);
    renderTimerPage();
    renderDialog();
  };

  const renderDialog = () => {
    categoryTabsRoot.innerHTML = FREESOUND_CATEGORIES.map((cat) => {
      const on = cat.id === currentCategory.id;
      return `<button
        type="button"
        data-cat-id="${escapeHTML(cat.id)}"
        class="sf-dialog-btn ${on ? 'confirm' : 'cancel'}"
        style="flex:0 0 auto;padding:6px 12px;font-size:11px;"
      >${escapeHTML(cat.label)}</button>`;
    }).join('');
    const selectedIds = new Set(state.soundLibrary.map((s) => s.id));
    const rows = freesoundResults.map((s) => {
      const playing = previewSoundId === s.id && previewPlaying;
      const titleText = `${s.name || 'Untitled audio'}${s.duration ? ` · ${formatSoundDuration(s.duration)}` : ''}`;
      const added = selectedIds.has(s.id);
      return `
      <div class="sf-dialog-input" style="display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;">
        <span class="sf-sound-title-wrap ${playing ? 'playing' : ''}" style="flex:1;min-width:0;" data-sf-sound-row="1">
          <span class="sf-sound-title-track">
            <span class="sf-sound-title" title="${escapeHTML(titleText)}">${escapeHTML(titleText)}</span>
            <span class="sf-sound-title sf-sound-title-dup" aria-hidden="true">${escapeHTML(titleText)}</span>
          </span>
        </span>
        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
          <button type="button" class="sf-dialog-btn cancel" data-play-fs="${escapeHTML(s.id)}" style="flex:0 0 auto;padding:4px 10px;font-size:11px;">${playing ? 'Pause' : 'Play'}</button>
          <button type="button" class="sf-dialog-btn ${added ? 'cancel' : 'confirm'}" data-add-fs="${escapeHTML(s.id)}" style="flex:0 0 auto;padding:4px 10px;font-size:11px;" ${added ? 'disabled' : ''}>${added ? 'Added' : '+'}</button>
        </div>
      </div>`;
    }).join('');
    const moreBtn = hasMoreResults
      ? `<button type="button" class="sf-dialog-btn cancel" data-load-more="1" style="width:100%;margin-top:6px;">${loadingMore ? 'Loading...' : 'Load more'}</button>`
      : '';
    resultRoot.innerHTML = rows
      ? `${rows}${moreBtn}`
      : `<div class="sf-dialog-sub">No sounds found.</div>`;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resultRoot.querySelectorAll('[data-sf-sound-row]').forEach((wrap) => {
          const track = wrap.querySelector('.sf-sound-title-track');
          if (!track) return;
          wrap.classList.add('sf-marquee-measure');
          const needs = track.scrollWidth > wrap.clientWidth + 2;
          wrap.classList.remove('sf-marquee-measure');
          wrap.classList.toggle('sf-marquee-needed', needs);
        });
      });
    });
  };

  categoryTabsRoot.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cat-id]');
    if (!btn) return;
    const catId = btn.getAttribute('data-cat-id');
    const cat = FREESOUND_CATEGORIES.find((c) => c.id === catId);
    if (!cat || cat.id === currentCategory.id) return;
    currentCategory = cat;
    currentPage = 1;
    hasMoreResults = false;
    freesoundResults = [];
    loadWhiteNoise(false);
  });

  myNoiseEntryRow?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-open-mynoise-home]');
    if (!btn) return;
    window.sf?.openExternal?.('https://mynoise.net/noiseMachines.php');
  });

  resultRoot.addEventListener('click', (e) => {
    const loadMoreBtn = e.target.closest('[data-load-more]');
    if (loadMoreBtn && hasMoreResults && !loadingMore) {
      loadWhiteNoise(true);
      return;
    }
    const playBtn = e.target.closest('[data-play-fs]');
    if (playBtn) {
      const id = playBtn.getAttribute('data-play-fs');
      const sound = freesoundResults.find(s => s.id === id);
      if (sound) togglePreview(sound);
      return;
    }
    const addBtn = e.target.closest('[data-add-fs]');
    if (!addBtn) return;
    const id = addBtn.getAttribute('data-add-fs');
    const sound = freesoundResults.find(s => s.id === id);
    if (sound) addSoundToCards(sound);
  });

  const loadWhiteNoise = async (append = false) => {
    if (loadingMore) return;
    const apiKey = String(localStorage.getItem(FREESOUND_API_KEY_KEY) || '').trim();
    if (!apiKey) {
      errorEl.textContent = 'First enter your Freesound API Key';
      resultRoot.innerHTML = `<div class="sf-dialog-sub">Add an API key to load the sound library.</div>`;
      return;
    }
    loadingMore = true;
    errorEl.textContent = append ? 'Loading more...' : 'Searching...';
    const nextPage = append ? (currentPage + 1) : 1;
    renderDialog();
    const queries = [currentCategory.query, ...(currentCategory.altQueries || [])].filter(Boolean);
    const preferredMinDurationSec = Math.max(30, Number(currentCategory.preferredMinDurationSec || 120));

    const fetchBatch = async (minDurationSec) => {
      const merged = [];
      let hasMore = false;
      for (const q of queries) {
        const r = await window.sf?.searchFreesound?.({
          apiKey,
          query: q,
          pageSize: 30,
          page: nextPage,
          minDurationSec,
        });
        if (!r || r.error) return { error: r?.error || 'Search failed', sounds: [], hasMore: false };
        if (Array.isArray(r.sounds)) merged.push(...r.sounds);
        if (r.hasMore) hasMore = true;
      }
      const uniq = Array.from(new Map(merged.map((s) => [s.id, s])).values());
      return { error: '', sounds: uniq, hasMore };
    };

    let result = await fetchBatch(preferredMinDurationSec);
    if (!result.error && !result.sounds.length && !append) {
      result = await fetchBatch(30);
    }

    if (result.error) {
      errorEl.textContent = result.error;
      if (!append) freesoundResults = [];
      loadingMore = false;
      renderDialog();
      return;
    }
    errorEl.textContent = '';
    const incoming = Array.isArray(result.sounds) ? result.sounds : [];
    const matched = incoming.filter((s) => isCategoryRelevant(s, currentCategory));
    const rankedSource = currentCategory.id === 'cafe'
      ? (matched.length >= 3 ? matched : incoming)
      : (matched.length >= 8 ? matched : incoming);
    const ranked = [...rankedSource].sort((a, b) => {
      const scoreDiff = relevanceScore(b, currentCategory) - relevanceScore(a, currentCategory);
      if (scoreDiff !== 0) return scoreDiff;
      return Number(b.duration || 0) - Number(a.duration || 0);
    });
    if (append) {
      const map = new Map(freesoundResults.map((s) => [s.id, s]));
      ranked.forEach((s) => map.set(s.id, s));
      freesoundResults = Array.from(map.values());
    } else {
      freesoundResults = ranked;
    }
    currentPage = nextPage;
    hasMoreResults = Boolean(result.hasMore);
    loadingMore = false;
    renderDialog();
  };

  loadWhiteNoise();
  renderDialog();
}

function ensureSettingsDialogStyle() {
  const id = 'sf-dialog-style-wide';
  let style = document.getElementById(id);
  if (!style) {
    style = document.createElement('style');
    style.id = id;
    document.head.appendChild(style);
  }
  style.textContent = `
    .sf-dialog-overlay{
      position:fixed; inset:0; z-index:9999; background:rgba(20,14,10,0.32);
      display:flex; align-items:center; justify-content:center; padding:20px;
      backdrop-filter:blur(2px);
    }
    .sf-dialog-card{
      width:100%; max-width:360px; border-radius:16px; background:#F8F5EE;
      border:1px solid rgba(0,0,0,0.08); box-shadow:0 24px 46px rgba(20,14,10,0.22);
      padding:16px;
    }
    .sf-dialog-title{font-family:'DM Serif Display',serif;font-size:22px;color:#1A1410;margin-bottom:4px;}
    .sf-dialog-sub{font-size:12px;font-weight:300;color:rgba(42,33,24,0.55);margin-bottom:12px;}
    .sf-dialog-fields{display:flex;flex-direction:column;gap:10px;}
    .sf-dialog-field{display:flex;flex-direction:column;gap:5px;}
    .sf-dialog-label{font-size:11px;font-weight:400;color:rgba(42,33,24,0.6);}
    .sf-dialog-input{
      width:100%; border-radius:10px; border:1px solid rgba(0,0,0,0.08); background:#fff;
      padding:10px 11px; font-family:'Noto Sans SC'; font-size:13px; color:#1A1410; outline:none;
    }
    .sf-dialog-error{min-height:16px;font-size:11px;color:#A04040;margin-top:8px;}
    .sf-dialog-actions{display:flex;gap:8px;}
    .sf-dialog-btn{
      flex:1; border:none; border-radius:999px; padding:10px 12px; cursor:pointer;
      font-family:'Noto Sans SC'; font-size:12px;
    }
    .sf-dialog-btn.cancel{background:rgba(0,0,0,0.06);color:rgba(26,20,16,0.72);}
    .sf-dialog-btn.confirm{background:#5B4E8C;color:#fff;}
    .sf-sound-title-wrap{
      display:block; flex:1; min-width:0; overflow:hidden;
      white-space:nowrap;
    }
    .sf-sound-title-track{
      display:inline-flex; align-items:center; gap:0;
      width:max-content;
      transform:translateX(0);
      will-change:transform;
    }
    .sf-sound-title{
      display:inline-block; white-space:nowrap;
    }
    .sf-sound-title-dup{
      display:none; opacity:.92;
    }
    .sf-sound-title-wrap.sf-marquee-measure .sf-sound-title-dup{
      display:inline-block !important;
    }
    .sf-sound-title-wrap.playing.sf-marquee-needed .sf-sound-title-dup{
      display:inline-block;
    }
    .sf-sound-title-wrap.playing.sf-marquee-needed .sf-sound-title-track{
      animation:sf-title-marquee 12s linear infinite;
    }
    @keyframes sf-title-marquee{
      0% { transform:translateX(0); }
      100% { transform:translateX(-50%); }
    }
  `;
}

function openSettingsDialog({ title, subtitle = '', fields = [], confirmText = 'Save', onConfirm }) {
  ensureSettingsDialogStyle();
  const overlay = document.createElement('div');
  overlay.className = 'sf-dialog-overlay';
  overlay.innerHTML = `
    <div class="sf-dialog-card" role="dialog" aria-modal="true">
      <div class="sf-dialog-title">${escapeHTML(title)}</div>
      ${subtitle ? `<div class="sf-dialog-sub">${escapeHTML(subtitle)}</div>` : ''}
      <form id="sf-dialog-form">
        <div class="sf-dialog-fields">
          ${fields.map(f => `
            <label class="sf-dialog-field">
              <span class="sf-dialog-label">${escapeHTML(f.label || '')}</span>
              <input class="sf-dialog-input" name="${escapeHTML(f.key)}" value="${escapeHTML(f.value || '')}" placeholder="${escapeHTML(f.placeholder || '')}" ${f.inputmode ? `inputmode="${escapeHTML(f.inputmode)}"` : ''}>
            </label>
          `).join('')}
        </div>
        <div class="sf-dialog-error" id="sf-dialog-error"></div>
        <div class="sf-dialog-actions">
          <button type="button" class="sf-dialog-btn cancel" id="sf-dialog-cancel">Cancel</button>
          <button type="submit" class="sf-dialog-btn confirm">${escapeHTML(confirmText)}</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(overlay);
  const form = overlay.querySelector('#sf-dialog-form');
  const cancel = overlay.querySelector('#sf-dialog-cancel');
  const errorEl = overlay.querySelector('#sf-dialog-error');
  const firstInput = overlay.querySelector('.sf-dialog-input');

  const close = () => {
    document.removeEventListener('keydown', onKeyDown);
    overlay.remove();
  };
  const onKeyDown = (e) => { if (e.key === 'Escape') close(); };

  cancel.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKeyDown);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const values = Object.fromEntries(fd.entries());
    const message = onConfirm?.(values);
    if (typeof message === 'string' && message) {
      errorEl.textContent = message;
      return;
    }
    close();
  });

  firstInput?.focus();
  firstInput?.select?.();
}

function escapeHTML(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function formatPlanSummaryHtml(summary) {
  const text = String(summary || '').trim();
  if (!text) return '<div class="pr-logic-item"><span class="pr-logic-tag">Details</span><span class="pr-logic-val">No additional notes</span></div>';
  const matches = [...text.matchAll(/【([^】]+)】\s*([^【]+)/g)];
  if (!matches.length) {
    return `<div class="pr-logic-item"><span class="pr-logic-val">${escapeHTML(text)}</span></div>`;
  }
  return matches.map((m) => {
    const tag = String(m[1] || '').trim();
    const val = String(m[2] || '').trim();
    return `<div class="pr-logic-item"><span class="pr-logic-tag">${escapeHTML(tag)}</span><span class="pr-logic-val">${escapeHTML(val)}</span></div>`;
  }).join('');
}

function navTo(page) {
  const prevPage = state.page;
  if (prevPage === 'timer' && page !== 'timer') {
    state.swmListSelectedIdx = null;
  }
  state.page = page;
  $$('.page').forEach(el => el.classList.toggle('active', el.id === `page-${page}`));
  $$('.sbi').forEach(el => el.classList.toggle('on', el.dataset.page === page));
  render();
  if (prevPage === page) return;
  const isPlanTimerSwitch = (prevPage === 'plan' && page === 'timer') || (prevPage === 'timer' && page === 'plan');
  const activePage = $(`#page-${page}`);
  if (!activePage) return;
  activePage.classList.remove('page-enter-from-left', 'page-enter-from-right', 'page-enter-soft');
  void activePage.offsetWidth;
  if (isPlanTimerSwitch) {
    activePage.classList.add(prevPage === 'plan' ? 'page-enter-from-right' : 'page-enter-from-left');
  } else {
    activePage.classList.add('page-enter-soft');
  }
  activePage.addEventListener('animationend', () => {
    activePage.classList.remove('page-enter-from-left', 'page-enter-from-right', 'page-enter-soft');
  }, { once: true });
}

function migrateCommittedPlanEnergyIfNeeded() {
  try {
    const raw = localStorage.getItem(PLAN_ENERGY_COMMITTED_KEY);
    if (raw != null && String(raw).trim() !== '') return;
    const plan = normalizePlan(store.get(PLAN_KEY));
    if (!plan.length) return;
    const saved = store.get(PLAN_INPUT_KEY, {});
    const e = saved && typeof saved === 'object' ? saved.energy : null;
    if (e === 'low' || e === 'mid' || e === 'high') store.set(PLAN_ENERGY_COMMITTED_KEY, e);
  } catch {
    /* ignore */
  }
}

function getSidebarCommittedEnergy() {
  migrateCommittedPlanEnergyIfNeeded();
  const v = store.get(PLAN_ENERGY_COMMITTED_KEY, null);
  if (v === 'low' || v === 'mid' || v === 'high') return v;
  return 'mid';
}

function updateSidebarEnergyBar() {
  const bar = $('.sb-ef');
  if (!bar) return;
  const widthMap = { low: 35, mid: 65, high: 95 };
  const pct = widthMap[getSidebarCommittedEnergy()] || 65;
  bar.style.width = `${pct}%`;
}

function updateSidebarEnergyVisibility() {
  const footer = $('.sb-footer');
  if (!footer) return;
  const hasPlan = Boolean(normalizePlan(store.get(PLAN_KEY)).length);
  footer.style.display = hasPlan ? 'block' : 'none';
}

function getSchedulerSystemPrompt() {
  const saved = String(localStorage.getItem(SCHEDULER_PROMPT_KEY) || '').trim();
  return saved || SCHEDULER_SYSTEM_PROMPT;
}

function isTimeBlindspotReminderEnabled() {
  return String(localStorage.getItem(TIME_BLINDSPOT_KEY) || '1') !== '0';
}

let timeBlindspotIntervalId = null;
let sfWideToastHideTimer = null;

function stopTimeBlindspotReminder() {
  if (timeBlindspotIntervalId != null) {
    clearInterval(timeBlindspotIntervalId);
    timeBlindspotIntervalId = null;
  }
}

function showWideToast(message, durationMs = 2400) {
  if (sfWideToastHideTimer) {
    clearTimeout(sfWideToastHideTimer);
    sfWideToastHideTimer = null;
  }
  document.getElementById('sf-wide-toast')?.remove();
  const el = document.createElement('div');
  el.id = 'sf-wide-toast';
  el.className = 'sf-wide-toast';
  el.setAttribute('role', 'status');
  el.textContent = message;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('sf-wide-toast-visible'));
  sfWideToastHideTimer = setTimeout(() => {
    sfWideToastHideTimer = null;
    el.classList.remove('sf-wide-toast-visible');
    setTimeout(() => el.remove(), 320);
  }, durationMs);
}

function startTimeBlindspotReminderIfNeeded() {
  if (timeBlindspotIntervalId != null) return;
  if (!isTimeBlindspotReminderEnabled()) return;
  if (!hasActiveTimerSession()) return;
  const intervalMs = 30 * 60 * 1000;
  const tick = () => {
    if (!isTimeBlindspotReminderEnabled() || !hasActiveTimerSession()) {
      stopTimeBlindspotReminder();
      return;
    }
    window.sf?.notify?.('Shermay · Time check', 'Take a moment to check the time.');
  };
  timeBlindspotIntervalId = setInterval(tick, intervalMs);
}

function onTimeBlindspotSettingChanged() {
  if (!isTimeBlindspotReminderEnabled()) {
    stopTimeBlindspotReminder();
    return;
  }
  startTimeBlindspotReminderIfNeeded();
}

function wideMiniTimerSubLabel() {
  if (state.timerRunning) return 'Focusing';
  if (!state.timerStarted && state.timerLeft > 0 && state.timerLeft === state.timerTotal) return 'Ready to focus';
  return 'Paused';
}

function wideTimerHasPreparedPlanSession() {
  return state.page === 'timer'
    && !state.timerStarted
    && !state.timerRunning
    && state.timerLeft > 0
    && Number.isFinite(Number(state.timerPlanIdx))
    && Number(state.timerPlanIdx) >= 0
    && state.timerLeft === state.timerTotal;
}

function getMiniTimerSoundFields() {
  const sid = String(state.sound || '');
  const meta = state.soundLibrary.find((s) => s.id === sid);
  const musicTitle = meta ? shortSoundCardName(meta.name) : '';
  let musicAvailable = Boolean(sid && state.soundLibrary.some((s) => s.id === sid));
  const musicPlaying = Boolean(
    sid && ((state.soundAudio && !state.soundAudio.paused) || state.soundPlaying),
  );
  if (musicPlaying && !musicAvailable) musicAvailable = true;
  return { musicTitle, musicAvailable, musicPlaying };
}

function buildWideMiniTimerPayload() {
  if (state.timerRunning) {
    if (state.timerEndsAt == null) armWideTimerDeadline();
    else syncWideTimerLeftFromDeadline();
  }
  const { musicTitle, musicAvailable, musicPlaying } = getMiniTimerSoundFields();
  const rem = Math.max(0, Number(state.timerLeft) || 0);
  const tot = Math.max(1, Number(state.timerTotal) || getDefaultFocusSeconds());
  const payload = {
    task: state.timerTask || 'Focus task',
    remaining: rem,
    total: tot,
    pct: 1 - rem / tot,
    timeStr: formatTimerClock(rem),
    running: Boolean(state.timerRunning),
    sub: wideMiniTimerSubLabel(),
    planIdx: state.timerPlanIdx,
    musicTitle,
    musicAvailable,
    musicPlaying,
    musicVolume: readSoundVolume(),
  };
  if (state.timerRunning && state.timerEndsAt != null) payload.endsAt = state.timerEndsAt;
  return payload;
}

function updateMiniTimerOverlay() {
  if (!window.sf?.miniTimerUpdate) return;
  window.sf.miniTimerUpdate(buildWideMiniTimerPayload());
}

function showMiniTimerOverlay() {
  if (!window.sf?.miniTimerShow) return;
  window.sf.miniTimerShow(buildWideMiniTimerPayload());
}

function applyWideTimerFromMainPayload(snap) {
  if (!snap || typeof snap !== 'object') return false;
  const rem = Number(snap.remaining);
  const tot = Number(snap.total);
  if (!Number.isFinite(rem) || rem < 0 || !Number.isFinite(tot) || tot <= 0) return false;
  state.timerTask = String(snap.task || 'Focus task').trim() || 'Focus task';
  state.timerTotal = Math.max(60, tot);
  state.timerLeft = Math.min(Math.floor(rem), state.timerTotal);
  state.timerRunning = Boolean(snap.running);
  state.timerStarted = state.timerRunning || state.timerLeft < state.timerTotal;
  const pi = Number(snap.planIdx);
  state.timerPlanIdx = Number.isFinite(pi) && pi >= 0 ? pi : -1;
  const ea = Number(snap.endsAt);
  if (Number.isFinite(ea) && ea > 0) state.timerEndsAt = ea;
  else if (!state.timerRunning) state.timerEndsAt = null;
  if (state.timerRunning && state.timerLeft > 0) ensureWideTimerTicking();
  return true;
}

function hideMiniTimerWindowOnly() {
  window.sf?.miniTimerHideWindow?.();
}

function hideMiniTimerOverlay() {
  if (!window.sf?.miniTimerHide) return;
  window.sf.miniTimerHide();
}

/** 规范化计划钟点为 HH:MM (支持中英文冒号) */
function normalizeClockHm(raw) {
  if (raw == null || raw === '') return '';
  const s = String(raw).trim().replace(/^上午\s*/i, '').replace(/^下午\s*/i, '');
  const m = s.match(/^(\d{1,2})\s*[:：]\s*(\d{2})$/);
  if (!m) return '';
  let h = Number(m[1]);
  let min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min)) return '';
  h = Math.min(23, Math.max(0, h));
  min = Math.min(59, Math.max(0, min));
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function clockHmToMinutes(hm) {
  const x = normalizeClockHm(hm);
  if (!x) return NaN;
  const [hh, mm] = x.split(':').map((n) => parseInt(n, 10));
  return hh * 60 + mm;
}

function minutesToClockHm(total) {
  let t = Math.round(total);
  while (t < 0) t += 24 * 60;
  t %= 24 * 60;
  const h = Math.floor(t / 60);
  const mm = t % 60;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function addMinutesClockHm(hm, addMins) {
  const base = clockHmToMinutes(hm);
  if (!Number.isFinite(base)) return '';
  return minutesToClockHm(base + Math.round(Number(addMins) || 0));
}

/** 合并 AI 返回值与时长，得到 timeStart/timeEnd */
function parsePlanClockFields(taskLike, durationMins) {
  let start = normalizeClockHm(taskLike?.startTime ?? taskLike?.time ?? taskLike?.begin);
  let end = normalizeClockHm(taskLike?.endTime ?? taskLike?.finish);
  const dur = Math.max(1, Math.round(Number(durationMins) || 0));
  if (start && !end) end = addMinutesClockHm(start, dur);
  if (!start && end) start = addMinutesClockHm(end, -dur);
  return {
    timeStart: start || '',
    timeEnd: end || '',
  };
}

function formatPlanTimeRangeLabel(t) {
  if (!t?.timeStart || !t?.timeEnd) return '';
  return `${t.timeStart} – ${t.timeEnd}`;
}

/** 宽屏无本地 ticker 时从主进程拉取快照以对齐倒计时 */
async function hydrateWideTimerFromMainSnapshot() {
  if (state.timerId) return false;
  try {
    const snap = await window.sf?.getTimerSnapshot?.();
    if (!snap || typeof snap !== 'object') return false;
    const rem = Number(snap.remaining);
    const tot = Number(snap.total);
    if (!Number.isFinite(rem) || rem <= 0 || !Number.isFinite(tot) || tot <= 0) return false;
    state.timerTask = String(snap.task || 'Focus task').trim() || 'Focus task';
    state.timerTotal = Math.max(60, tot);
    state.timerLeft = Math.min(rem, state.timerTotal);
    state.timerRunning = Boolean(snap.running);
    state.timerStarted = state.timerRunning || state.timerLeft < state.timerTotal;
    const pi = Number(snap.planIdx);
    state.timerPlanIdx = Number.isFinite(pi) && pi >= 0 ? pi : -1;
    const ea = Number(snap.endsAt);
    if (Number.isFinite(ea) && ea > 0) state.timerEndsAt = ea;
    else if (state.timerRunning && state.timerLeft > 0) armWideTimerDeadline();
    else state.timerEndsAt = null;
    if (state.timerRunning && state.timerLeft > 0) ensureWideTimerTicking();
    return true;
  } catch {
    return false;
  }
}

function normalizePlan(result) {
  const tasks = Array.isArray(result?.tasks) ? result.tasks : [];
  if (tasks.length) {
    let counter = 1;
    return tasks.map((t) => {
      const type = t.type === 'break' ? 'rest' : (t.type || 'focus');
      const isRest = type === 'rest';
      const index = Number.isFinite(Number(t.index)) ? Number(t.index) : (isRest ? null : counter++);
      const duration = Number(t.duration) || (isRest ? 10 : 25);
      const { timeStart, timeEnd } = parsePlanClockFields(t, duration);
      return {
        name: t.name || t.task || 'Untitled task',
        type,
        duration,
        reason: t.reason || t.note || 'AI Tasks ordered using your preferences.',
        energy: t.energy || (type === 'light' ? 'low' : 'peak'),
        index,
        timeStart,
        timeEnd,
      };
    });
  }
  const schedule = Array.isArray(result?.schedule) ? result.schedule : [];
  let counter = 1;
  return schedule.map((s) => {
    const duration = Number(s.duration) || (s.type === 'rest' ? 10 : 25);
    const { timeStart, timeEnd } = parsePlanClockFields(s, duration);
    return {
      name: s.task || s.name || 'Untitled task',
      type: s.type === 'break' ? 'rest' : (s.type || 'focus'),
      duration,
      reason: s.note || 'AI Tasks ordered using your preferences.',
      energy: s.energy || (s.type === 'light' ? 'low' : 'peak'),
      index: s.type === 'rest' ? null : counter++,
      timeStart,
      timeEnd,
    };
  });
}

function serializePlanTaskForStore(t) {
  const duration = Number(t.duration) || 25;
  const out = {
    name: t.name,
    type: t.type,
    duration,
    reason: t.reason || undefined,
    energy: t.energy || undefined,
    index: t.index,
  };
  if (Number.isFinite(t.index) === false || t.index == null) delete out.index;
  if (!out.reason) delete out.reason;
  if (!out.energy) delete out.energy;
  if (t.timeStart) out.startTime = t.timeStart;
  if (t.timeEnd) out.endTime = t.timeEnd;
  return out;
}

function energyLabel(task) {
  if (task.type === 'light') return ['Light task', 'Low effort', 'prc-light', 'Low energy'];
  if (task.type === 'rest') return ['Break', 'Recharge', 'prc-rest', 'Recovery'];
  const level = task.energy || 'peak';
  if (level === 'low') return ['Focus', 'Low effort', 'prc-focus', 'Low energy'];
  if (level === 'mid') return ['Focus', 'Medium energy', 'prc-focus', 'Medium energy'];
  return ['Focus', 'Peak focus', 'prc-focus', 'High energy'];
}

function normalizeTimeline(result, tasks) {
  const source = Array.isArray(result?.timeline) ? result.timeline : [];
  if (source.length) {
    return source.map((t) => {
      const type = t.type === 'break' ? 'rest' : (t.type || 'focus');
      const pct = Math.max(0, Number(t.pct) || 0);
      return { type, pct };
    }).filter(t => t.pct > 0);
  }
  const total = tasks.reduce((sum, t) => sum + Number(t.duration || 0), 0) || 1;
  const grouped = { focus: 0, rest: 0, light: 0 };
  tasks.forEach((t) => {
    const key = t.type === 'rest' ? 'rest' : (t.type === 'light' ? 'light' : 'focus');
    grouped[key] += Number(t.duration || 0);
  });
  return Object.entries(grouped)
    .map(([type, dur]) => ({ type, pct: Math.round(dur * 100 / total) }))
    .filter(item => item.pct > 0);
}

function hasActiveTimerSession() {
  return Boolean(state.timerStarted && state.timerLeft > 0);
}

function startWideTimer(taskName, minutes, planIdx = -1) {
  const isCurrentTask = hasActiveTimerSession() && Number(state.timerPlanIdx) === Number(planIdx);
  if (isCurrentTask) {
    navTo('timer');
    return true;
  }
  if (hasActiveTimerSession() && !isCurrentTask) {
    return false;
  }
  if (state.timerId) {
    clearInterval(state.timerId);
    state.timerId = null;
  }
  stopTimeBlindspotReminder();
  const mins = Math.max(1, Number(minutes) || 25);
  const total = mins * 60;
  state.timerTask = taskName || 'Focus task';
  state.timerTotal = total;
  state.timerLeft = total;
  state.timerPlanIdx = Number.isFinite(Number(planIdx)) ? Number(planIdx) : -1;
  state.timerStarted = false;
  state.timerRunning = false;
  state.timerEndsAt = null;
  state.timerSoundEdit = false;
  stopSoundPlayback();
  hideMiniTimerWindowOnly();
  state.sound = '';
  state.soundPlaying = false;
  updateMiniTimerOverlay();
  navTo('timer');
  return true;
}

function formatTimerClock(secs) {
  const mm = String(Math.floor(Math.max(0, secs) / 60)).padStart(2, '0');
  const ss = String(Math.floor(Math.max(0, secs) % 60)).padStart(2, '0');
  return `${mm}:${ss}`;
}

function syncWideTimerLeftFromDeadline() {
  if (!state.timerRunning || state.timerEndsAt == null) return;
  const left = Math.max(0, Math.ceil((state.timerEndsAt - Date.now()) / 1000));
  state.timerLeft = Math.min(left, state.timerTotal);
}

function armWideTimerDeadline() {
  if (!state.timerRunning || state.timerLeft <= 0) {
    state.timerEndsAt = null;
    return;
  }
  state.timerEndsAt = Date.now() + state.timerLeft * 1000;
}

function disarmWideTimerDeadlinePreserveLeft() {
  if (state.timerEndsAt != null) {
    state.timerLeft = Math.max(0, Math.ceil((state.timerEndsAt - Date.now()) / 1000));
  }
  state.timerEndsAt = null;
}

function ensureWideTimerTicking() {
  if (state.timerId) return;
  state.timerId = setInterval(() => {
    if (!state.timerRunning) return;
    if (state.timerEndsAt == null) armWideTimerDeadline();
    syncWideTimerLeftFromDeadline();
    updateMiniTimerOverlay();
    if (state.page === 'timer') renderTimerPage();
    if (state.page === 'plan') renderPlan();
    if (state.timerLeft <= 0) finishWideTimer(true);
  }, 1000);
}

function finishWideTimer(autoFinished = false) {
  if (state.timerId) {
    clearInterval(state.timerId);
    state.timerId = null;
  }
  state.timerEndsAt = null;
  const planIdx = state.timerPlanIdx;
  const leftAtFinish = Math.max(0, Number(state.timerLeft) || 0);
  const earlyExit = !autoFinished && leftAtFinish > 0;
  const spentMins = Math.max(1, Math.round((state.timerTotal - state.timerLeft) / 60));
  if (Number.isFinite(Number(planIdx)) && Number(planIdx) >= 0) {
    recordPlanTaskCompleted(Number(planIdx), spentMins);
  }
  const hist = getHistoryList();
  const intensityLabel = autoFinished ? 'Completed' : (earlyExit ? 'Completed early' : 'Completed');
  hist.unshift({
    task: state.timerTask || 'Focus task',
    minutes: spentMins,
    date: new Date().toISOString(),
    intensity: intensityLabel,
    cls: 'sii-p',
  });
  if (hist.length > 100) hist.pop();
  store.set('sf_history', hist);
  stopSoundPlayback();
  hideMiniTimerOverlay();
  stopTimeBlindspotReminder();
  state.timerStarted = false;
  state.timerPlanIdx = -1;
  state.timerRunning = false;
  const nextSecs = getDefaultFocusSeconds();
  state.timerTotal = nextSecs;
  state.timerLeft = nextSecs;
  state.planInlineEditIdx = null;
  navTo(autoFinished ? 'history' : 'plan');
}

function renderTimerPage() {
  const page = $('#page-timer');
  if (!page) return;
  const swmVideos = state.swmVideos.length ? state.swmVideos : getCachedSwmVideos();
  const swmRows = swmVideos;
  if (state.swmListSelectedIdx != null && (state.swmListSelectedIdx < 0 || state.swmListSelectedIdx >= swmRows.length)) {
    state.swmListSelectedIdx = null;
  }
  const liveDot = (txt) => String(txt || '').toUpperCase() === 'LIVE';
  let swmListHtml = '';
  if (!state.swmLoading && !state.swmError && swmRows.length) {
    swmListHtml = swmRows.map((v, rowIdx) => {
      const live = liveDot(v.duration);
      const picked = state.swmListSelectedIdx === rowIdx;
      return `
      <div class="vid ${picked ? 'vp' : 'vi'}" data-swm-idx="${rowIdx}" data-url="${escapeHTML(v.url)}" role="button" tabindex="0">
        <img class="vthumb" src="${escapeHTML(v.thumbnail || '')}" alt="" style="width:46px;height:30px;object-fit:cover;background:linear-gradient(135deg,#C0A8E0,#9070C0);" />
        <div style="flex:1;min-width:0;">
          <div class="vtt">${escapeHTML(v.title || 'Untitled video')}</div>
          <div class="vdd${live ? ' vlive' : ''}">${escapeHTML(v.duration || 'Unknown duration')}</div>
        </div>
        <svg class="ic" width="11" height="11" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" x2="21" y1="14" y2="3"/></svg>
      </div>`;
    }).join('');
  }
  const ready = !state.timerRunning && state.timerLeft === state.timerTotal;
  const statusText = ready ? 'Ready to focus' : (state.timerRunning ? 'Focusing' : 'Focus paused');
  const soundTiles = state.soundLibrary.slice(0, 6);
  const soundPlaceholders = Array.from({ length: Math.max(0, 6 - soundTiles.length) });
  const canStart = state.timerLeft > 0;

  page.innerHTML = `
    <div class="timer-shell">
      <div class="timer-left">
        <button type="button" class="t-exit" id="wide-timer-back" style="background:transparent;border:none;">
          <svg class="ic" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85"><path d="M19 12H5M12 5l-7 7 7 7"/></svg>
          Back to plan
        </button>
        <div class="t-status">${statusText}</div>
        <div class="t-task-name">${escapeHTML(state.timerTask)} · ${Math.round(state.timerTotal / 60)} min</div>
        <div class="t-digits">${formatTimerClock(state.timerLeft)}</div>
        <div class="t-ctrls">
          <button type="button" class="t-pause" id="wide-timer-toggle" aria-label="${state.timerRunning ? 'Pause' : 'Start'}" ${!canStart ? 'disabled' : ''} style="${!canStart ? 'opacity:.45;cursor:not-allowed;' : ''}">
            ${state.timerRunning
              ? '<svg class="t-ctrl-glyph" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="5" width="3" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="3" height="14" rx="1" fill="currentColor"/></svg>'
              : '<svg class="t-ctrl-glyph" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><polygon points="8 5 19 12 8 19 8 5" fill="currentColor"/></svg>'}
          </button>
          <button type="button" class="t-finish" id="wide-timer-stop">Finish</button>
      </div>
    </div>

      <div class="timer-right">
        <div class="tr-title">Focus environment</div>
        <div class="tr-card">
          <div class="vid-hdr" style="margin-bottom:10px;">
            <div class="tr-lbl" style="margin-bottom:0">Background sounds</div>
            <button class="vpill vpill-l" id="wide-sound-edit">${state.timerSoundEdit ? 'Finish' : 'Edit'}</button>
          </div>
          <div class="snd-grid">
            ${soundTiles.map((sound) => {
              const active = sound.id === state.sound;
              const playing = active && Boolean((state.soundAudio && !state.soundAudio.paused) || state.soundPlaying);
              const canShowRemove = state.timerSoundEdit;
              const cardCategory = String(sound.categoryLabel || 'Ambient sound').split('/')[0];
              const iconSvg = active
                ? (playing
                  ? `<svg class="ic" width="13" height="13" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"></rect><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"></rect></svg>`
                  : `<svg class="ic" width="13" height="13" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><polygon points="7 5 19 12 7 19 7 5" fill="currentColor" stroke="none"></polygon></svg>`)
                : `<svg class="ic" width="13" height="13" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>`;
              return `<button class="snd ${active ? 'son' : 'soff'}" data-sound-id="${escapeHTML(sound.id)}">
                ${iconSvg}
                <span class="sf-snd-cat">${escapeHTML(cardCategory)}</span>
                <span class="sf-snd-title" title="${escapeHTML(sound.name)}">${escapeHTML(shortSoundCardName(sound.name))}</span>
                ${canShowRemove ? `<span data-remove-sound-id="${escapeHTML(sound.id)}" style="position:absolute;top:-7px;left:-7px;width:16px;height:16px;border-radius:999px;background:#D94A4A;color:#fff;font-size:12px;line-height:16px;text-align:center;">−</span>` : ''}
              </button>`;
            }).join('')}
            ${soundPlaceholders.map(() => `
              <button class="snd sempty" type="button" data-open-sound-search="1">
                <svg class="ic" width="13" height="13" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><path d="M12 5v14M5 12h14"/></svg>
                Add
              </button>
            `).join('')}
        </div>
        <div class="snd-vol-row">
          <span class="snd-vol-lbl">Volume</span>
          <input type="range" id="wide-sound-volume" class="snd-vol-range" min="0" max="100" step="1"
            value="${Math.round(readSoundVolume() * 100)}"
            aria-label="Background sound volume" />
          <span class="snd-vol-pct" id="wide-sound-volume-pct">${Math.round(readSoundVolume() * 100)}%</span>
        </div>
      </div>
        <div class="tr-card">
          <div class="vid-hdr">
            <div class="tr-lbl" style="margin-bottom:0">STUDY WITH ME</div>
            <div class="vid-btns">
              <button class="vpill vpill-l" id="wide-swm-random">Shuffle</button>
              <button class="vpill vpill-l" id="wide-swm-more">More</button>
    </div>
      </div>
          <div id="wide-swm-list">
            ${state.swmLoading ? '<div class="vdd" style="padding:10px 4px;">Loading videos...</div>' : ''}
            ${!state.swmLoading && state.swmError ? `<div class="vdd" style="padding:10px 4px;color:rgba(255,190,190,0.9);">${escapeHTML(state.swmError)}</div>` : ''}
            ${!state.swmLoading && !state.swmError && swmListHtml}
            ${!state.swmLoading && !state.swmError && !swmRows.length ? '<div class="vdd" style="padding:10px 4px;">No videos yet</div>' : ''}
      </div>
    </div>
      </div>
    </div>
  `;

  $('#wide-timer-back', page)?.addEventListener('click', () => navTo('plan'));
  $('#wide-timer-toggle', page)?.addEventListener('click', () => {
    if (!canStart) return;
    if (state.timerRunning) {
      state.timerRunning = false;
      disarmWideTimerDeadlinePreserveLeft();
      updateMiniTimerOverlay();
      renderTimerPage();
      return;
    }
    const firstStart = !state.timerStarted;
    state.timerRunning = true;
    state.timerStarted = true;
    armWideTimerDeadline();
    if (firstStart) showMiniTimerOverlay();
    else updateMiniTimerOverlay();
    ensureWideTimerTicking();
    startTimeBlindspotReminderIfNeeded();
    renderTimerPage();
  });
  $('#wide-sound-edit', page)?.addEventListener('click', () => {
    state.timerSoundEdit = !state.timerSoundEdit;
    renderTimerPage();
  });
  const wideVol = $('#wide-sound-volume', page);
  const wideVolPct = $('#wide-sound-volume-pct', page);
  wideVol?.addEventListener('input', (e) => {
    const pct = Number(e.target?.value);
    const v = Math.min(1, Math.max(0, (Number.isFinite(pct) ? pct : Math.round(readSoundVolume() * 100)) / 100));
    persistSoundVolume(v);
    if (state.soundAudio) state.soundAudio.volume = v;
    if (wideVolPct) wideVolPct.textContent = `${Math.round(v * 100)}%`;
    updateMiniTimerOverlay();
  });
  $('#wide-timer-stop', page)?.addEventListener('click', () => finishWideTimer(false));
  const openSoundSearchDialog = () => {
    if (state.timerSoundEdit) {
      state.timerSoundEdit = false;
    }
    openSoundLibraryDialog();
  };
  $$('[data-open-sound-search]', page).forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openSoundSearchDialog();
    });
  });
  $('.snd-grid', page)?.addEventListener('click', (e) => {
    const addBtn = e.target.closest('[data-open-sound-search]');
    if (addBtn) {
      openSoundSearchDialog();
      return;
    }
    const removeBtn = e.target.closest('[data-remove-sound-id]');
    if (removeBtn && state.timerSoundEdit) {
      const removeId = removeBtn.getAttribute('data-remove-sound-id');
      const nextList = state.soundLibrary.filter((s) => s.id !== removeId);
      if (removeId && removeId === state.sound) {
        stopSoundPlayback();
        state.sound = '';
        state.soundPlaying = false;
      }
      saveSoundLibrary(nextList);
      if (!state.soundLibrary.some((s) => s.id === state.sound)) {
        state.sound = '';
        state.soundPlaying = false;
      }
      renderTimerPage();
      return;
    }
    if (state.timerSoundEdit) return;
    const btn = e.target.closest('[data-sound-id]');
    if (!btn) return;
    const soundId = btn.getAttribute('data-sound-id') || state.sound;
    toggleSelectedSoundPlayback(soundId);
    renderTimerPage();
  });
  $('#wide-swm-random', page)?.addEventListener('click', () => {
    const randomBtn = $('#wide-swm-random', page);
    if (randomBtn) {
      randomBtn.classList.remove('vpill-l');
      randomBtn.classList.add('vpill-d');
      setTimeout(() => {
        randomBtn.classList.remove('vpill-d');
        randomBtn.classList.add('vpill-l');
      }, 280);
    }
    if (!swmVideos.length) return;
    const pick = swmVideos[Math.floor(Math.random() * swmVideos.length)];
    const idxInList = swmRows.findIndex((x) => x.url === pick.url);
    state.swmListSelectedIdx = idxInList >= 0 ? idxInList : null;
    renderTimerPage();
    if (pick?.url) window.sf?.openExternal?.(pick.url);
  });
  $('#wide-swm-more', page)?.addEventListener('click', () => window.sf?.openExternal?.(SWM_SEARCH_URL));
  $('#wide-swm-list', page)?.addEventListener('click', (e) => {
    const row = e.target.closest('.vid[data-url]');
    if (!row) return;
    const idxRaw = row.getAttribute('data-swm-idx');
    if (idxRaw != null && idxRaw !== '') {
      const idx = Number(idxRaw);
      if (Number.isFinite(idx)) state.swmListSelectedIdx = idx;
    }
    renderTimerPage();
    const url = row.getAttribute('data-url');
    if (url) window.sf?.openExternal?.(url);
  });

}

function renderPlan() {
  const page = $('#page-plan');
  if (!page) return;
  applyNewCalendarDayIfNeeded();
  const latest = store.get(PLAN_KEY);
  const savedInput = store.get(PLAN_INPUT_KEY, {});
  if (savedInput && typeof savedInput === 'object') {
    if (Object.prototype.hasOwnProperty.call(savedInput, 'tasks')) {
      state.planInput.tasks = String(savedInput.tasks || '');
    }
    if (Object.prototype.hasOwnProperty.call(savedInput, 'timeSlots')) {
      state.planInput.timeSlots = String(savedInput.timeSlots || '');
    }
    if (savedInput.energy) state.energy = savedInput.energy;
  }
  updateSidebarEnergyBar();
  updateSidebarEnergyVisibility();
  state.planLocked = false;
  const hasArrangedPlan = Boolean(normalizePlan(latest).length);
  page.innerHTML = `
    <div class="plan-split">
      <aside class="plan-inputs">
        <div class="plan-intro-title">What would you like to do today?</div>
        <div class="plan-intro-sub">List your tasks in any order. AI will build an ADHD-friendly plan.</div>
        <div class="pi-group">
          <div class="pi-label">Task list</div>
          <textarea id="plan-tasks" class="pi-textarea" placeholder="English homework, reply to emails, buy groceries, exercise for 30 minutes…">${escapeHTML(state.planInput.tasks)}</textarea>
          <div class="pi-hint">Mention any priorities. Times are optional.</div>
    </div>
        <div class="pi-group">
          <div class="pi-label">Available time</div>
          <input id="plan-time" class="pi-input" placeholder="For example: 3 hours this morning and 2 this afternoon…" value="${escapeHTML(state.planInput.timeSlots)}">
        </div>
        <div class="pi-group">
          <div class="pi-label">Energy level</div>
          <div class="pi-energy">
            ${[['low','Low','Tired'],['mid','Medium','Steady'],['high','High','Energized']].map(([k,t,s]) => {
              const on = state.energy === k;
              return `<button class="pe-btn ${on ? 'on' : ''}" data-energy="${k}">
                <div class="pe-lbl ${on ? 'on' : ''}">${t}</div>
                <div class="pe-sub ${on ? 'on' : ''}">${s}</div>
              </button>`;
            }).join('')}
          </div>
        </div>
        <button id="plan-go" class="plan-go-btn">Plan my day →</button>
      </aside>
      <section class="plan-result" id="plan-result"></section>
    </div>`;

  const applyEnergyButtonState = () => {
    $$('.pe-btn', page).forEach((node) => {
      const on = node.dataset.energy === state.energy;
      node.classList.toggle('on', on);
      const lbl = $('.pe-lbl', node);
      const sub = $('.pe-sub', node);
      if (lbl) lbl.classList.toggle('on', on);
      if (sub) sub.classList.toggle('on', on);
    });
  };
  $$('.pe-btn', page).forEach(btn => btn.addEventListener('click', () => {
    state.energy = btn.dataset.energy;
    store.set(PLAN_INPUT_KEY, {
      tasks: ($('#plan-tasks', page)?.value || '').trim(),
      timeSlots: ($('#plan-time', page)?.value || '').trim(),
      energy: state.energy,
    });
    applyEnergyButtonState();
  }));
  $('#plan-tasks', page)?.addEventListener('input', () => {
    state.planInput.tasks = ($('#plan-tasks', page)?.value || '');
    store.set(PLAN_INPUT_KEY, {
      tasks: state.planInput.tasks,
      timeSlots: ($('#plan-time', page)?.value || state.planInput.timeSlots || ''),
      energy: state.energy,
    });
  });
  $('#plan-time', page)?.addEventListener('input', () => {
    state.planInput.timeSlots = ($('#plan-time', page)?.value || '');
    store.set(PLAN_INPUT_KEY, {
      tasks: ($('#plan-tasks', page)?.value || state.planInput.tasks || ''),
      timeSlots: state.planInput.timeSlots,
      energy: state.energy,
    });
  });
  $('#plan-go', page)?.addEventListener('click', generatePlan);
  renderPlanResult(latest, { animate: Boolean(state.planResultAnimate) });
  if (hasArrangedPlan) {
    requestAnimationFrame(() => {
      const pr = $('#plan-result', page);
      if (pr) pr.scrollTop = 0;
    });
  }
  state.planResultAnimate = false;
}

function renderPlanResult(result, options = {}) {
  const root = $('#plan-result');
  if (!root) return;
  planResultEventsAbort?.abort();
  planResultEventsAbort = new AbortController();
  const ev = { signal: planResultEventsAbort.signal };
  const preserveScroll = Boolean(options.preserveScroll);
  const savedScrollTop = preserveScroll ? root.scrollTop : null;
  if (!result || !normalizePlan(result).length) {
    root.innerHTML = `
      <div class="plan-result-empty">
        <div class="pre-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="rgba(26,20,16,0.3)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
          </svg>
        </div>
        <div class="pre-title">Add your tasks to see<br>AI your plan here.</div>
      </div>`;
    return;
  }
  const tasks = normalizePlan(result);
  const planDoneMap = readPlanCompletionMap();
  const timeline = normalizeTimeline(result, tasks);
  const hasActiveTimer = hasActiveTimerSession();
  if (hasActiveTimer) state.planInlineEditIdx = null;
  const isBatchDel = Boolean(state.planBatchDeleteMode);
  root.innerHTML = `
    <div class="pr-timeline">
      <div class="pr-tl-lbl">Plan breakdown</div>
      <div class="pr-tl-bar">
        ${timeline.map((item) => {
          const cls = item.type === 'rest' ? 'prtl-rest' : (item.type === 'light' ? 'prtl-light' : 'prtl-focus');
          return `<div class="pr-tl-block ${cls}" style="width:${item.pct}%"></div>`;
        }).join('')}
    </div>
      <div class="pr-tl-legend">
        <div class="pr-tll"><span class="pr-tld prtl-focus"></span>Focus</div>
        <div class="pr-tll"><span class="pr-tld prtl-rest"></span>Break</div>
        <div class="pr-tll"><span class="pr-tld prtl-light"></span>Light task</div>
        </div>
        </div>
    <div class="pr-tasks">
      ${getPlanTaskDisplayOrder(tasks, planDoneMap).map(({ task: t, idx }) => {
        const [tag, energy, cls, energyBadge] = energyLabel(t);
        const completion = planDoneMap[idx];
        const taskDone = cls !== 'prc-rest' && Boolean(completion);
        const isInlineEdit = !isBatchDel && !hasActiveTimer && state.planInlineEditIdx === idx && !taskDone;
        const inlineDelIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`;
        const slotLine = formatPlanTimeRangeLabel(t);
        const slotHtml = slotLine ? `<div class="prc-slot">${escapeHTML(slotLine)}</div>` : '';
        if (cls === 'prc-rest') {
          const batchCb = isBatchDel
            ? `<label class="prc-batch-label"><input type="checkbox" class="pr-batch-cb" data-batch-idx="${idx}" aria-label="Select for deletion"></label>`
            : '';
          if (isInlineEdit) {
            return `<div class="prc-rest prc-card-editing" data-task-row="${idx}" data-task-type="${escapeHTML(t.type || 'rest')}" data-task-energy="${escapeHTML(t.energy || '')}" data-task-reason="${escapeHTML(t.reason || '')}">
            <button type="button" class="prc-inline-del-btn" data-inline-del-idx="${idx}" title="Delete task">${inlineDelIcon}</button>
            ${batchCb}
            <div class="prc-rest-edit-stack">
              <input class="prc-inline-input prc-inline-name" type="text" value="${escapeHTML(t.name)}" placeholder="Break notes" autocomplete="off">
              <div class="prc-inline-duration">
                <span class="prc-inline-dur-lbl">Duration (minutes)</span>
                <input class="prc-inline-input prc-inline-mins" type="number" min="1" step="1" value="${Number(t.duration) || 10}">
      </div>
              <div class="prc-inline-actions">
                <button type="button" class="prc-inline-cancel" data-inline-cancel>Cancel</button>
                <button type="button" class="prc-inline-save" data-inline-save-idx="${idx}">Save</button>
        </div>
        </div>
          </div>`;
          }
          return `<div class="prc-rest${isBatchDel ? ' prc-rest-batch' : ''}" data-task-row="${idx}">
            ${batchCb}
            <div class="prc-rest-left"><div class="rest-icon-wrap"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(26,20,16,0.4)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/></svg></div><div><div class="prc-rest-name">${escapeHTML(t.name)}</div>${slotHtml}<div class="prc-rest-reason">${escapeHTML(t.reason || 'Take a short break to recharge.')}</div></div></div>
            <div class="prc-rest-actions">
              <div class="prc-rest-dur">${t.duration} min</div>
              ${!isBatchDel ? `<button type="button" class="prc-card-edit-btn" data-edit-idx="${idx}" ${hasActiveTimer ? 'disabled' : ''}>Edit</button>` : ''}
      </div>
          </div>`;
        }
        const batchCb = isBatchDel
          ? `<label class="prc-batch-label"><input type="checkbox" class="pr-batch-cb" data-batch-idx="${idx}" aria-label="Select for deletion"></label>`
          : '';
        const isCurrent = !taskDone && hasActiveTimer && Number(state.timerPlanIdx) === idx;
        const isLocked = !taskDone && hasActiveTimer && !isCurrent;
        const cardStateClass = taskDone ? 'prc-done' : (isCurrent ? 'prc-current' : (isLocked ? 'prc-locked' : ''));
        let buttonText = 'Start focus →';
        let buttonClass = 'enter-btn';
        if (taskDone) {
          buttonText = 'Done';
          buttonClass = 'enter-btn enter-btn-done';
        } else if (isCurrent) {
          buttonText = 'Focusing';
          buttonClass = 'enter-btn enter-btn-live';
        } else if (isLocked) {
          buttonClass = 'enter-btn enter-btn-lock';
        }
        let timerInfo;
        if (taskDone) {
          const actualMins = completion.minutes;
          const showMins = (actualMins != null && Number.isFinite(actualMins) && actualMins > 0)
            ? Math.round(actualMins)
            : Math.max(1, Math.round(Number(t.duration) || 1));
          timerInfo = `<div class="prc-time-stack">${slotHtml}<div class="prc-done-at">${showMins} min</div></div>`;
        } else if (isCurrent) {
          timerInfo = `<div class="prc-time-stack">${slotHtml}<div class="prc-live-info">left ${formatTimerClock(state.timerLeft)} · ${state.timerRunning ? 'In progress' : 'Paused'}</div></div>`;
        } else {
          timerInfo = `<div class="prc-time-stack">${slotHtml}<div class="prc-dur">${t.duration} min</div></div>`;
        }
        if (isInlineEdit) {
          return `<article class="${cls} ${cardStateClass} prc-card-editing${isBatchDel ? ' prc-card-batch' : ''}" data-task-row="${idx}" data-task-type="${escapeHTML(t.type || 'focus')}" data-task-energy="${escapeHTML(t.energy || '')}" data-task-reason="${escapeHTML(t.reason || '')}">
          <button type="button" class="prc-inline-del-btn" data-inline-del-idx="${idx}" title="Delete task">${inlineDelIcon}</button>
          <div class="prc-head prc-head-with-batch">
            <div class="prc-head-start">
              ${batchCb}
              <div class="prc-tags"><span class="tag ${t.type === 'light' ? 'tag-light' : 'tag-deep'}">${tag}</span><span class="tag tag-energy">${energyBadge}</span></div>
    </div>
            <div class="prc-index">Task  ${t.index || (idx + 1)}  </div>
          </div>
          <input class="prc-inline-input prc-inline-name" type="text" value="${escapeHTML(t.name)}" placeholder="Task name" autocomplete="off">
          <div class="prc-energy"><span class="prc-edot"></span><span class="prc-elbl">${energy}</span></div>
          <div class="prc-reason">${escapeHTML(t.reason || 'AI Ordered for you')}</div>
          <div class="prc-foot prc-foot-inline">
            <div class="prc-inline-duration">
              <span class="prc-inline-dur-lbl">Duration (minutes)</span>
              <input class="prc-inline-input prc-inline-mins" type="number" min="1" step="1" value="${Number(t.duration) || 25}">
            </div>
            <div class="prc-inline-actions">
              <button type="button" class="prc-inline-cancel" data-inline-cancel>Cancel</button>
              <button type="button" class="prc-inline-save" data-inline-save-idx="${idx}">Save</button>
            </div>
          </div>
        </article>`;
        }
        return `<article class="${cls} ${cardStateClass}${isBatchDel ? ' prc-card-batch' : ''}" data-task-row="${idx}" data-task-type="${escapeHTML(t.type || 'focus')}" data-task-energy="${escapeHTML(t.energy || '')}" data-task-reason="${escapeHTML(t.reason || '')}">
          <div class="prc-head prc-head-with-batch">
            <div class="prc-head-start">
              ${batchCb}
              <div class="prc-tags"><span class="tag ${t.type === 'light' ? 'tag-light' : 'tag-deep'}">${tag}</span><span class="tag tag-energy">${energyBadge}</span></div>
            </div>
            <div class="prc-index">Task  ${t.index || (idx + 1)}  </div>
          </div>
          <div class="prc-name">${escapeHTML(t.name)}</div>
          <div class="prc-energy"><span class="prc-edot"></span><span class="prc-elbl">${energy}</span></div>
          <div class="prc-reason">${escapeHTML(t.reason || 'AI Ordered for you')}</div>
          <div class="prc-foot">
            ${timerInfo}
            <div style="display:flex;align-items:center;gap:8px;">
              ${(!isBatchDel && !isLocked && !taskDone) ? `<button type="button" class="prc-card-edit-btn" data-edit-idx="${idx}" ${hasActiveTimer ? 'disabled' : ''}>Edit</button>` : ''}
              ${!isBatchDel ? `<button type="button" class="${buttonClass}" data-enter-idx="${idx}" ${(isLocked || taskDone) ? 'disabled' : ''}>${buttonText}</button>` : ''}
        </div>
      </div>
        </article>`;
      }).join('')}
    </div>
    <div class="pr-logic">
      <div class="pr-logic-lbl">Why this order?</div>
      <div class="pr-logic-list">${formatPlanSummaryHtml(result.summary || '')}</div>
    </div>
    <div class="pr-bottom${isBatchDel ? ' pr-bottom-batch' : ''}">
      ${isBatchDel
    ? `<button type="button" class="prb-btn prb-danger" id="plan-batch-del-selected" ${hasActiveTimer ? 'disabled' : ''}>Delete selected</button><button type="button" class="prb-btn" id="plan-batch-exit" ${hasActiveTimer ? 'disabled' : ''}>Finish</button>`
    : `<button type="button" class="prb-btn" id="plan-batch-enter" ${hasActiveTimer ? 'disabled title="Finish your session before deleting tasks."' : ''}>Select tasks</button>`
}
      <button type="button" class="prb-btn prb-primary" id="plan-rerun">Replan</button>
    </div>`;

  $('#plan-batch-enter', root)?.addEventListener('click', () => {
    if (hasActiveTimerSession()) return;
    state.planInlineEditIdx = null;
    state.planBatchDeleteMode = true;
    renderPlanResult(store.get(PLAN_KEY), { preserveScroll: true });
  }, ev);
  $('#plan-batch-exit', root)?.addEventListener('click', () => {
    if (hasActiveTimerSession()) return;
    state.planBatchDeleteMode = false;
    state.planInlineEditIdx = null;
    renderPlanResult(store.get(PLAN_KEY), { preserveScroll: true });
  }, ev);
  $('#plan-batch-del-selected', root)?.addEventListener('click', () => {
    if (hasActiveTimerSession()) return;
    const checked = $$('.pr-batch-cb:checked', root);
    if (!checked.length) {
      alert('Select at least one task to delete.');
      return;
    }
    const idxSet = new Set(
      checked.map((cb) => Number(cb.getAttribute('data-batch-idx'))).filter((n) => Number.isFinite(n))
    );
    if (!idxSet.size) return;
    if (!confirm(`Delete the selected ${idxSet.size} tasks?`)) return;
    const base = normalizePlan(store.get(PLAN_KEY));
    const nextTasks = base.filter((_, i) => !idxSet.has(i));
    if (!nextTasks.length) {
      localStorage.removeItem(PLAN_KEY);
      clearPlanCompletions();
      state.planBatchDeleteMode = false;
      renderPlan();
      return;
    }
    reindexPlanCompletionsAfterRemoveIndices(Array.from(idxSet));
    const nextPlan = {
      ...result,
      timeline: [],
      tasks: nextTasks.map(serializePlanTaskForStore),
    };
    store.set(PLAN_KEY, nextPlan);
    renderPlanResult(nextPlan, { preserveScroll: true });
  }, ev);
  $('#plan-rerun', root)?.addEventListener('click', generatePlan, ev);
  root.addEventListener('click', (e) => {
    if (e.target.closest('.pr-batch-cb') || e.target.closest('.prc-batch-label')) return;
    if (e.target.closest('.prc-inline-input')) return;
    if (e.target.closest('[data-inline-cancel]')) {
      if (hasActiveTimerSession()) return;
      state.planInlineEditIdx = null;
      renderPlanResult(store.get(PLAN_KEY), { preserveScroll: true });
      return;
    }
    const saveBtn = e.target.closest('[data-inline-save-idx]');
    if (saveBtn && !state.planBatchDeleteMode) {
      if (hasActiveTimerSession()) return;
      const si = Number(saveBtn.getAttribute('data-inline-save-idx'));
      const row = $(`[data-task-row="${si}"]`, root);
      if (!row) return;
      const nameInp = $('.prc-inline-name', row);
      const minsInp = $('.prc-inline-mins', row);
      const nextName = String(nameInp?.value || '').trim();
      const nextDuration = Number(String(minsInp?.value || '').trim());
      if (!nextName) {
        alert('Enter a task name.');
        return;
      }
      if (!Number.isFinite(nextDuration) || nextDuration <= 0) {
        alert('Enter a valid duration in minutes.');
        return;
      }
      const base = normalizePlan(store.get(PLAN_KEY));
      const nextDur = Math.round(nextDuration);
      const nextTasks = base.map((t, i) => {
        if (i !== si) return t;
        let timeStart = t.timeStart || '';
        let timeEnd = t.timeEnd || '';
        if (timeStart) timeEnd = addMinutesClockHm(timeStart, nextDur);
        else if (timeEnd) timeStart = addMinutesClockHm(timeEnd, -nextDur);
        return { ...t, name: nextName, duration: nextDur, timeStart, timeEnd };
      });
      const nextPlan = {
        ...result,
        timeline: [],
        tasks: nextTasks.map(serializePlanTaskForStore),
      };
      store.set(PLAN_KEY, nextPlan);
      state.planInlineEditIdx = null;
      renderPlanResult(nextPlan, { preserveScroll: true });
      return;
    }
    const inlineDelBtn = e.target.closest('[data-inline-del-idx]');
    if (inlineDelBtn && !state.planBatchDeleteMode) {
      if (hasActiveTimerSession()) {
        alert('Finish your session before deleting a task.');
        return;
      }
      const delIdx = Number(inlineDelBtn.getAttribute('data-inline-del-idx'));
      if (!confirm('Delete this task?')) return;
      const base = normalizePlan(store.get(PLAN_KEY));
      const nextTasks = base.filter((_, i) => i !== delIdx);
      state.planInlineEditIdx = null;
      if (!nextTasks.length) {
        localStorage.removeItem(PLAN_KEY);
        clearPlanCompletions();
        renderPlan();
        return;
      }
      reindexPlanCompletionsAfterRemoveIndices([delIdx]);
      const nextPlan = {
        ...result,
        timeline: [],
        tasks: nextTasks.map(serializePlanTaskForStore),
      };
      store.set(PLAN_KEY, nextPlan);
      renderPlanResult(nextPlan, { preserveScroll: true });
      return;
    }
    const editBtn = e.target.closest('[data-edit-idx]');
    if (editBtn && !state.planBatchDeleteMode) {
      const editIdx = Number(editBtn.getAttribute('data-edit-idx'));
      const base = normalizePlan(store.get(PLAN_KEY));
      if (!base[editIdx]) return;
      if (readPlanCompletionMap()[editIdx]) return;
      if (hasActiveTimerSession()) {
        alert('Finish your session before editing tasks.');
        return;
      }
      state.planInlineEditIdx = editIdx;
      renderPlanResult(store.get(PLAN_KEY), { preserveScroll: true });
      return;
    }
    const btn = e.target.closest('[data-enter-idx]');
    if (!btn) return;
    const idx = Number(btn.getAttribute('data-enter-idx'));
    const task = tasks[idx];
    if (!task) return;
    if (readPlanCompletionMap()[idx]) return;
    if (hasActiveTimerSession() && Number(state.timerPlanIdx) !== idx) return;
    startWideTimer(task.name, task.duration, idx);
  }, ev);

  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const inline = e.target.closest('.prc-inline-name, .prc-inline-mins');
      if (!inline || !root.contains(inline)) return;
      e.preventDefault();
      if (hasActiveTimerSession()) return;
      state.planInlineEditIdx = null;
      renderPlanResult(store.get(PLAN_KEY), { preserveScroll: true });
      return;
    }
    if (e.key !== 'Enter') return;
    const inline = e.target.closest('.prc-inline-name, .prc-inline-mins');
    if (!inline || !root.contains(inline)) return;
    e.preventDefault();
    const row = inline.closest('[data-task-row]');
    const si = Number(row?.getAttribute('data-task-row'));
    if (!Number.isFinite(si)) return;
    $(`[data-inline-save-idx="${si}"]`, root)?.click();
  }, ev);

  if (typeof state.planInlineEditIdx === 'number') {
    requestAnimationFrame(() => {
      const inp = $(`[data-task-row="${state.planInlineEditIdx}"] .prc-inline-name`, root);
      inp?.focus();
      if (typeof inp?.select === 'function') inp.select();
    });
  }

  if (options?.animate) {
    root.classList.remove('plan-result-enter');
    void root.offsetWidth;
    root.classList.add('plan-result-enter');
    root.addEventListener('animationend', () => root.classList.remove('plan-result-enter'), { once: true, ...ev });
  } else if (preserveScroll && savedScrollTop != null) {
    requestAnimationFrame(() => {
      root.scrollTop = savedScrollTop;
    });
  }
}

async function generatePlan() {
  const tasks = $('#plan-tasks')?.value.trim() || state.planInput.tasks.trim();
  const timeSlots = $('#plan-time')?.value.trim() || state.planInput.timeSlots.trim();
  if (!tasks) return;
  const btn = $('#plan-go');
  if (btn) { btn.disabled = true; btn.textContent = 'Planning...'; }
  try {
    const apiKey = localStorage.getItem('sf_api_key') || '';
    if (!apiKey) {
      navTo('settings');
      alert('First enter your Anthropic API Key');
      return;
    }
    if (!window.sf?.scheduleToday) {
      alert('AI planning is unavailable here.');
      return;
    }
    const energyLabels = { low: 'Low (tired)', mid: 'Medium (steady)', high: 'High (energized)' };
    /** 不重复 system 里的 JSON 模板，避免与主进程提示词冲突导致模型输出坏 JSON */
    const notes = [
      getSchedulerSystemPrompt(),
      '',
      `用户自助设置的「排程助手」性格与原则见上；当前精力自评：${energyLabels[state.energy] ?? state.energy}`,
      '',
      '请严格遵守系统提示中的单一 JSON 结构；summary 建议覆盖：现状分析、多巴胺破冰、硬核攻坚、琐碎清理、防崩溃提醒。',
      '学习类任务宜拆成约 25 分钟专注块，块间可加短休息；任务须具体可执行；summary/理由中不要使用未转义的英文双引号。',
      '每项任务必须写出 startTime、endTime (24 小时制 HH:MM)，并按时间先后排列，使用户能一眼看出上午段与晚上段的安排。',
    ].join('\n');
    const result = await window.sf.scheduleToday({
      tasks,
      timeSlots: timeSlots || '比如：上午3小时，下午2小时…',
      notes,
      apiKey
    });
    if (result?.error) throw new Error(result.error);

    state.planInput = { tasks, timeSlots };
    store.set(PLAN_INPUT_KEY, { tasks, timeSlots, energy: state.energy });
    store.set(PLAN_ENERGY_COMMITTED_KEY, state.energy);
    clearPlanCompletions();
    store.set(PLAN_KEY, result);
    state.planBatchDeleteMode = false;
    state.planInlineEditIdx = null;
    state.planResultAnimate = true;
    renderPlan();
  } catch (e) {
    alert(`Planning failed: ${e.message}`);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Plan my day →';
    }
  }
}

function renderHistory() {
  const page = $('#page-history');
  if (!page) return;
  const list = getHistoryList();
  const sortOrder = state.historySort === 'asc' ? 'asc' : 'desc';
  const parseMinutes = (it) => Number(it?.minutes ?? it?.duration ?? 0);
  const parseDate = (it) => new Date(it?.date || it?.endAt || it?.completedAt || 0);
  const isValidDate = (d) => d instanceof Date && !Number.isNaN(d.getTime());
  const dayKeyOf = (dateLike) => {
    const d = dateLike instanceof Date ? dateLike : parseDate(dateLike);
    if (!isValidDate(d)) return '';
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString().slice(0, 10);
  };
  const today = new Date();
  const todayKey = dayKeyOf(today);
  const weekStart = new Date(today);
  weekStart.setHours(0, 0, 0, 0);
  const weekDay = weekStart.getDay(); // 0=Sun
  const offsetToMonday = weekDay === 0 ? 6 : (weekDay - 1);
  weekStart.setDate(weekStart.getDate() - offsetToMonday);
  const weekDays = Array.from({ length: 7 }, (_, idx) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + idx);
    return d;
  });
  const weekDayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const byWeekDayMinutes = Object.fromEntries(weekDays.map((d) => [dayKeyOf(d), 0]));
  list.forEach((it) => {
    const key = dayKeyOf(it);
    if (key && key in byWeekDayMinutes) byWeekDayMinutes[key] += Math.max(0, parseMinutes(it));
  });
  const maxDayMinutes = Math.max(...Object.values(byWeekDayMinutes), 0);
  const activeDayKey = String(state.historyDayKey || '');
  const weekRangeLabel = `${weekDays[0].getMonth() + 1}/${weekDays[0].getDate()} — ${weekDays[6].getMonth() + 1}/${weekDays[6].getDate()}`;
  const weekStartTs = weekDays[0].getTime();
  const weekEnd = new Date(weekDays[6]);
  weekEnd.setHours(23, 59, 59, 999);
  const weekEndTs = weekEnd.getTime();
  const isDoneItem = (it) => /Completed|完成/i.test(String(it?.intensity || ''));
  const isManualItem = (it) => {
    const s = String(it?.intensity || '');
    return /Stopped manually|Completed early|手动停止|提前完成/i.test(s);
  };
  const filteredList = list.filter((it) => {
    if (!activeDayKey) return true;
    return dayKeyOf(it) === activeDayKey;
  });
  const sortedList = [...filteredList].sort((a, b) => {
    const ta = parseDate(a).getTime();
    const tb = parseDate(b).getTime();
    const av = Number.isFinite(ta) ? ta : 0;
    const bv = Number.isFinite(tb) ? tb : 0;
    return sortOrder === 'desc' ? (bv - av) : (av - bv);
  });
  const sessions = sortedList;
  /** 本地是否已有真实历史 (非占位示例列表) */
  const hasSavedHistory = list.length > 0;
  const validItems = list.filter((it) => isValidDate(parseDate(it)) && parseMinutes(it) > 0);
  const weekItems = validItems.filter((it) => {
    const ts = parseDate(it).getTime();
    return ts >= weekStartTs && ts <= weekEndTs;
  });
  const weekTotalMinutes = weekItems.reduce((s, it) => s + parseMinutes(it), 0);
  const totalHours = (weekTotalMinutes / 60).toFixed(1);
  const completedWeekItems = weekItems.filter((it) => isDoneItem(it));
  const deepFocusCount = completedWeekItems.filter((it) => parseMinutes(it) >= 25).length;
  const efficiencyPct = weekItems.length ? Math.round((completedWeekItems.length / weekItems.length) * 100) : 0;

  const peakInsight = (() => {
    if (!validItems.length) {
      return {
        title: 'Focus Insight',
        text: 'Complete more sessions to discover your peak focus hours.',
      };
    }
    const hourBuckets = Array(24).fill(0);
    let totalMins = 0;
    validItems.forEach((it) => {
      const mins = parseMinutes(it);
      const h = parseDate(it).getHours();
      hourBuckets[h] += mins;
      totalMins += mins;
    });
    let bestStart = 0;
    let bestScore = -1;
    for (let h = 0; h < 24; h += 1) {
      const score = hourBuckets[h] + hourBuckets[(h + 1) % 24];
      if (score > bestScore) {
        bestScore = score;
        bestStart = h;
      }
    }
    const avg2h = totalMins / 12;
    const higherPct = Math.max(0, Math.round(((bestScore / Math.max(avg2h, 1)) - 1) * 100));
    const start = `${String(bestStart).padStart(2, '0')}:00`;
    const end = `${String((bestStart + 2) % 24).padStart(2, '0')}:00`;
    const title = bestStart >= 6 && bestStart < 12
      ? 'Morning Alchemist'
      : (bestStart >= 12 && bestStart < 18 ? 'Afternoon Engine' : 'Night Owl');
    return {
      title,
      text: `During  ${start}–${end}  your chance of focusing is above average by  ${higherPct}%。`,
    };
  })();

  const stabilityInsight = (() => {
    if (!validItems.length) {
      return { grade: 'B', quote: '"Complete a session to see your focus trends."' };
    }
    const today = new Date();
    const dayKeys = Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(today);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - idx);
      return d.toISOString().slice(0, 10);
    }).reverse();
    const byDay = Object.fromEntries(dayKeys.map((k) => [k, 0]));
    validItems.forEach((it) => {
      const d = parseDate(it);
      const key = new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString().slice(0, 10);
      if (key in byDay) byDay[key] += parseMinutes(it);
    });
    const vals = Object.values(byDay);
    const mean = vals.reduce((s, v) => s + v, 0) / Math.max(vals.length, 1);
    const variance = vals.reduce((s, v) => s + ((v - mean) ** 2), 0) / Math.max(vals.length, 1);
    const std = Math.sqrt(variance);
    const cv = mean > 0 ? std / mean : 1;
    let grade = 'B';
    if (mean >= 90 && cv < 0.35) grade = 'A+';
    else if (mean >= 70 && cv < 0.45) grade = 'A';
    else if (mean >= 45 && cv < 0.6) grade = 'B+';
    const quoteMap = {
      'A+': '"Your focus was especially consistent today."',
      'A': '"Your focus rhythm is steady. Keep this routine."',
      'B+': '"Your rhythm is getting steadier. Try a regular start time."',
      'B': '"Your focus varies. Try scheduling deep work at a consistent time."',
    };
    return { grade, quote: quoteMap[grade] || quoteMap.B };
  })();
  const fmtDuration = (mins) => {
    const n = Number(mins || 0);
    if (n >= 60) {
      const h = Math.floor(n / 60);
      const m = n % 60;
      return m ? `${h}h ${m}m` : `${h}h`;
    }
    return `${n}m`;
  };
  const histSessionTag = (task) => {
    const t = String(task || '');
    if (t.includes('PTE')) return 'Exam prep';
    if (t.includes('Database')) return 'Technical';
    return 'Study';
  };
  const classifyTaskType = (taskName = '') => {
    const text = String(taskName).toLowerCase();
    if (/pte|雅思|托福|听力|阅读|写作|口语|英语/.test(text)) return 'Language study';
    if (/sql|database|数据|分析|python|代码|编程|算法/.test(text)) return 'Technical study';
    if (/邮件|回信|整理|文档|行政|采购|买菜/.test(text)) return 'Admin';
    return 'General';
  };
  const formatRange = (start, end) => {
    const fmt = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
    return `${fmt(start)} - ${fmt(end)}`;
  };
  const buildReport = (period = 'week') => {
    const now = new Date();
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    if (period === 'month') {
      start.setDate(1);
    } else {
      const wd = start.getDay();
      const offset = wd === 0 ? 6 : wd - 1;
      start.setDate(start.getDate() - offset);
    }
    const end = new Date(now);
    const inRange = list.filter((it) => {
      const d = parseDate(it);
      return isValidDate(d) && d >= start && d <= end;
    });
    const totalMinutes = inRange.reduce((s, it) => s + parseMinutes(it), 0);
    const sessionsCount = inRange.length;
    const avgMinutes = sessionsCount ? Math.round(totalMinutes / sessionsCount) : 0;

    const typeBuckets = {};
    inRange.forEach((it) => {
      const t = classifyTaskType(it.task || '');
      typeBuckets[t] = (typeBuckets[t] || 0) + parseMinutes(it);
    });
    const topType = Object.entries(typeBuckets).sort((a, b) => b[1] - a[1])[0]?.[0] || 'No clear preference yet';

    const hourBuckets = Array(24).fill(0);
    inRange.forEach((it) => {
      const d = parseDate(it);
      if (!isValidDate(d)) return;
      hourBuckets[d.getHours()] += parseMinutes(it);
    });
    let bestHour = 0;
    let bestScore = -1;
    for (let h = 0; h < 24; h += 1) {
      const score = hourBuckets[h] + hourBuckets[(h + 1) % 24];
      if (score > bestScore) { bestScore = score; bestHour = h; }
    }
    const bestRange = `${String(bestHour).padStart(2, '0')}:00 - ${String((bestHour + 2) % 24).padStart(2, '0')}:00`;

    const manualStopBuckets = {};
    inRange.filter((it) => isManualItem(it)).forEach((it) => {
      const t = classifyTaskType(it.task || '');
      manualStopBuckets[t] = (manualStopBuckets[t] || 0) + 1;
    });
    const procrastinatedType = Object.entries(manualStopBuckets).sort((a, b) => b[1] - a[1])[0]?.[0] || 'No clear pattern yet';
    const suggestion = bestScore > 0
      ? `Schedule  ${topType}  first during  ${bestRange}， and split  ${procrastinatedType}  into 15-minute blocks.`
      : 'Start with one 25-minute session a day, then work up to two.';

    return {
      periodLabel: period === 'month' ? 'This month' : 'This week',
      rangeText: formatRange(start, end),
      totalMinutes,
      sessionsCount,
      avgMinutes,
      topType,
      bestRange,
      procrastinatedType,
      suggestion,
      records: inRange,
    };
  };
  const renderReportHtml = (r) => {
    const rows = r.records.map((it) => {
      const d = parseDate(it);
      const dt = isValidDate(d) ? d.toLocaleString('en-US') : String(it.date || '');
      return `<tr><td>${escapeHTML(dt)}</td><td>${escapeHTML(String(it.task || 'Untitled task'))}</td><td>${escapeHTML(classifyTaskType(it.task || ''))}</td><td>${parseMinutes(it)} min</td><td>${escapeHTML(String(it.intensity || ''))}</td></tr>`;
    }).join('');
    return `
<!DOCTYPE html>
<html lang="en-US">
<head><meta charset="UTF-8"><title>Shermay Focus Focus report</title>
<style>
body{font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Noto Sans SC',sans-serif;padding:28px;color:#1a1410;}
h1{font-size:26px;margin:0 0 6px;} h2{font-size:18px;margin:20px 0 10px;}
.meta{color:#5a4f45;margin-bottom:18px;} .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 16px;}
.card{border:1px solid #e9e2d9;border-radius:10px;padding:12px;margin-top:8px;}
table{width:100%;border-collapse:collapse;margin-top:8px;} th,td{border:1px solid #eee4d9;padding:8px;font-size:13px;text-align:left;}
th{background:#faf6f0;}
</style></head>
<body>
<h1>Shermay Focus Focus report</h1>
<div class="meta">Date range: ${escapeHTML(r.periodLabel)} (${escapeHTML(r.rangeText)})</div>
<div class="grid">
  <div>Total focus time: <strong>${(r.totalMinutes / 60).toFixed(1)} h</strong></div>
  <div>Sessions completed: <strong>${r.sessionsCount}</strong></div>
  <div>Average session length: <strong>${r.avgMinutes} min</strong></div>
  <div>Most productive task type: <strong>${escapeHTML(r.topType)}</strong></div>
  <div>Most frequent focus window: <strong>${escapeHTML(r.bestRange)}</strong></div>
</div>
<h2>${escapeHTML(r.periodLabel)}Session log</h2>
<table>
  <thead><tr><th>Time</th><th>Task</th><th>Type</th><th>Duration</th><th>Result</th></tr></thead>
  <tbody>${rows || '<tr><td colspan="5">No records yet</td></tr>'}</tbody>
</table>
<h2>AI Insights</h2>
<div class="card">Best time for deep work: <strong>${escapeHTML(r.bestRange)}</strong></div>
<div class="card">Tasks most often postponed: <strong>${escapeHTML(r.procrastinatedType)}</strong></div>
<div class="card">Next week: <strong>${escapeHTML(r.suggestion)}</strong></div>
</body></html>`.trim();
  };
  const exportReport = (period = 'week', format = 'html') => {
    const report = buildReport(period);
    const html = renderReportHtml(report);
    if (format === 'pdf') {
      const w = window.open('', '_blank');
      if (!w) {
        alert('Allow pop-ups to open the print window.');
        return;
      }
      w.document.open();
      w.document.write(html);
      w.document.close();
      w.focus();
      setTimeout(() => w.print(), 280);
      return;
    }
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Shermay-Focus-${report.periodLabel}-Focus report.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  };
  page.innerHTML = `
    <div class="hist-main">
      <div class="hist-top">
        <div>
          <div class="ht-eyebrow">Your Journey</div>
          <div class="ht-desc">Your focus activity over the past seven days.</div>
        </div>
        <button class="export-btn" id="export-report-btn">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>
          </svg>Export report
        </button>
      </div>
      <div class="stats-row">
        <div class="stat-card"><div class="stat-lbl">Focus time this week</div><div class="stat-big">${totalHours}h</div><div class="stat-change">Based on this week’s sessions</div><div class="stat-bar"><div class="stat-bf sfp" style="width:${Math.min(100, Math.max(8, Math.round((weekTotalMinutes / 600) * 100)))}%;"></div></div></div>
        <div class="stat-card"><div class="stat-lbl">Deep focus sessions</div><div class="stat-big">${deepFocusCount}</div><div class="stat-change">Completed sessions of  ≥ 25 min</div><div class="stat-bar"><div class="stat-bf sfo" style="width:${Math.min(100, Math.max(8, deepFocusCount * 14))}%;"></div></div></div>
        <div class="stat-card"><div class="stat-lbl">Completion rate</div><div class="stat-big">${efficiencyPct}%</div><div class="stat-change">Completed sessions / Sessions this week</div><div class="stat-bar"><div class="stat-bf sfg" style="width:${Math.min(100, Math.max(8, efficiencyPct))}%;"></div></div></div>
      </div>
      <div class="chart-row">
        <div class="chart-card">
          <div class="cc-hdr"><div class="cc-title">Weekly focus activity</div><div class="cc-date">${escapeHTML(weekRangeLabel)}</div></div>
          <div class="chart">${weekDays.map((d, i) => {
            const key = dayKeyOf(d);
            const mins = Number(byWeekDayMinutes[key] || 0);
            const isToday = key === todayKey;
            const isPast = d.getTime() < new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
            const h = mins > 0 ? (12 + Math.round((mins / Math.max(1, maxDayMinutes)) * 52)) : 10;
            const toneClass = isToday
              ? 'bar-today'
              : ((isPast && mins > 0) ? 'bar-has-data' : 'bar-other');
            const selectedClass = activeDayKey && activeDayKey === key ? 'bar-selected' : '';
            const tip = mins > 0 ? `Focus time:  ${mins}  min. Select to see sessions.` : 'No sessions on this day.';
            return `<div class="bw bw-clickable" data-day-key="${escapeHTML(key)}" data-day-clickable="1" title="${tip}"><div class="bar ${toneClass} ${selectedClass}" style="height:${h}px;"></div><div class="bl">${weekDayLabels[i]}</div></div>`;
          }).join('')}</div>
        </div>
        <div class="ins-stack">
          <div class="ins-card">
            <div class="ins-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="rgba(200,180,255,0.7)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2 20h20M6 20V10M12 20V4M18 20v-8"/>
              </svg>
            </div>
            <div class="ins-title">${escapeHTML(peakInsight.title)}</div>
            <div class="ins-text">${escapeHTML(peakInsight.text)}</div>
          </div>
          <div class="qual-card"><div class="qual-grade">${escapeHTML(stabilityInsight.grade)}</div><div class="qual-text">${escapeHTML(stabilityInsight.quote)}</div></div>
        </div>
      </div>
      <div class="sess-hdr"><div class="sess-title">Session history</div><div class="sess-filters"><button type="button" class="sfilt" id="history-sort-btn">${sortOrder === 'desc' ? 'Newest first' : 'Oldest first'}</button><button type="button" class="sfilt" id="history-clear-btn"${hasSavedHistory ? '' : ' disabled'} title="${hasSavedHistory ? 'Delete all saved focus sessions' : 'No saved sessions yet'}">Clear history</button></div></div>
      ${sessions.map((s) => `
        <div class="si">
          <div class="si-icon ${s.cls || 'sii-p'}">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="${s.cls === 'sii-b' ? '#184A6A' : (s.cls === 'sii-g' ? '#286045' : '#5B4E8C')}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
              ${s.cls === 'sii-b'
                ? '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>'
                : (s.cls === 'sii-g'
                  ? '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>'
                  : '<path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>')}
            </svg>
          </div>
          <div class="si-info">
            <div class="si-name">${escapeHTML(s.task)}</div>
            <div class="si-date">${escapeHTML(s.date || new Date().toLocaleString('en-US'))}</div>
            <div class="si-tags"><span class="si-tag">Focus</span><span class="si-tag">${escapeHTML(histSessionTag(s.task))}</span></div>
          </div>
          <div class="si-right">
            <div class="si-dur">${fmtDuration(s.minutes)}</div>
            <div class="si-int">${escapeHTML(s.intensity || 'Focus')}</div>
          </div>
        </div>
      `).join('')}
      ${(() => {
        if (sessions.length) return '<button type="button" class="view-all">View all sessions</button>';
        if (!list.length) return '<div class="view-all" style="cursor:default;">Completed sessions will appear here.</div>';
        if (activeDayKey) return '<div class="view-all" style="cursor:default;">No sessions on this day. Select the day again to see all sessions.</div>';
        return '<div class="view-all" style="cursor:default;">No matching sessions</div>';
      })()}
    </div>`;
  $('#export-report-btn', page)?.addEventListener('click', (e) => {
    e.stopPropagation();
    const period = window.confirm('Choose OK for this month or Cancel for this week.') ? 'month' : 'week';
    const format = window.confirm('Choose OK to print or save a PDF, or Cancel for HTML.') ? 'pdf' : 'html';
    exportReport(period, format);
  });
  $('#history-sort-btn', page)?.addEventListener('click', (e) => {
    e.stopPropagation();
    state.historySort = state.historySort === 'asc' ? 'desc' : 'asc';
    renderHistory();
  });
  $$('.bw[data-day-key]', page).forEach((node) => {
    node.addEventListener('click', (e) => {
      e.stopPropagation();
      if (node.getAttribute('data-day-clickable') !== '1') return;
      const key = String(node.getAttribute('data-day-key') || '');
      state.historyDayKey = state.historyDayKey === key ? '' : key;
      renderHistory();
    });
  });
  $('#history-clear-btn', page)?.addEventListener('click', (e) => {
    e.stopPropagation();
    const hist = getHistoryList();
    const n = Array.isArray(hist) ? hist.length : 0;
    if (!n) {
      alert('There is no history to clear.');
      return;
    }
    const ok = window.confirm(`Permanently delete ${n} focus sessions? This cannot be undone.`);
    if (!ok) return;
    store.set('sf_history', []);
    state.historyDayKey = '';
    renderHistory();
    alert('History cleared');
  });
}

function renderSettings() {
  const page = $('#page-settings');
  if (!page) return;
  const ytApiKey = String(localStorage.getItem(SWM_API_KEY_KEY) || '');
  const ytPlaylist = String(localStorage.getItem(SWM_PLAYLIST_KEY) || '');
  const freesoundApiKey = String(localStorage.getItem(FREESOUND_API_KEY_KEY) || '');
  const schedulerPromptSaved = String(localStorage.getItem(SCHEDULER_PROMPT_KEY) || '');
  const focusDurationDesc = formatFocusDurationDesc();
  const timeBlindspotEnabled = isTimeBlindspotReminderEnabled();
  page.innerHTML = `
    <div class="sets-main">
      <div class="sets-title">Settings</div>
      <div class="sets-grid">
        <div class="sg"><div class="sg-title">AI Settings</div>
          <div class="sr">
            <div class="sr-icon sio"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#C87030" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></div>
            <div class="sr-info"><div class="sr-name">Anthropic API Key</div><div class="sr-desc">${state.apiKey ? 'sk-ant-···Configured' : 'Not configured'}</div></div>
          </div>
          <input id="api-key" class="api-input" placeholder="sk-ant-..." value="${escapeHTML(state.apiKey)}">
          <button id="save-key" class="api-btn">Save key</button>
          <div class="sr" style="align-items:flex-start;margin-top:16px;">
            <div class="sr-icon sip"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#5B4E8C" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/></svg></div>
            <div class="sr-info" style="width:100%;">
              <div class="sr-name">Planner System Prompt</div>
              <div class="sr-desc" style="margin-bottom:8px;">Instructions for the planner. Leave blank to use the default.</div>
              <textarea id="scheduler-system-prompt" class="api-input" rows="10" placeholder="Use the default ADHD-friendly instructions…" style="min-height:140px;resize:vertical;line-height:1.55;font-family:'Noto Sans SC',sans-serif;">${escapeHTML(schedulerPromptSaved)}</textarea>
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
                <button type="button" id="save-scheduler-prompt" class="api-btn" style="margin-top:0;">Save instructions</button>
                <button type="button" id="reset-scheduler-prompt" class="api-btn api-btn-secondary" style="margin-top:0;">Restore default</button>
              </div>
            </div>
          </div>
        </div>
        <div class="sg"><div class="sg-title">Sound and video</div>
          <div class="sr" style="align-items:flex-start;">
            <div class="sr-icon sip"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#5B4E8C" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg></div>
            <div class="sr-info" style="width:100%;">
              <div class="sr-name">Sound library</div>
              <div class="sr-desc" style="margin-bottom:8px;">Search for sounds on Freesound</div>
              <input id="freesound-api-key-settings" class="api-input" placeholder="Freesound API Key" value="${escapeHTML(freesoundApiKey)}">
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
                <button id="save-freesound-key" class="api-btn" style="margin-top:0;">Save Key</button>
              </div>
            </div>
          </div>
          <div class="sr" style="align-items:flex-start;">
            <div class="sr-icon sir"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#8A1818" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M22.54 6.42a2.78 2.78 0 0 0-1.95-1.96C18.88 4 12 4 12 4s-6.88 0-8.59.46A2.78 2.78 0 0 0 1.46 6.42 29 29 0 0 0 1 12a29 29 0 0 0 .46 5.58 2.78 2.78 0 0 0 1.95 1.96C5.12 20 12 20 12 20s6.88 0 8.59-.46a2.78 2.78 0 0 0 1.95-1.96A29 29 0 0 0 23 12a29 29 0 0 0-.46-5.58z"/><polygon points="9.75 15.02 15.5 12 9.75 8.98 9.75 15.02" fill="#8A1818" stroke="none"/></svg></div>
            <div class="sr-info" style="width:100%;">
              <div class="sr-name">Study With Me source</div>
              <div class="sr-desc" style="margin-bottom:8px;">Connect a YouTube API key and playlist to see your videos.</div>
              <input id="youtube-api-key" class="api-input" placeholder="YouTube Data API Key" value="${escapeHTML(ytApiKey)}">
              <input id="youtube-playlist-link" class="api-input" style="margin-top:8px;" placeholder="https://www.youtube.com/playlist?list=..." value="${escapeHTML(ytPlaylist)}">
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
                <button id="save-youtube-binding" class="api-btn" style="margin-top:0;">Save connection</button>
              </div>
            </div>
          </div>
        </div>
        <div class="sg"><div class="sg-title">Focus mode</div>
          <div class="sr" id="focus-duration-row">
            <div class="sr-icon sio"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#C87030" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg></div>
            <div class="sr-info"><div class="sr-name">Focus duration</div><div class="sr-desc">${escapeHTML(focusDurationDesc)}</div></div><button class="sr-action-btn" id="focus-duration-btn">Settings</button>
          </div>
          <div class="sr">
            <div class="sr-icon sig"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#286045" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg></div>
            <div class="sr-info"><div class="sr-name">Time reminders</div><div class="sr-desc">Get a reminder every 30 minutes</div></div><button type="button" class="tog ${timeBlindspotEnabled ? 't-on' : 't-off'}" id="time-blindspot-toggle" style="border:none;"><div class="tok"></div></button>
          </div>
        </div>
        <div class="sg"><div class="sg-title">Appearance</div>
          <div class="sr"><div class="sr-icon sib"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#184A6A" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a10 10 0 0 1 0 20"/></svg></div><div class="sr-info"><div class="sr-name">Color theme</div><div class="sr-desc">Warm beige (current)</div></div><span class="chev">›</span></div>
          <div class="sr"><div class="sr-icon sig"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#286045" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 7 4 4 20 4 20 7"/><line x1="9" x2="15" y1="20" y2="20"/><line x1="12" x2="12" y1="4" y2="20"/></svg></div><div class="sr-info"><div class="sr-name">Font size</div><div class="sr-desc">Standard</div></div><span class="chev">›</span></div>
          <div class="sr"><div class="sr-icon sip"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#5B4E8C" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg></div><div class="sr-info"><div class="sr-name">Default window size</div><div class="sr-desc">Full window / Menu bar panel</div></div><span class="chev">›</span></div>
        </div>
      </div>
      <div class="ver-txt">Shermay v1.0.1 · Made for you</div>
    </div>`;
  $('#save-key', page)?.addEventListener('click', () => {
    const v = $('#api-key', page)?.value.trim() || '';
    localStorage.setItem('sf_api_key', v);
    state.apiKey = v;
  });
  $('#save-scheduler-prompt', page)?.addEventListener('click', () => {
    const raw = $('#scheduler-system-prompt', page)?.value ?? '';
    const v = String(raw).trim();
    if (!v) {
      try { localStorage.removeItem(SCHEDULER_PROMPT_KEY); } catch (_) {}
      showWideToast('Default instructions restored');
  } else {
      localStorage.setItem(SCHEDULER_PROMPT_KEY, v);
      showWideToast('Planner instructions saved');
    }
    renderSettings();
  });
  $('#reset-scheduler-prompt', page)?.addEventListener('click', () => {
    try { localStorage.removeItem(SCHEDULER_PROMPT_KEY); } catch (_) {}
    showWideToast('Custom instructions cleared. Using the default.');
    renderSettings();
  });
  $('#time-blindspot-toggle', page)?.addEventListener('click', () => {
    const next = !isTimeBlindspotReminderEnabled();
    localStorage.setItem(TIME_BLINDSPOT_KEY, next ? '1' : '0');
    onTimeBlindspotSettingChanged();
    renderSettings();
  });
  $('#save-youtube-binding', page)?.addEventListener('click', async () => {
    const key = ($('#youtube-api-key', page)?.value || '').trim();
    const playlist = ($('#youtube-playlist-link', page)?.value || '').trim();
    localStorage.setItem(SWM_API_KEY_KEY, key);
    localStorage.setItem(SWM_PLAYLIST_KEY, playlist);
    await loadSwmVideos(true);
    showWideToast(state.swmError ? 'Saved. The video list could not be refreshed.' : 'Study With Me Connection saved');
  });
  $('#save-freesound-key', page)?.addEventListener('click', () => {
    const freesoundKey = ($('#freesound-api-key-settings', page)?.value || '').trim();
    localStorage.setItem(FREESOUND_API_KEY_KEY, freesoundKey);
    showWideToast('Freesound Key Saved');
  });
  $('#focus-duration-btn', page)?.addEventListener('click', (e) => {
    e.stopPropagation();
    openSettingsDialog({
      title: 'Focus duration',
      subtitle: 'Set the default focus and break durations',
      confirmText: 'Save',
      fields: [
        { key: 'focus', label: 'Focus duration (minutes)', value: String(readPositiveInt(FOCUS_MIN_KEY, DEFAULT_FOCUS_MINUTES)), placeholder: 'e.g. 45', inputmode: 'numeric' },
        { key: 'rest', label: 'Break duration (minutes)', value: String(readPositiveInt(BREAK_MIN_KEY, DEFAULT_BREAK_MINUTES)), placeholder: 'e.g. 15', inputmode: 'numeric' },
      ],
      onConfirm: (values) => {
        const focusNext = Number(String(values.focus || '').trim());
        const restNext = Number(String(values.rest || '').trim());
        if (!Number.isFinite(focusNext) || !Number.isFinite(restNext) || focusNext <= 0 || restNext <= 0) {
          return 'Enter a valid duration in minutes.';
        }
        store.set(FOCUS_MIN_KEY, Math.round(focusNext));
        store.set(BREAK_MIN_KEY, Math.round(restNext));
        if (!state.timerStarted && !state.timerRunning) {
          const secs = Math.round(focusNext) * 60;
          state.timerTotal = secs;
          state.timerLeft = secs;
          if (!hasActiveTimerSession()) hideMiniTimerOverlay();
          else updateMiniTimerOverlay();
        }
        renderSettings();
        if (state.page === 'timer') renderTimerPage();
        return '';
      }
    });
  });
}

function render() {
  updateSidebarEnergyVisibility();
  if (state.page === 'plan') renderPlan();
  if (state.page === 'timer') {
    if (!state.timerId) {
      void hydrateWideTimerFromMainSnapshot().then(() => {
        if (state.page === 'timer') renderTimerPage();
      });
    } else {
      renderTimerPage();
    }
  }
  if (state.page === 'history') renderHistory();
  if (state.page === 'settings') renderSettings();
}

/**
 * 另一窗口 (如 Panel)修改了共享 localStorage 键时更新内存状态并刷新相关界面。
 * 注意：同源同机的 storage 事件不会在写入方窗口触发，仅在其他窗口触发。
 */
function applyWideSharedSettingsFromOtherWindow(key) {
  if (key === 'sf_api_key') {
    state.apiKey = localStorage.getItem('sf_api_key') || '';
  } else if (key === TIME_BLINDSPOT_KEY) {
    onTimeBlindspotSettingChanged();
  } else if (key === FOCUS_MIN_KEY || key === BREAK_MIN_KEY) {
    if (!state.timerStarted && !state.timerRunning) {
      const secs = readPositiveInt(FOCUS_MIN_KEY, DEFAULT_FOCUS_MINUTES) * 60;
      state.timerTotal = secs;
      state.timerLeft = secs;
      if (!hasActiveTimerSession()) hideMiniTimerOverlay();
      else updateMiniTimerOverlay();
    }
  } else if (key === SOUND_LIBRARY_KEY) {
    state.soundLibrary = readSoundLibrary();
    if (state.sound && !state.soundLibrary.some((s) => s.id === state.sound)) {
      stopSoundPlayback();
      state.sound = state.soundLibrary[0]?.id || '';
      state.soundPlaying = false;
    }
  } else if (key === SOUND_VOLUME_KEY) {
    applyStoredVolumeToPlayback();
    updateMiniTimerOverlay();
  } else if (key === SWM_VIDEOS_KEY || key === SWM_CACHED_AT_KEY) {
    state.swmVideos = getCachedSwmVideos();
  } else if (key === SWM_API_KEY_KEY || key === SWM_PLAYLIST_KEY) {
    void loadSwmVideos(true);
    if (state.page === 'timer') renderTimerPage();
    return;
  }

  if (state.page === 'settings') renderSettings();
  if (state.page === 'timer') renderTimerPage();
}

function bindEvents() {
  $('#closeBtn')?.addEventListener('click', () => window.sf?.closeWide?.());
  $('#minBtn')?.addEventListener('click', () => window.sf?.minimizeWide?.());
  $('#maxBtn')?.addEventListener('click', () => window.sf?.maximizeWide?.());
  $$('.sbi').forEach(btn => btn.addEventListener('click', () => navTo(btn.dataset.page)));
  window.sf?.onMiniAction?.((payload) => {
    const action = typeof payload === 'string' ? payload : payload?.action;
    if (action === 'set-sound-volume') {
      const raw = typeof payload === 'object' && payload ? Number(payload.volume) : NaN;
      if (Number.isFinite(raw)) {
        persistSoundVolume(Math.min(1, Math.max(0, raw)));
        applyStoredVolumeToPlayback();
        updateMiniTimerOverlay();
        if (state.page === 'timer') renderTimerPage();
      }
      return;
    }
    if (!hasActiveTimerSession()) return;
    if (action === 'finish') {
      finishWideTimer(false);
      return;
    }
    if (action === 'pause' || action === 'toggle') {
      if (state.timerRunning) {
        state.timerRunning = false;
        disarmWideTimerDeadlinePreserveLeft();
      } else {
        state.timerRunning = true;
        state.timerStarted = true;
        armWideTimerDeadline();
        ensureWideTimerTicking();
      }
      updateMiniTimerOverlay();
      if (state.page === 'timer') renderTimerPage();
      if (state.page === 'plan') renderPlan();
      return;
    }
    if (action === 'toggle-sound') {
      if (!state.sound) {
        showWideToast('Choose a background sound on the timer screen first.');
        return;
      }
      toggleSelectedSoundPlayback(state.sound);
      if (state.page === 'timer') renderTimerPage();
      return;
    }
  });
  window.sf?.onTimerSyncFromMain?.((snap) => {
    if (!applyWideTimerFromMainPayload(snap)) return;
    if (state.page === 'timer') renderTimerPage();
    if (state.page === 'plan') renderPlan();
  });
  window.sf?.onTimerExpired?.(() => {
    if (!hasActiveTimerSession()) return;
    if (state.timerLeft <= 0 || !state.timerRunning) {
      finishWideTimer(true);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (state.timerRunning && state.timerEndsAt != null) {
      syncWideTimerLeftFromDeadline();
      if (state.page === 'timer') renderTimerPage();
      if (state.page === 'plan') renderPlan();
    }
    if (!applyNewCalendarDayIfNeeded()) return;
    render();
  });
  window.addEventListener('focus', () => {
    if (state.page !== 'timer' || state.timerId) return;
    void hydrateWideTimerFromMainSnapshot().then(() => {
      if (state.page === 'timer') renderTimerPage();
    });
  });
  window.addEventListener('storage', (e) => {
    if (e.key === PLAN_COMPLETION_KEY || e.key === PLAN_KEY) {
      if (state.page === 'plan') renderPlan();
    }
    if (e.key && WIDE_SETTINGS_SYNC_KEYS.has(e.key)) {
      applyWideSharedSettingsFromOtherWindow(e.key);
    }
  });
}

function renderSidebarAvatar() {
  const btn = $('#sidebar-avatar-btn');
  const img = $('#sidebar-avatar-img');
  if (!btn || !img) return;
  const avatarData = String(localStorage.getItem(AVATAR_KEY) || '').trim();
  if (!avatarData) {
    img.removeAttribute('src');
    btn.classList.remove('has-avatar');
    btn.dataset.avatarTip = 'Choose a photo and adjust its size';
    btn.setAttribute('aria-label', 'Choose a profile photo, then adjust and save it');
    return;
  }
  img.src = avatarData;
  btn.classList.add('has-avatar');
  btn.dataset.avatarTip = 'Change profile photo';
  btn.setAttribute('aria-label', 'Change photo and adjust its size');
}

function loadImageForCrop(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('load'));
    im.src = src;
  });
}

function openAvatarCropDialog(dataUrl, onConfirm) {
  ensureSettingsDialogStyle();
  const FRAME = 280;
  const MAX_SIDE = 1600;

  const overlay = document.createElement('div');
  overlay.className = 'sf-dialog-overlay';
  overlay.innerHTML = `
    <div class="sf-dialog-card sf-avatar-crop-card" role="dialog" aria-modal="true" style="max-width:380px;">
      <div class="sf-dialog-title">Adjust profile photo</div>
      <div class="sf-dialog-sub">Drag to reposition, zoom to fit, then choose a size and select Done.</div>
      <div class="sf-avatar-crop-wrap">
        <div class="sf-avatar-crop-frame">
          <img class="sf-avatar-crop-img" alt="" draggable="false" />
        </div>
      </div>
      <div class="sf-avatar-crop-zoom">
        <button type="button" class="sf-avatar-zoom-btn" data-zoom-step="-1">Zoom out</button>
        <input type="range" class="sf-avatar-zoom-range sf-avatar-zoom" min="100" max="300" value="100" />
        <button type="button" class="sf-avatar-zoom-btn" data-zoom-step="1">Zoom in</button>
      </div>
      <div class="sf-avatar-out-row">
        <span>Image size (square)</span>
        <select data-avatar-out aria-label="Profile photo size">
          <option value="256">256 px</option>
          <option value="400" selected>400 px</option>
          <option value="512">512 px</option>
          <option value="768">768 px</option>
        </select>
      </div>
      <div class="sf-dialog-actions" style="margin-top:12px;">
        <button type="button" class="sf-dialog-btn cancel" data-avatar-cancel>Cancel</button>
        <button type="button" class="sf-dialog-btn confirm" data-avatar-ok disabled>Finish</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const frameEl = overlay.querySelector('.sf-avatar-crop-frame');
  const imgEl = overlay.querySelector('.sf-avatar-crop-img');
  const zoomRange = overlay.querySelector('.sf-avatar-zoom');
  const outSelect = overlay.querySelector('[data-avatar-out]');
  const okBtn = overlay.querySelector('[data-avatar-ok]');

  let imgRef = null;
  let nw = 0;
  let nh = 0;
  let baseScale = 1;
  let userZoom = 1;
  let panX = 0;
  let panY = 0;

  const getOut = () => {
    const n = Number(outSelect?.value);
    if (!Number.isFinite(n)) return 400;
    return Math.max(128, Math.min(1024, Math.round(n)));
  };

  const clampPan = () => {
    const iw = nw * baseScale * userZoom;
    const ih = nh * baseScale * userZoom;
    const maxX = Math.max(0, (iw - FRAME) / 2);
    const maxY = Math.max(0, (ih - FRAME) / 2);
    panX = Math.max(-maxX, Math.min(maxX, panX));
    panY = Math.max(-maxY, Math.min(maxY, panY));
  };

  const applyPreview = () => {
    clampPan();
    const iw = nw * baseScale * userZoom;
    const ih = nh * baseScale * userZoom;
    imgEl.style.width = `${iw}px`;
    imgEl.style.height = `${ih}px`;
    imgEl.style.left = `${FRAME / 2 + panX}px`;
    imgEl.style.top = `${FRAME / 2 + panY}px`;
    imgEl.style.marginLeft = `${-iw / 2}px`;
    imgEl.style.marginTop = `${-ih / 2}px`;
    zoomRange.value = String(Math.round(userZoom * 100));
  };

  const exportCropped = () => {
    if (!imgRef) return '';
    const OUT = getOut();
    const canvas = document.createElement('canvas');
    canvas.width = OUT;
    canvas.height = OUT;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, OUT, OUT);
    ctx.clip();
    ctx.scale(OUT / FRAME, OUT / FRAME);
    ctx.translate(FRAME / 2 + panX, FRAME / 2 + panY);
    ctx.scale(baseScale * userZoom, baseScale * userZoom);
    ctx.drawImage(imgRef, -nw / 2, -nh / 2);
    ctx.restore();
    return canvas.toDataURL('image/jpeg', 0.88);
  };

  const close = () => {
    document.removeEventListener('keydown', onKeyDown);
    overlay.remove();
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      close();
      onConfirm('');
    }
  };
  document.addEventListener('keydown', onKeyDown);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      close();
      onConfirm('');
    }
  });
  overlay.querySelector('[data-avatar-cancel]')?.addEventListener('click', () => {
    close();
    onConfirm('');
  });
  okBtn?.addEventListener('click', () => {
    if (okBtn.disabled) return;
    const out = exportCropped();
    close();
    onConfirm(out || '');
  });

  zoomRange.addEventListener('input', () => {
    userZoom = Math.max(1, Math.min(3, Number(zoomRange.value) / 100));
    applyPreview();
  });

  overlay.querySelectorAll('[data-zoom-step]').forEach((b) => {
    b.addEventListener('click', () => {
      const delta = Number(b.getAttribute('data-zoom-step')) * 0.08;
      userZoom = Math.max(1, Math.min(3, userZoom + delta));
      applyPreview();
    });
  });

  let drag = false;
  let lastX = 0;
  let lastY = 0;
  frameEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = true;
    frameEl.setPointerCapture(e.pointerId);
    lastX = e.clientX;
    lastY = e.clientY;
  });
  frameEl.addEventListener('pointermove', (e) => {
    if (!drag) return;
    panX += e.clientX - lastX;
    panY += e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    applyPreview();
  });
  const endDrag = () => { drag = false; };
  frameEl.addEventListener('pointerup', endDrag);
  frameEl.addEventListener('pointercancel', endDrag);
  frameEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    const d = e.deltaY > 0 ? -0.07 : 0.07;
    userZoom = Math.max(1, Math.min(3, userZoom + d));
    applyPreview();
  }, { passive: false });

  loadImageForCrop(dataUrl)
    .then((img) => {
      let im = img;
      nw = im.naturalWidth;
      nh = im.naturalHeight;
      if (Math.max(nw, nh) > MAX_SIDE) {
        const r = MAX_SIDE / Math.max(nw, nh);
        const tw = Math.round(nw * r);
        const th = Math.round(nh * r);
        const c = document.createElement('canvas');
        c.width = tw;
        c.height = th;
        c.getContext('2d').drawImage(im, 0, 0, tw, th);
        const downsized = c.toDataURL('image/jpeg', 0.92);
        return loadImageForCrop(downsized);
      }
      return im;
    })
    .then((im) => {
      imgRef = im;
      nw = im.naturalWidth;
      nh = im.naturalHeight;
      baseScale = Math.max(FRAME / nw, FRAME / nh);
      userZoom = 1;
      panX = 0;
      panY = 0;
      imgEl.src = im.src;
      applyPreview();
      if (okBtn) okBtn.disabled = false;
    })
    .catch(() => {
      alert('Could not load image');
      close();
      onConfirm('');
    });
}

function bindAvatarUploader() {
  const input = $('#sidebar-avatar-input');
  if (!input) return;
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (!file) return;
    if (!String(file.type || '').startsWith('image/')) {
      alert('Choose an image file.');
      input.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      openAvatarCropDialog(dataUrl, (croppedDataUrl) => {
        if (!croppedDataUrl) return;
        try {
          localStorage.setItem(AVATAR_KEY, croppedDataUrl);
          renderSidebarAvatar();
        } catch {
          alert('Image is too large. Try a smaller size.');
        }
      });
      input.value = '';
    };
    reader.readAsDataURL(file);
  });
}

state.soundLibrary = readSoundLibrary();
if (!state.soundLibrary.some(s => s.id === state.sound)) {
  state.sound = state.soundLibrary[0]?.id || '';
}
state.swmVideos = getCachedSwmVideos();
try { localStorage.removeItem('sf_auto_dnd_enabled'); } catch (_) {}
bindEvents();
bindAvatarUploader();
renderSidebarAvatar();
updateSidebarEnergyBar();
render();
if (hasSwmBinding()) {
  loadSwmVideos(false);
}
startTimeBlindspotReminderIfNeeded();
