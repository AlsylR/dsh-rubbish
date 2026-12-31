/**
 * Rubbish — a 15-day recycle bin for DSH conversations.
 *
 * Soft delete = stop activity + archive + record in the Rubbish ledger.
 * Permanent purge = registry.deleteSession (JSONL persistence only).
 *
 * The owner fence / bounded JSON body pattern follows dsh-claude-style's
 * session-delete route (MIT, Nwflower); adapted and rewritten for this plugin.
 */
import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const name = 'dsh-rubbish'

const RETENTION_DAYS = 15
const DAY_MS = 24 * 60 * 60 * 1000
const RETENTION_MS = RETENTION_DAYS * DAY_MS
const BODY_LIMIT = 4096
const SESSION_ID_RE = /^[A-Za-z0-9._\-:@]{1,200}$/
const ROUTE_ROOT = '/dsh-rubbish'

class HttpError extends Error {
  constructor(status, message, code) {
    super(message)
    this.status = status
    if (code !== undefined) this.code = code
  }
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

function errorName(error) {
  return error !== null && typeof error === 'object' && typeof error.name === 'string' ? error.name : ''
}

function dshHome() {
  const configured = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : ''
  return configured !== '' ? configured : join(homedir(), '.dsh')
}

function isSessionId(value) {
  return typeof value === 'string' && SESSION_ID_RE.test(value)
}

function cleanTitle(value) {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 200) : ''
  return text !== '' ? text : '未命名对话'
}

function classifyDeletionError(error) {
  const name = errorName(error)
  if (name === 'SessionAlreadyOwnedError' || name === 'WorkspaceSessionReleaseTimeoutError') return 'held'
  if (name === 'WorkspaceSessionDeleteFailedError') return 'failed'
  if (name === 'WorkspaceSessionDeleteUnsupportedError') return 'unsupported'
  if (name === 'WorkspaceSessionDeleteOriginError') return 'origin'
  if (name === 'WorkspaceUnknownSessionError') return 'unknown'
  return 'other'
}

// --- HTTP helpers (pattern from dsh-claude-style, MIT) ---

function isLoopbackPeer(address) {
  if (typeof address !== 'string') return false
  const plain = address.startsWith('::ffff:') ? address.slice('::ffff:'.length) : address
  return plain === '::1' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(plain)
}

function refusalOf(ctx, req, peer) {
  if (peer !== undefined) {
    if (peer === null || typeof peer !== 'object' || peer.signal?.aborted === true) return 403
    return peer.principal?.kind === 'owner' ? undefined : 403
  }
  const connection = ctx.get('connection')
  if (typeof connection?.requestRejection === 'function') return connection.requestRejection(req)
  if (!isLoopbackPeer(req.socket?.remoteAddress)) return 403
  const host = req.headers?.host
  if (host === undefined || host === '' || /[@/?#\\\s]/.test(host) || !URL.canParse(`http://${host}`)) return 403
  const parsed = new URL(`http://${host}`)
  if (parsed.username !== '' || parsed.password !== '' || parsed.pathname !== '/') return 403
  const hostname = parsed.hostname
  if (hostname !== 'localhost' && hostname !== '[::1]' && !/^127\.\d+\.\d+\.\d+$/.test(hostname)) return 403
  const site = req.headers['sec-fetch-site']
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return 403
  const origin = req.headers.origin
  if (origin === undefined) return undefined
  if (!URL.canParse(origin)) return 403
  return new URL(origin).host === parsed.host ? undefined : 403
}

function sendJson(res, status, payload, method) {
  if (res.writableEnded) return
  const body = Buffer.from(JSON.stringify(payload))
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(body.byteLength),
    'cache-control': 'no-store',
  })
  res.end(method === 'HEAD' ? undefined : body)
}

function fenceRefused(ctx, req, res, peer) {
  const refused = refusalOf(ctx, req, peer)
  if (refused === undefined) return false
  sendJson(res, refused, { ok: false, error: refused === 401 ? 'unauthorized' : 'forbidden' })
  return true
}

function methodRefused(req, res, allowed) {
  if (allowed.includes(req.method)) return false
  res.setHeader?.('allow', allowed.join(', '))
  sendJson(res, 405, { ok: false, error: 'method not allowed' })
  return true
}

async function readBoundedText(req, limit) {
  let size = 0
  const chunks = []
  const iterator = typeof req.iterator === 'function' ? req.iterator({ destroyOnReturn: false }) : req
  for await (const chunk of iterator) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += bytes.byteLength
    if (size > limit) return { ok: false, reason: 'overflow' }
    chunks.push(bytes)
  }
  return { ok: true, text: Buffer.concat(chunks).toString('utf8') }
}

async function readJsonRequest(req, res) {
  let read
  try {
    read = await readBoundedText(req, BODY_LIMIT)
  } catch {
    sendJson(res, 400, { ok: false, error: 'request body unreadable' })
    return undefined
  }
  if (!read.ok) {
    res.shouldKeepAlive = false
    res.once('finish', () => { try { req.destroy?.() } catch {} })
    sendJson(res, 413, { ok: false, error: 'request body too large' })
    return undefined
  }
  try {
    const value = JSON.parse(read.text)
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      sendJson(res, 400, { ok: false, error: 'request body must be a JSON object' })
      return undefined
    }
    return value
  } catch {
    sendJson(res, 400, { ok: false, error: 'request body is not JSON' })
    return undefined
  }
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 */
export function apply(ctx) {
  const home = dshHome()
  const storageDir = join(home, 'storages', 'rubbish')
  const storeFile = join(storageDir, 'trash.json')
  const projectionCacheDir = join(home, 'storages', 'session_projcache', 'sessions')

  let items = []
  let chain = Promise.resolve()
  let tmpSeq = 0
  let sweeping = false

  const logWarn = (message) => { try { ctx.logger?.warn?.('Rubbish: ' + message) } catch {} }
  const logInfo = (message) => { try { ctx.logger?.info?.('Rubbish: ' + message) } catch {} }

  function serial(operation) {
    const run = chain.then(operation, operation)
    chain = run.then(() => undefined, () => undefined)
    return run
  }

  function normalizeItem(raw) {
    if (raw === null || typeof raw !== 'object' || !isSessionId(raw.sessionId)) return undefined
    const trashedAt = Number.isFinite(raw.trashedAt) && raw.trashedAt > 0 ? Math.trunc(raw.trashedAt) : Date.now()
    const expiresAt = Number.isFinite(raw.expiresAt) && raw.expiresAt > 0
      ? Math.trunc(raw.expiresAt)
      : trashedAt + RETENTION_MS
    const item = { sessionId: raw.sessionId, title: cleanTitle(raw.title), trashedAt, expiresAt }
    if (typeof raw.workspaceId === 'string' && raw.workspaceId !== '') item.workspaceId = raw.workspaceId.slice(0, 200)
    if (Number.isFinite(raw.purgeRequestedAt) && raw.purgeRequestedAt > 0) item.purgeRequestedAt = Math.trunc(raw.purgeRequestedAt)
    if (typeof raw.lastError === 'string' && raw.lastError !== '') item.lastError = raw.lastError.slice(0, 300)
    if (raw.archivePending === true) item.archivePending = true
    return item
  }

  /** Read the ledger fresh for every serialized operation. A read failure
   *  leaves the previous file untouched and rejects the operation; it never
   *  starts from an empty ledger that a later save could write over it. */
  async function loadLocked() {
    let text
    try {
      text = await fs.readFile(storeFile, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') {
        items = []
        return
      }
      throw new Error(`无法读取 Rubbish 账本：${errorMessage(error)}`)
    }
    try {
      const parsed = JSON.parse(text)
      const rawItems = Array.isArray(parsed) ? parsed : parsed?.items
      if (!Array.isArray(rawItems)) throw new Error('ledger has no items array')
      const seen = new Set()
      const next = []
      for (const raw of rawItems) {
        const item = normalizeItem(raw)
        if (item === undefined || seen.has(item.sessionId)) continue
        seen.add(item.sessionId)
        next.push(item)
      }
      items = next
    } catch (error) {
      logWarn(`账本损坏，已另存并重新开始：${errorMessage(error)}`)
      try { await fs.rename(storeFile, `${storeFile}.corrupt-${Date.now()}`) } catch {}
      items = []
    }
  }

  async function atomicWrite(file, text) {
    await fs.mkdir(dirname(file), { recursive: true })
    const tmp = `${file}.${process.pid}.${++tmpSeq}.tmp`
    await fs.writeFile(tmp, text, 'utf8')
    let lastError
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await fs.rename(tmp, file)
        return
      } catch (error) {
        lastError = error
        await new Promise((resolve) => setTimeout(resolve, 40))
      }
    }
    await fs.unlink(tmp).catch(() => {})
    throw lastError
  }

  async function saveLocked() {
    await atomicWrite(storeFile, JSON.stringify({ version: 1, items }, null, 2) + '\n')
  }

  async function cleanupCache(sessionIds) {
    for (const id of sessionIds) {
      if (!isSessionId(id)) continue
      try {
        await fs.rm(join(projectionCacheDir, `${id}.json`), { force: true })
      } catch (error) {
        logWarn(`清理投影缓存失败 ${id}：${errorMessage(error)}`)
      }
    }
  }

  function viewItem(item, now) {
    return {
      sessionId: item.sessionId,
      title: item.title,
      ...(item.workspaceId !== undefined ? { workspaceId: item.workspaceId } : {}),
      trashedAt: item.trashedAt,
      expiresAt: item.expiresAt,
      remainingMs: Math.max(0, item.expiresAt - now),
      pending: item.purgeRequestedAt !== undefined,
      purgeRequestedAt: item.purgeRequestedAt ?? null,
      lastError: item.lastError ?? null,
    }
  }

  ctx.inject(['webServer', 'workspaceRegistry', 'sessionPersistence'], (scope) => {
    const server = scope.webServer
    const registry = scope.workspaceRegistry
    const persistence = scope.sessionPersistence

    /** undefined = definitely missing; storage errors propagate so callers
     *  never turn an unreadable session into a fake "gone". */
    async function sessionExists(id) {
      return (await persistence.stat(id)) !== undefined
    }

    function archivedSet() {
      try {
        const ids = registry.archivedSessionIds
        return Array.isArray(ids) ? new Set(ids) : undefined
      } catch {
        return undefined
      }
    }

    /** Reconcile a crash-window entry, then drop entries whose session is
     *  gone or was unarchived elsewhere (which means the user restored it).
     *  Storage errors keep the entry instead of guessing. */
    async function reconcileLocked() {
      const archived = archivedSet()
      if (archived === undefined) return
      let changed = false
      const kept = []
      for (const item of items) {
        let exists
        try {
          exists = await sessionExists(item.sessionId)
        } catch (error) {
          logWarn(`无法确认会话 ${item.sessionId} 的状态，保留账本条目：${errorMessage(error)}`)
          exists = undefined
        }
        if (item.archivePending === true) {
          if (exists === undefined) {
            kept.push(item)
            continue
          }
          if (exists && archived.has(item.sessionId)) {
            delete item.archivePending
            kept.push(item)
            changed = true
          } else {
            changed = true
          }
          continue
        }
        if (exists === undefined) {
          kept.push(item)
          continue
        }
        if (!exists || !archived.has(item.sessionId)) {
          changed = true
          continue
        }
        kept.push(item)
      }
      if (changed) {
        items = kept
        await saveLocked()
      }
    }

    async function finishGoneLocked(ids) {
      const gone = new Set(ids)
      const before = items.length
      items = items.filter((item) => !gone.has(item.sessionId))
      if (items.length !== before) await saveLocked()
      await cleanupCache(ids)
    }

    async function trashSession(sessionId, title) {
      return serial(async () => {
        await loadLocked()
        await reconcileLocked()
        if (!(await sessionExists(sessionId))) {
          const before = items.length
          items = items.filter((item) => item.sessionId !== sessionId)
          if (items.length !== before) await saveLocked()
          throw new HttpError(404, '会话不存在或已被删除')
        }
        let item = items.find((entry) => entry.sessionId === sessionId)
        if (item !== undefined && item.archivePending !== true) {
          // Idempotent repeat: already tracked; make sure it is archived.
          try {
            await registry.archiveSession(sessionId, { stopActivity: true })
          } catch (error) {
            if (errorName(error) === 'WorkspaceUnknownSessionError') throw new HttpError(404, '会话不存在或已被删除')
            throw new HttpError(409, `无法移入 Rubbish：${errorMessage(error)}`)
          }
          return viewItem(item, Date.now())
        }
        const now = Date.now()
        if (item === undefined) {
          item = { sessionId, title: cleanTitle(title), trashedAt: now, expiresAt: now + RETENTION_MS, archivePending: true }
          items.push(item)
        } else {
          item.title = cleanTitle(title)
          item.archivePending = true
        }
        // Persist intent first. If archiving fails or the process dies before
        // it, reconcileLocked later drops this not-yet-archived entry.
        await saveLocked()
        try {
          await registry.archiveSession(sessionId, { stopActivity: true })
        } catch (error) {
          items = items.filter((entry) => entry !== item)
          await saveLocked().catch(() => {})
          if (errorName(error) === 'WorkspaceUnknownSessionError') throw new HttpError(404, '会话不存在或已被删除')
          throw new HttpError(409, `无法移入 Rubbish：${errorMessage(error)}`)
        }
        delete item.archivePending
        // The archive succeeded and the earlier save already carries the
        // entry; a failed final save is reconciled on the next read.
        try {
          await saveLocked()
        } catch (error) {
          logWarn(`登记 Rubbish 完成状态失败，将在下次对账时修正：${errorMessage(error)}`)
        }
        return viewItem(item, Date.now())
      })
    }

    async function restoreSession(sessionId) {
      return serial(async () => {
        await loadLocked()
        await reconcileLocked()
        const entry = items.find((item) => item.sessionId === sessionId)
        if (entry === undefined) throw new HttpError(404, '该会话不在 Rubbish 里')
        const existed = await sessionExists(sessionId)
        if (existed) {
          try {
            await registry.unarchiveSession(sessionId)
          } catch (error) {
            throw new HttpError(500, `无法还原会话：${errorMessage(error)}`)
          }
        }
        items = items.filter((item) => item.sessionId !== sessionId)
        await saveLocked()
        return { existed }
      })
    }

    async function purgeSession(sessionId) {
      return serial(async () => {
        await loadLocked()
        await reconcileLocked()
        const entry = items.find((item) => item.sessionId === sessionId)
        if (entry === undefined) {
          if (!(await sessionExists(sessionId))) return { mode: 'gone' }
          throw new HttpError(404, '该会话不在 Rubbish 里')
        }
        if (!(await sessionExists(sessionId))) {
          await finishGoneLocked([sessionId])
          return { mode: 'gone' }
        }
        const archived = archivedSet()
        if (archived !== undefined && !archived.has(sessionId)) {
          const before = items.length
          items = items.filter((item) => item.sessionId !== sessionId)
          if (items.length !== before) await saveLocked()
          throw new HttpError(409, '会话已不在 Rubbish 里（可能已被还原）')
        }
        let capabilities
        try { capabilities = persistence.capabilities?.() } catch {}
        if (capabilities !== undefined && capabilities.delete !== true) {
          entry.lastError = '当前会话存储不支持删除（如 SQLite 后端）'
          await saveLocked()
          throw new HttpError(501, entry.lastError, 'SESSION_DELETE_UNSUPPORTED')
        }
        try {
          const deleted = await registry.deleteSession(sessionId)
          const ids = Array.isArray(deleted) ? deleted : [sessionId]
          await finishGoneLocked(ids)
          return { mode: 'immediate', deleted: ids }
        } catch (error) {
          const kind = classifyDeletionError(error)
          if (kind === 'unknown') {
            let existsNow = true
            try { existsNow = await sessionExists(sessionId) } catch {}
            if (!existsNow) {
              await finishGoneLocked([sessionId])
              return { mode: 'gone' }
            }
            throw new HttpError(500, `彻底删除失败：${errorMessage(error)}`)
          }
          if (kind === 'unsupported') {
            entry.lastError = '当前会话存储不支持删除（如 SQLite 后端）'
            await saveLocked()
            throw new HttpError(501, entry.lastError, 'SESSION_DELETE_UNSUPPORTED')
          }
          if (kind === 'origin') {
            throw new HttpError(409, `无法彻底删除：${errorMessage(error)}`)
          }
          if (kind === 'failed') {
            entry.lastError = `彻底删除失败：${errorMessage(error)}`
            await saveLocked().catch(() => {})
            throw new HttpError(500, entry.lastError)
          }
          let stillExists = true
          try { stillExists = await sessionExists(sessionId) } catch {}
          if (!stillExists) {
            await finishGoneLocked([sessionId])
            return { mode: 'gone' }
          }
          if (kind === 'held') {
            entry.purgeRequestedAt = entry.purgeRequestedAt ?? Date.now()
            entry.lastError = '会话仍被本应用占用，将在下次启动 DSH 时彻底清除'
            await saveLocked()
            return { mode: 'pending' }
          }
          throw new HttpError(500, `彻底删除失败：${errorMessage(error)}`)
        }
      })
    }

    async function stateValue() {
      return serial(async () => {
        await loadLocked()
        await reconcileLocked()
        const now = Date.now()
        return {
          retentionDays: RETENTION_DAYS,
          items: items
            .slice()
            .sort((a, b) => b.trashedAt - a.trashedAt)
            .map((item) => viewItem(item, now)),
        }
      })
    }

    async function sweep() {
      if (sweeping) return
      sweeping = true
      try {
        await serial(async () => {
          await loadLocked()
          await reconcileLocked()
        })
        const due = await serial(async () => {
          await loadLocked()
          const now = Date.now()
          return items
            .filter((item) => item.expiresAt <= now || item.purgeRequestedAt !== undefined)
            .map((item) => item.sessionId)
        })
        for (const sessionId of due) {
          try {
            const result = await purgeSession(sessionId)
            if (result.mode !== 'pending') logInfo(`已清除 ${sessionId}（${result.mode}）`)
          } catch (error) {
            logWarn(`自动清除 ${sessionId} 失败：${errorMessage(error)}`)
          }
        }
      } catch (error) {
        // Background timers must never reject into the host's unhandled
        // rejection handler; a failed ledger read is logged and retried later.
        logWarn(`Rubbish 清扫中止：${errorMessage(error)}`)
      } finally {
        sweeping = false
      }
    }

    scope.effect(() => {
      const startupTimer = setTimeout(() => { void sweep() }, 2000)
      const intervalTimer = setInterval(() => { void sweep() }, 60 * 60 * 1000)
      startupTimer.unref?.()
      intervalTimer.unref?.()
      return () => {
        clearTimeout(startupTimer)
        clearInterval(intervalTimer)
      }
    }, 'rubbish: sweep timers')

    scope.effect(() => {
      let off
      try {
        off = scope.on('workspace/session-deleted', (payload) => {
          const ids = Array.isArray(payload?.sessionIds) ? payload.sessionIds.filter(isSessionId) : []
          if (ids.length === 0) return
          void serial(async () => {
            await loadLocked()
            await finishGoneLocked(ids)
          }).catch((error) => logWarn(`响应会话删除失败：${errorMessage(error)}`))
        })
      } catch (error) {
        logWarn(`注册删除事件失败：${errorMessage(error)}`)
      }
      return () => { try { off?.() } catch {} }
    }, 'rubbish: session-deleted cleanup')

    function handleError(res, error) {
      const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 ? error.status : 500
      const message = errorMessage(error) || 'internal error'
      const payload = { ok: false, error: message }
      if (typeof error?.code === 'string') payload.code = error.code
      if (status >= 500) logWarn(message)
      sendJson(res, status, payload)
    }

    function guarded(method, handler) {
      return (req, res, peer) => {
        Promise.resolve()
          .then(async () => {
            if (methodRefused(req, res, [method])) return
            if (fenceRefused(ctx, req, res, peer)) return
            await handler(req, res, peer)
          })
          .catch((error) => {
            if (!res.headersSent) handleError(res, error)
            else { try { res.end() } catch {} }
          })
      }
    }

    async function handleState(req, res) {
      const value = await stateValue()
      sendJson(res, 200, { ok: true, now: Date.now(), ...value }, req.method)
    }

    async function handleTrash(req, res) {
      const body = await readJsonRequest(req, res)
      if (body === undefined) return
      if (!isSessionId(body.sessionId)) {
        sendJson(res, 400, { ok: false, error: 'invalid session id' })
        return
      }
      try {
        const item = await trashSession(body.sessionId, body.title)
        sendJson(res, 200, { ok: true, item })
      } catch (error) {
        handleError(res, error)
      }
    }

    async function handleRestore(req, res) {
      const body = await readJsonRequest(req, res)
      if (body === undefined) return
      if (!isSessionId(body.sessionId)) {
        sendJson(res, 400, { ok: false, error: 'invalid session id' })
        return
      }
      try {
        const result = await restoreSession(body.sessionId)
        sendJson(res, 200, { ok: true, ...result })
      } catch (error) {
        handleError(res, error)
      }
    }

    async function handlePurge(req, res) {
      const body = await readJsonRequest(req, res)
      if (body === undefined) return
      if (!isSessionId(body.sessionId)) {
        sendJson(res, 400, { ok: false, error: 'invalid session id' })
        return
      }
      try {
        const result = await purgeSession(body.sessionId)
        sendJson(res, 200, { ok: true, ...result })
      } catch (error) {
        handleError(res, error)
      }
    }

    const routes = [
      ['/state', 'GET', handleState],
      ['/trash', 'POST', handleTrash],
      ['/restore', 'POST', handleRestore],
      ['/purge', 'POST', handlePurge],
    ]

    scope.effect(() => {
      const disposers = []
      for (const [suffix, method, handler] of routes) {
        try {
          const dispose = server.register({
            kind: 'exact',
            path: ROUTE_ROOT + suffix,
            handler: guarded(method, handler),
          })
          if (typeof dispose === 'function') disposers.push(dispose)
        } catch (error) {
          logWarn(`注册路由 ${suffix} 失败：${errorMessage(error)}`)
        }
      }
      return () => {
        for (const dispose of disposers) {
          try { dispose() } catch {}
        }
      }
    }, 'rubbish: routes')
  })
}
