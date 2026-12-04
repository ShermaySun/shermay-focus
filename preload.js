'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sf', {
  isElectron: true,

  scheduleToday: (p) => ipcRenderer.invoke('api:schedule-today', p),
  scheduleWeek:  (p) => ipcRenderer.invoke('api:schedule-week', p),
  getSwmVideos:  (p) => ipcRenderer.invoke('api:swm-videos', p),
  searchFreesound:(p) => ipcRenderer.invoke('api:freesound-search', p),
  searchPixabay: (p) => ipcRenderer.invoke('api:pixabay-search', p),

  notify:        (title, body) => ipcRenderer.invoke('notify:show', { title, body }),

  miniTimerShow: (d) => ipcRenderer.invoke('minitimer:show', d),
  miniTimerHide: () => ipcRenderer.invoke('minitimer:hide'),
  miniTimerHideWindow: () => ipcRenderer.invoke('minitimer:hide-window'),
  miniTimerUpdate:(d) => ipcRenderer.invoke('minitimer:update', d),
  miniTimerAction: (arg) => {
    if (typeof arg === 'string') return ipcRenderer.invoke('minitimer:action', { action: arg });
    if (arg && typeof arg === 'object') return ipcRenderer.invoke('minitimer:action', { ...arg });
    return ipcRenderer.invoke('minitimer:action', { action: String(arg || '') });
  },
  getTimerSnapshot: () => ipcRenderer.invoke('timer:get-snapshot'),

  openWide:      ()  => ipcRenderer.invoke('window:open-wide'),
  openPanelTimer:(d) => ipcRenderer.invoke('window:open-panel-timer', d),
  closeWide:     ()  => ipcRenderer.invoke('window:close-wide'),
  hidePanel:     ()  => ipcRenderer.invoke('window:hide-panel'),
  minimizeWide:  ()  => ipcRenderer.invoke('window:minimize-wide'),
  maximizeWide:  ()  => ipcRenderer.invoke('window:maximize-wide'),

  getAutoStart:  ()  => ipcRenderer.invoke('settings:getAutoStart'),
  setAutoStart:  (v) => ipcRenderer.invoke('settings:setAutoStart', v),
  openExternal:  (url) => ipcRenderer.invoke('shell:openExternal', url),

  onMiniUpdate:  (cb) => ipcRenderer.on('minitimer:update', (_, d) => cb(d)),
  onMiniAction:  (cb) => ipcRenderer.on('minitimer:action', (_, action) => cb(action)),
  onPanelOpenTimer: (cb) => ipcRenderer.on('panel:open-timer', (_, d) => cb(d)),
  onTimerSyncFromMain: (cb) => ipcRenderer.on('timer:sync-from-main', (_, d) => cb(d)),
  onTimerExpired: (cb) => ipcRenderer.on('timer:expired', () => cb()),
});
