export {}   // makes this a module so `declare global` is valid

// ── Types ─────────────────────────────────────────────────────────────────────

interface DownloadProgress {
  current: number
  total: number
  percent: number
  url: string
  filename?: string
  status: string
}

interface DownloadResult {
  url: string
  filename?: string
  success: boolean
  skipped?: boolean
}

interface CompleteResult {
  failed: string[]
  skipped: string[]
}

interface StartResult {
  ok: boolean
  message?: string
}

declare global {
  interface Window {
    api: {
      startDownloads(): Promise<StartResult>
      cancelDownloads(): Promise<{ ok: boolean }>
      onLog(cb: (msg: string) => void): () => void
      onProgress(cb: (p: DownloadProgress) => void): () => void
      onDownloadStarted(cb: (d: DownloadResult) => void): () => void
      onDownloadFinished(cb: (d: DownloadResult) => void): () => void
      onComplete(cb: (r: CompleteResult) => void): () => void
      onError(cb: (msg: string) => void): () => void
    }
  }
}

// ── DOM helpers ───────────────────────────────────────────────────────────────

function el<T extends Element>(id: string): T {
  const node = document.getElementById(id)
  if (!node) throw new Error(`#${id} not found in DOM`)
  return node as unknown as T
}

type AppState = 'idle' | 'running' | 'done' | 'error'

// ── DOM refs ──────────────────────────────────────────────────────────────────

const app         = el<HTMLDivElement>('app')
const btnStart    = el<HTMLButtonElement>('btn-start')
const btnCancel   = el<HTMLButtonElement>('btn-cancel')
const ringFill    = el<SVGCircleElement>('ring-fill')
const ringPct     = el<HTMLSpanElement>('ring-pct')
const statusText  = el<HTMLSpanElement>('status-text')
const currentName = el<HTMLDivElement>('current-name')
const currentStat = el<HTMLDivElement>('current-status')
const barFill     = el<HTMLDivElement>('bar-fill')
const barCount    = el<HTMLSpanElement>('bar-count')
const logBody     = el<HTMLDivElement>('log-body')
const resultsEl   = el<HTMLDivElement>('results')
const failedList  = el<HTMLUListElement>('failed-list')
const skippedList = el<HTMLUListElement>('skipped-list')
const sProcessed  = el<HTMLDivElement>('s-processed')
const sDone       = el<HTMLDivElement>('s-done')
const sSkip       = el<HTMLDivElement>('s-skip')
const sFail       = el<HTMLDivElement>('s-fail')

// ── Constants ─────────────────────────────────────────────────────────────────

const RING_C = 2 * Math.PI * 54  // stroke circumference for r=54 ≈ 339.29

// ── Run-scoped state ──────────────────────────────────────────────────────────

let processed  = 0
let downloaded = 0
let skipped    = 0
let failed     = 0
let cleanups: Array<() => void> = []

// ── Button handlers ───────────────────────────────────────────────────────────

btnStart.addEventListener('click', async () => {
  reset()
  setRunning(true)
  addLog('Starting Chromium and downloader…', 'dim')

  const result = await window.api.startDownloads()

  if (!result.ok) {
    addLog(`Error: ${result.message ?? 'Unknown error'}`, 'bad')
    setRunning(false)
    setState('error')
    statusText.textContent = 'Error'
  }
})

btnCancel.addEventListener('click', async () => {
  btnCancel.disabled = true
  await window.api.cancelDownloads()
  addLog('Cancellation requested — finishing current item…', 'warn')
})

el<HTMLButtonElement>('btn-clear-log').addEventListener('click', () => {
  logBody.innerHTML = ''
})

// ── IPC event subscriptions ───────────────────────────────────────────────────
// Collected per run so they can be torn down before the next run starts,
// preventing duplicate handlers if Start is clicked more than once.

function subscribe(): void {
  cleanups.push(
    window.api.onLog(msg => {
      addLog(msg)
    })
  )

  cleanups.push(
    window.api.onProgress((p: DownloadProgress) => {
      setProgress(p.percent, p.current, p.total)
      currentName.textContent = p.filename ?? truncate(p.url, 70)
      currentStat.textContent = p.status
      statusText.textContent  = p.status
    })
  )

  cleanups.push(
    window.api.onDownloadStarted((dl: DownloadResult) => {
      if (dl.filename) currentName.textContent = dl.filename
    })
  )

  cleanups.push(
    window.api.onDownloadFinished((dl: DownloadResult) => {
      processed++
      if (dl.skipped)       skipped++
      else if (dl.success)  downloaded++
      else                  failed++
      refreshStats()
    })
  )

  cleanups.push(
    window.api.onComplete((result: CompleteResult) => {
      setProgress(100, null, null)
      setState('done')
      setRunning(false)

      statusText.textContent  = 'Complete'
      currentStat.textContent =
        `Finished — ${downloaded} downloaded, ${skipped} skipped, ${failed} failed`

      ringFill.style.setProperty('stroke', 'var(--ok)')
      ringFill.style.setProperty('filter', 'drop-shadow(0 0 8px rgba(35,209,139,0.5))')

      showResults(result.failed, result.skipped)
      addLog(
        `Complete — ✓ ${downloaded} downloaded · ↷ ${skipped} skipped · ✗ ${failed} failed`,
        'ok'
      )
    })
  )

  cleanups.push(
    window.api.onError((msg: string) => {
      addLog(`Error: ${msg}`, 'bad')
      setRunning(false)
      setState('error')
      statusText.textContent = 'Error'
    })
  )
}

// ── UI helpers ────────────────────────────────────────────────────────────────

function setState(state: AppState): void {
  app.className = state
}

function setRunning(on: boolean): void {
  btnStart.disabled  = on
  btnCancel.disabled = !on
}

function setProgress(
  pct: number,
  current: number | null,
  total: number | null
): void {
  const v = Math.max(0, Math.min(100, pct))
  const offset = RING_C - (v / 100) * RING_C

  ringFill.style.setProperty('stroke-dashoffset', String(offset))
  ringPct.textContent = `${Math.round(v)}%`
  barFill.style.width = `${v}%`

  if (current !== null && total !== null) {
    barCount.textContent = `${current} / ${total}`
  }
}

function refreshStats(): void {
  sProcessed.textContent = String(processed)
  sDone.textContent      = String(downloaded)
  sSkip.textContent      = String(skipped)
  sFail.textContent      = String(failed)
}

function showResults(failArr: string[], skipArr: string[]): void {
  const renderList = (ul: HTMLUListElement, items: string[]): void => {
    ul.innerHTML = ''
    if (items.length === 0) {
      const li = document.createElement('li')
      li.className   = 'no-items'
      li.textContent = 'None'
      ul.appendChild(li)
      return
    }
    for (const url of items) {
      const li = document.createElement('li')
      li.textContent = url
      li.title       = url
      ul.appendChild(li)
    }
  }
  renderList(failedList, failArr)
  renderList(skippedList, skipArr)
  resultsEl.style.display = 'block'
}

function addLog(msg: string, type: string = ''): void {
  const ts   = new Date().toLocaleTimeString(undefined, { hour12: false })
  const line = document.createElement('div')
  line.className = `log-line${type ? ` ${type}` : ''}`
  line.innerHTML = `<span class="log-ts">[${ts}]</span>${esc(msg)}`
  logBody.appendChild(line)
  logBody.scrollTop = logBody.scrollHeight
}

// ── Reset between runs ────────────────────────────────────────────────────────

function reset(): void {
  cleanups.forEach(fn => fn())
  cleanups = []

  processed = downloaded = skipped = failed = 0
  refreshStats()

  ringFill.style.setProperty('stroke', 'var(--ac)')
  ringFill.style.setProperty('filter', 'drop-shadow(0 0 8px rgba(124,101,245,0.5))')
  setProgress(0, null, null)

  barCount.textContent    = '— / —'
  currentName.textContent = '—'
  currentStat.textContent = 'Initialising…'
  resultsEl.style.display = 'none'

  setState('running')
  subscribe()
}

// ── Utilities ─────────────────────────────────────────────────────────────────

function truncate(str: string, n: number): string {
  return str.length > n ? `${str.slice(0, n - 1)}…` : str
}

function esc(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

// ── Init ──────────────────────────────────────────────────────────────────────

ringFill.style.setProperty('stroke-dasharray',  String(RING_C))
ringFill.style.setProperty('stroke-dashoffset', String(RING_C))

subscribe()
addLog('Ready — click Start to begin downloading.', 'dim')