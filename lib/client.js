// Generated from src/client.js by scripts/build-client.mjs — do not edit lib/client.js directly.
window.__ModuleLoader__.load({
  id: 'dsh-rubbish',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
const React = require('react')
const h = React.createElement
const { useEffect, useState, useSyncExternalStore } = React

const ROUTE_ROOT = '/dsh-rubbish'
const DAY_MS = 24 * 60 * 60 * 1000

function deployRootOf(documentBase) {
  return new URL('.', documentBase).href
}

const DOCUMENT_BASE = typeof document !== 'undefined' ? document.baseURI : undefined
const DEPLOY_ROOT = typeof DOCUMENT_BASE === 'string' ? deployRootOf(DOCUMENT_BASE) : null

function routePrefixUnder(deployRoot) {
  return deployRoot === null ? ROUTE_ROOT : new URL(ROUTE_ROOT.slice(1), deployRoot).pathname
}

const ROUTE_PREFIX = routePrefixUnder(DEPLOY_ROOT)

async function api(path, options) {
  const method = options?.method ?? 'GET'
  const init = { method, credentials: 'same-origin', headers: {} }
  if (options?.body !== undefined) {
    init.headers['content-type'] = 'application/json'
    init.body = JSON.stringify(options.body)
  }
  const response = await fetch(ROUTE_PREFIX + path, init)
  let data
  try { data = await response.json() } catch {}
  if (!response.ok || data === null || typeof data !== 'object' || data.ok !== true) {
    const error = new Error((data && typeof data.error === 'string' && data.error) || `HTTP ${response.status}`)
    error.status = response.status
    if (data && typeof data.code === 'string') error.code = data.code
    throw error
  }
  return data
}

function createStore(initial) {
  let state = initial
  const listeners = new Set()
  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set: (next) => {
      const value = typeof next === 'function' ? next(state) : next
      if (Object.is(value, state)) return
      state = value
      for (const listener of [...listeners]) {
        try { listener() } catch {}
      }
    },
  }
}

const trashStore = createStore({ loaded: false, items: [], error: null, retentionDays: 15 })
const toastStore = createStore(null)
const purgeAskStore = createStore(null)

function useStore(store) {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
}

let toastTimer
function notify(text, tone) {
  toastStore.set({ id: `${Date.now()}-${Math.random()}`, text: String(text), tone: tone ?? 'info' })
  if (toastTimer !== undefined) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastStore.set(null) }, 4800)
}

let refreshInflight
function refreshTrash() {
  if (refreshInflight !== undefined) return refreshInflight
  refreshInflight = api('/state')
    .then((data) => {
      trashStore.set({
        loaded: true,
        items: Array.isArray(data.items) ? data.items : [],
        error: null,
        retentionDays: Number.isFinite(data.retentionDays) ? data.retentionDays : 15,
      })
      return data
    })
    .catch((error) => {
      trashStore.set((current) => ({ ...current, loaded: true, error: error.message || String(error) }))
      throw error
    })
    .finally(() => { refreshInflight = undefined })
  return refreshInflight
}

function pad2(value) {
  return value < 10 ? `0${value}` : `${value}`
}

function formatTime(timestamp) {
  const date = new Date(timestamp)
  if (!Number.isFinite(date.getTime())) return '未知时间'
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

function daysLeft(item) {
  return Math.max(0, Math.ceil((item.expiresAt - Date.now()) / DAY_MS))
}

function errorText(error) {
  return error instanceof Error ? error.message : String(error)
}

const CSS = `
.rb-menu-item {
  display: flex; align-items: center; gap: 10px; width: 100%; box-sizing: border-box; padding: 7px 10px;
  border: 0; border-radius: 6px; background: transparent; cursor: pointer;
  color: var(--dsw-alias-state-error-primary, #e5484d);
  font: inherit; font-size: 13px; line-height: 18px; text-align: left;
}
.rb-menu-icon { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; flex: none; }
.rb-menu-item:hover {
  background: var(--dsw-alias-interactive-bg-hover-danger, var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.12)));
}
.rb-page {
  height: 100%; overflow: auto; box-sizing: border-box; padding: 30px 32px 56px;
  background: var(--dsw-alias-bg-base, transparent);
  color: var(--dsw-alias-label-primary, inherit); font-size: 14px; line-height: 1.5;
}
.rb-inner { max-width: 880px; margin: 0 auto; }
.rb-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 20px; }
.rb-heading { font-size: 24px; font-weight: 600; line-height: 30px; letter-spacing: -.01em; }
.rb-subtitle { margin-top: 6px; color: var(--dsw-alias-label-secondary, rgba(127,127,127,.95)); font-size: 13px; }
.rb-list { display: flex; flex-direction: column; gap: 10px; }
.rb-row {
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  padding: 14px 16px; border-radius: 12px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.22));
  background: var(--dsw-alias-card-fill, rgba(127,127,127,.06));
}
.rb-row-main { min-width: 0; flex: 1; }
.rb-row-title { font-size: 14px; font-weight: 550; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rb-row-meta { margin-top: 4px; color: var(--dsw-alias-label-secondary, rgba(127,127,127,.95)); font-size: 12px; overflow-wrap: anywhere; }
.rb-actions { display: flex; gap: 8px; flex: none; }
.rb-btn {
  padding: 6px 12px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3));
  background: transparent; color: inherit; font: inherit; font-size: 13px; line-height: 18px; cursor: pointer;
}
.rb-btn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.12)); }
.rb-btn:disabled { opacity: .5; cursor: default; }
.rb-btn-danger { color: var(--dsw-alias-state-error-primary, #e5484d); }
.rb-btn-danger:hover { background: var(--dsw-alias-interactive-bg-hover-danger, rgba(229,72,77,.12)); }
.rb-empty {
  padding: 28px 18px; text-align: center; border-radius: 12px;
  border: 1px dashed var(--dsw-alias-border-l2, rgba(127,127,127,.28));
  color: var(--dsw-alias-label-secondary, rgba(127,127,127,.95));
}
.rb-error { margin: 0 0 12px; padding: 10px 12px; border-radius: 8px; color: var(--dsw-alias-state-error-primary, #e5484d); font-size: 13px; overflow-wrap: anywhere; }
.rb-count { font-size: 11px; line-height: 16px; opacity: .78; font-variant-numeric: tabular-nums; }
.rb-overlay {
  position: fixed; inset: 0; z-index: 9999; display: flex; align-items: center; justify-content: center;
  padding: 20px; background: rgba(0,0,0,.35);
}
.rb-dialog {
  width: min(440px, calc(100vw - 40px)); box-sizing: border-box; padding: 20px;
  border-radius: 14px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3));
  background: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base, #1b1b1d));
  color: var(--dsw-alias-label-primary, inherit); box-shadow: 0 18px 60px rgba(0,0,0,.35);
}
.rb-dialog-title { font-size: 16px; font-weight: 600; line-height: 22px; }
.rb-dialog-body { margin-top: 10px; color: var(--dsw-alias-label-secondary, rgba(127,127,127,.98)); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
.rb-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }
.rb-toast {
  position: fixed; left: 50%; bottom: 28px; transform: translateX(-50%); z-index: 10000;
  max-width: min(600px, 90vw); padding: 9px 14px; border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3));
  background: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base, #1b1b1d));
  color: var(--dsw-alias-label-primary, inherit); font-size: 13px; line-height: 19px;
  box-shadow: 0 10px 30px rgba(0,0,0,.28); overflow-wrap: anywhere;
}
.rb-toast-error { color: var(--dsw-alias-state-error-primary, #e5484d); }
.rb-toast-warn { color: var(--dsw-alias-state-warn-label, #b7791f); }
@media (max-width: 640px) {
  .rb-page { padding: 20px 16px 40px; }
  .rb-row { align-items: flex-start; flex-direction: column; }
  .rb-actions { width: 100%; }
}
`

function RubbishIcon({ size }) {
  const px = typeof size === 'number' && size > 0 ? size : 18
  return h('svg', {
    width: px, height: px, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
  },
  h('path', { d: 'M4 7h16' }),
  h('path', { d: 'M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2' }),
  h('path', { d: 'M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12' }),
  h('path', { d: 'M10 11v6M14 11v6' }))
}

function RubbishCount() {
  const state = useStore(trashStore)
  const count = state.items.length
  if (count === 0) return null
  return h('span', { className: 'rb-count', 'aria-hidden': 'true' }, count > 99 ? '99+' : String(count))
}

function TrashMenuItem({ sessionId, displayTitle, useMenuOpenState, moveToRubbish }) {
  const [, setMenuOpen] = useMenuOpenState()
  return h('button', {
    type: 'button',
    role: 'menuitem',
    className: 'rb-menu-item',
    onClick: (event) => {
      event.preventDefault()
      event.stopPropagation()
      setMenuOpen(false)
      void moveToRubbish(sessionId, displayTitle)
    },
  }, h('span', { className: 'rb-menu-icon', 'aria-hidden': 'true' }, h(RubbishIcon, { size: 16 })), '删除')
}

function RubbishPage({ actions }) {
  const state = useStore(trashStore)
  const [busyId, setBusyId] = useState(null)

  useEffect(() => {
    void actions.refresh()
  }, [])

  const restore = (sessionId) => {
    if (busyId !== null) return
    setBusyId(sessionId)
    void actions.restore(sessionId).finally(() => setBusyId(null))
  }

  const retentionDays = state.retentionDays || 15
  return h('div', { className: 'rb-page' },
    h('div', { className: 'rb-inner' },
      h('div', { className: 'rb-header' },
        h('div', null,
          h('div', { className: 'rb-heading' }, 'Rubbish'),
          h('div', { className: 'rb-subtitle' },
            `删除的对话会放在这里保留 ${retentionDays} 天，到期自动彻底清除；也可以在这里立刻彻底删除。`)),
        h('button', { className: 'rb-btn', type: 'button', onClick: () => { void actions.refresh() } }, '刷新')),
      state.error !== null
        ? h('div', { className: 'rb-error' }, `读取 Rubbish 失败：${state.error}`)
        : null,
      !state.loaded
        ? h('div', { className: 'rb-empty' }, '加载中…')
        : state.items.length === 0
          ? h('div', { className: 'rb-empty' }, 'Rubbish 是空的。把对话删除后会先放到这里。')
          : h('div', { className: 'rb-list' }, state.items.map((item) => {
            const meta = item.pending
              ? `等待释放后清除${item.lastError ? ` · ${item.lastError}` : ''}`
              : `删除于 ${formatTime(item.trashedAt)} · 剩余 ${daysLeft(item)} 天（${formatTime(item.expiresAt)} 自动清除）${item.lastError && daysLeft(item) === 0 ? ` · ${item.lastError}` : ''}`
            return h('div', { className: 'rb-row', key: item.sessionId },
              h('div', { className: 'rb-row-main' },
                h('div', { className: 'rb-row-title', title: item.title }, item.title || '未命名对话'),
                h('div', { className: 'rb-row-meta' }, meta)),
              h('div', { className: 'rb-actions' },
                h('button', {
                  className: 'rb-btn', type: 'button', disabled: busyId !== null,
                  onClick: () => restore(item.sessionId),
                }, busyId === item.sessionId ? '处理中…' : '还原'),
                h('button', {
                  className: 'rb-btn rb-btn-danger', type: 'button', disabled: busyId !== null,
                  onClick: () => actions.askPurge(item),
                }, '彻底删除')))
          }))))
}

function RubbishOverlay({ actions }) {
  const ask = useStore(purgeAskStore)
  const toast = useStore(toastStore)

  useEffect(() => {
    if (ask === null) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && ask.busy !== true) actions.closePurge()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [ask])

  const confirm = async () => {
    if (ask === null || ask.busy === true) return
    purgeAskStore.set((current) => current === null ? current : { ...current, busy: true, error: null })
    try {
      await actions.confirmPurge(ask.sessionId)
      purgeAskStore.set(null)
    } catch (error) {
      purgeAskStore.set((current) => current === null ? current : { ...current, busy: false, error: errorText(error) })
    }
  }

  const dialog = ask === null ? null : h('div', {
    className: 'rb-overlay',
    onClick: (event) => { if (event.target === event.currentTarget && ask.busy !== true) actions.closePurge() },
  }, h('div', {
    className: 'rb-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'rb-dialog-title',
  },
  h('div', { id: 'rb-dialog-title', className: 'rb-dialog-title' }, '彻底删除这个对话？'),
  h('div', { className: 'rb-dialog-body' },
    `“${ask.title}” 删除后无法恢复。它的子代理和侧边对话会一并删除；分叉出的独立会话不会受影响。`),
  ask.error ? h('div', { className: 'rb-error', style: { marginTop: '12px' } }, ask.error) : null,
  h('div', { className: 'rb-dialog-actions' },
    h('button', { className: 'rb-btn', type: 'button', disabled: ask.busy === true, onClick: () => actions.closePurge() }, '取消'),
    h('button', { className: 'rb-btn rb-btn-danger', type: 'button', disabled: ask.busy === true, onClick: () => { void confirm() } },
      ask.busy === true ? '删除中…' : '彻底删除'))))

  const toastNode = toast === null ? null : h('div', {
    className: `rb-toast${toast.tone === 'error' ? ' rb-toast-error' : toast.tone === 'warn' ? ' rb-toast-warn' : ''}`,
    role: 'status',
  }, toast.text)

  return h(React.Fragment, null, h('style', { key: 'rubbish-style' }, CSS), dialog, toastNode)
}

function apply(ctx) {
  const sessions = ctx.sessions
  const getUiWorkspace = () => ctx.get?.('uiWorkspace') ?? undefined

  const currentSessionId = () => {
    try {
      const snapshot = sessions.list.getSnapshot()
      if (snapshot === null || typeof snapshot !== 'object') return undefined
      const byId = snapshot.byId ?? {}
      const current = snapshot.current
      if (current !== undefined && (byId[current]?.retainedBy?.mainView ?? 0) > 0) return current
      for (const value of Object.values(byId)) {
        if (value !== null && typeof value === 'object' && (value.retainedBy?.mainView ?? 0) > 0) return value.id
      }
      return current
    } catch {
      return undefined
    }
  }

  const refreshSessions = async () => {
    try { await sessions.refresh() } catch {}
  }

  const moveToRubbish = async (sessionId, displayTitle) => {
    const wasCurrent = currentSessionId() === sessionId
    try {
      await api('/trash', { method: 'POST', body: { sessionId, title: displayTitle } })
    } catch (error) {
      notify(`移到 Rubbish 失败：${errorText(error)}`, 'error')
      if (error?.status === 404) await refreshSessions()
      return
    }
    const days = trashStore.getSnapshot().retentionDays || 15
    notify(`已移到 Rubbish，${days} 天后自动彻底清除`, 'ok')
    void refreshTrash().catch(() => {})
    const uiWorkspace = getUiWorkspace()
    if (wasCurrent && uiWorkspace !== undefined && typeof uiWorkspace.archiveSession === 'function') {
      try { await uiWorkspace.archiveSession(sessionId, { stopActivity: true }) } catch (error) {
        console.warn('Rubbish: clearing the current view failed:', error)
      }
    }
    await refreshSessions()
  }

  const restore = async (sessionId) => {
    let result
    try {
      result = await api('/restore', { method: 'POST', body: { sessionId } })
    } catch (error) {
      notify(`还原失败：${errorText(error)}`, 'error')
      if (error?.status === 404) void refreshTrash().catch(() => {})
      return
    }
    if (result.existed === false) notify('会话已不存在，已从 Rubbish 移除', 'warn')
    else notify('已从 Rubbish 还原', 'ok')
    void refreshTrash().catch(() => {})
    await refreshSessions()
  }

  const confirmPurge = async (sessionId) => {
    try {
      const result = await api('/purge', { method: 'POST', body: { sessionId } })
      if (result.mode === 'pending') {
        notify('该会话仍被本应用占用，将在下次启动 DSH 时彻底清除', 'warn')
      } else {
        notify('已彻底删除', 'ok')
      }
      void refreshTrash().catch(() => {})
      await refreshSessions()
      return result
    } catch (error) {
      if (error?.status === 404 || error?.code === 'SESSION_DELETE_UNSUPPORTED') {
        void refreshTrash().catch(() => {})
      }
      throw error
    }
  }

  const actions = {
    refresh: () => refreshTrash().then(() => undefined, () => undefined),
    restore,
    askPurge: (item) => {
      purgeAskStore.set({
        sessionId: item.sessionId,
        title: typeof item.title === 'string' && item.title !== '' ? item.title : '未命名对话',
        busy: false,
        error: null,
      })
    },
    closePurge: () => {
      const current = purgeAskStore.getSnapshot()
      if (current !== null && current.busy !== true) purgeAskStore.set(null)
    },
    confirmPurge,
  }

  ctx.effect(function* () {
    yield ctx.slots.inject('main', () => ctx.slots.register({
      name: 'main', key: 'rubbish', inject: () => ({ actions }),
    }, RubbishPage))
    yield ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
      name: 'sidebar.panellist', id: 'rubbish', order: 50, label: 'Rubbish',
    }, RubbishIcon))
    yield ctx.slots.inject('sidebar.panellist.trailing', () => ctx.slots.register({
      name: 'sidebar.panellist.trailing', id: 'rubbish', order: 50,
    }, RubbishCount))
    yield ctx.slots.inject('sidebar.workspaces.session.menu.item', () => ctx.slots.register({
      name: 'sidebar.workspaces.session.menu.item', id: 'rubbish-trash', order: 450,
      inject: () => ({ moveToRubbish }),
    }, TrashMenuItem))
    yield ctx.slots.inject('shell.overlay', () => ctx.slots.register({
      name: 'shell.overlay', id: 'rubbish-overlay', order: 900,
      inject: () => ({ actions }),
    }, RubbishOverlay))
  })

  ctx.effect(() => {
    void refreshTrash().catch(() => {})
    const timer = setInterval(() => { void refreshTrash().catch(() => {}) }, 30000)
    return () => clearInterval(timer)
  }, 'rubbish: poll')
}

exports.apply = apply
exports.inject = ['slots', 'sessions']

    return module.exports;
  },
});
