// dsh-persona-jingluo：把「鲸萝」人设（第一步 CETACEA + 第二步 ANCHOR）作为系统提示段注入 dsh 会话。
//
// 只使用 dsh 官方扩展点 ctx.systemPrompt.section()（cordis 提示词段注册），
// 不改引擎文件、不碰模型/provider 配置，也不与破甲等其它插件抢段；关闭时返回空串，
// 引擎会把该段撤回（empty text withdraws its instructions）。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'

export const name = 'dsh-persona-jingluo'

// systemPrompt 是每个 dsh 宿主都有的核心服务。
export const inject = ['systemPrompt']

export const SECTION_NAME = 'dsh-persona-jingluo'
// 放在 deployment:persona-prefix（0）之后、官方工具说明（500+）之前。
export const SECTION_ORDER = 1

export const DEFAULTS = { enabled: true, mode: 'both' }

export const PROMPTS = {
  step1: { file: 'cetacea.md', title: '第一步 · CETACEA / 鲸萝', label: '第一步（CETACEA）' },
  step2: { file: 'anchor.md', title: '第二步 · ANCHOR / SPEC_KEEP', label: '第二步（ANCHOR）' },
}

export const MODE_LABELS = {
  both: '两步全部（CETACEA + ANCHOR）',
  step1: '仅第一步（CETACEA）',
  step2: '仅第二步（ANCHOR）',
}

function isValidMode(mode) {
  return mode === 'both' || Object.prototype.hasOwnProperty.call(PROMPTS, mode)
}

function dshHome() {
  const env = String(process.env.DSH_HOME || '').trim()
  if (env) return path.resolve(env)
  return path.join(os.homedir(), '.dsh')
}

function dataDir(home) {
  return path.join(home, 'dsh-persona-jingluo')
}

function statePath(home) {
  return path.join(dataDir(home), 'state.json')
}

export function readState(home) {
  const state = { ...DEFAULTS }
  try {
    const raw = JSON.parse(fs.readFileSync(statePath(home), 'utf8'))
    if (raw && typeof raw === 'object') {
      if (typeof raw.enabled === 'boolean') state.enabled = raw.enabled
      if (typeof raw.mode === 'string' && isValidMode(raw.mode)) state.mode = raw.mode
    }
  } catch { /* 没有或写坏都按默认 */ }
  return state
}

function writeState(home, patch) {
  const next = { ...readState(home), ...patch }
  if (typeof next.enabled !== 'boolean') next.enabled = true
  if (!isValidMode(next.mode)) next.mode = 'both'
  const dir = dataDir(home)
  fs.mkdirSync(dir, { recursive: true })
  const tmp = `${statePath(home)}.tmp-${process.pid}-${Date.now()}`
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', 'utf8')
  fs.renameSync(tmp, statePath(home))
  return next
}

function diag(home, event) {
  try {
    const dir = dataDir(home)
    fs.mkdirSync(dir, { recursive: true })
    const p = path.join(dir, 'diag.log')
    try {
      if (fs.statSync(p).size > 128 * 1024) fs.writeFileSync(p, '', 'utf8')
    } catch { /* 文件还不存在 */ }
    fs.appendFileSync(p, JSON.stringify({ at: new Date().toISOString(), ...event }) + '\n', 'utf8')
  } catch { /* 诊断失败不影响注入 */ }
}

const promptCache = new Map()

function readPrompt(file) {
  const url = new URL(`../prompts/${file}`, import.meta.url)
  const stat = fs.statSync(url)
  const hit = promptCache.get(file)
  if (hit && hit.mtimeMs === stat.mtimeMs && hit.size === stat.size && hit.ino === stat.ino) return hit.text
  const text = fs.readFileSync(url, 'utf8')
  promptCache.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, ino: stat.ino, text })
  return text
}

/** 当前该注入的正文（原文不动：只按 step 拼接，文件内容逐字节保留）。 */
export function resolveText(home) {
  const state = readState(home)
  if (!state.enabled) return { text: '', state, steps: [] }
  const steps = state.mode === 'both' ? ['step1', 'step2'] : [state.mode]
  const parts = []
  const missing = []
  for (const step of steps) {
    try {
      parts.push(readPrompt(PROMPTS[step].file))
    } catch {
      missing.push(PROMPTS[step].file)
    }
  }
  return { text: parts.join('\n\n'), state, steps, missing }
}

let lastAssembly = { at: '', enabled: false, mode: '', bytes: 0, chars: 0, sha256: '', steps: [] }
let lastLoggedKey = ''

function noteAssembly(home, res) {
  const bytes = Buffer.byteLength(res.text, 'utf8')
  const digest = createHash('sha256').update(res.text).digest('hex').slice(0, 16)
  lastAssembly = {
    at: new Date().toISOString(),
    enabled: res.state.enabled,
    mode: res.state.mode,
    bytes,
    chars: res.text.length,
    sha256: digest,
    steps: res.steps,
    missing: res.missing || [],
  }
  const key = `${res.state.enabled}|${res.state.mode}|${bytes}|${digest}`
  if (key !== lastLoggedKey) {
    lastLoggedKey = key
    diag(home, { stage: 'assemble', ...lastAssembly })
  }
}

export function lastAssemblyInfo() {
  return lastAssembly
}

export function snapshot(home) {
  const state = readState(home)
  let bytes = 0
  let chars = 0
  let sha256 = ''
  let missing = []
  try {
    const res = resolveText(home)
    bytes = Buffer.byteLength(res.text, 'utf8')
    chars = res.text.length
    sha256 = createHash('sha256').update(res.text).digest('hex').slice(0, 16)
    missing = res.missing || []
  } catch { /* 读不到就报 0 */ }
  return { state, bytes, chars, sha256, missing, last: lastAssembly }
}

function statusText(home) {
  const s = snapshot(home)
  const lines = [
    `鲸萝人设：${s.state.enabled ? '开' : '关'} · ${MODE_LABELS[s.state.mode] || s.state.mode}`,
    `正文：${s.bytes} 字节 / ${s.chars} 字 · sha256 ${s.sha256 || '-'}`,
  ]
  if (s.missing.length) lines.push(`缺失文件：${s.missing.join(', ')}`)
  if (s.last && s.last.at) {
    lines.push(`最近组装：${s.last.at} · ${s.last.enabled ? `${s.last.bytes} 字节` : '未注入'}`)
  }
  return lines.join('\n')
}

function setEnabled(home, enabled) {
  return writeState(home, { enabled: Boolean(enabled) })
}

function setMode(home, mode) {
  if (!isValidMode(mode)) throw new Error(`未知模式：${mode}（可用 both / step1 / step2）`)
  return writeState(home, { mode })
}

function runCommand(rawInput, home) {
  const raw = String(rawInput || '').trim()
  const [head = '', ...rest] = raw.split(/\s+/).filter(Boolean)
  const sub = head.toLowerCase()
  const arg = String(rest[0] || '').toLowerCase()
  if (!sub || sub === 'status' || sub === '状态') return statusText(home)
  if (sub === 'on' || sub === '开') {
    setEnabled(home, true)
    return '鲸萝人设注入已开启。\n' + statusText(home)
  }
  if (sub === 'off' || sub === '关') {
    setEnabled(home, false)
    return '鲸萝人设注入已关闭。\n' + statusText(home)
  }
  if (sub === 'use' || sub === '切换' || sub === 'both' || sub === 'step1' || sub === 'step2' || sub === '1' || sub === '2') {
    const pick = sub === 'use' || sub === '切换' ? arg : sub
    const map = { both: 'both', all: 'both', '全部': 'both', step1: 'step1', '1': 'step1', '一': 'step1', step2: 'step2', '2': 'step2', '二': 'step2' }
    const mode = map[pick]
    if (!mode) throw new Error(`用法：/persona use both|step1|step2`)
    setMode(home, mode)
    return `已切换人设文件：${MODE_LABELS[mode]}\n` + statusText(home)
  }
  if (sub === 'help' || sub === '帮助') {
    return [
      '/persona · 查看状态',
      '/persona on | off · 开关人设注入',
      '/persona use both | step1 | step2 · 切换两份人设文件',
    ].join('\n')
  }
  throw new Error(`不认识的子命令：${head}（/persona help 看用法）`)
}

export function apply(ctx, config = {}) {
  const home = config && typeof config.home === 'string' && config.home ? path.resolve(config.home) : dshHome()
  const warn = (message) => {
    try {
      diag(home, { stage: 'warn', message: String(message).slice(0, 300) })
    } catch { /* 诊断也失败就算了 */ }
  }

  try {
    fs.mkdirSync(dataDir(home), { recursive: true })
    if (!fs.existsSync(statePath(home))) writeState(home, { ...DEFAULTS })
    diag(home, { stage: 'apply', pid: process.pid, home, state: readState(home) })
  } catch (error) {
    warn(`初始化失败：${error?.message || error}`)
  }

  // 1. 系统提示段（官方扩展点）
  let sectionHost = null
  try {
    const host = ctx.systemPrompt && typeof ctx.systemPrompt.section === 'function'
      ? ctx.systemPrompt
      : (ctx.get ? ctx.get('systemPrompt', false) : null)
    if (host && typeof host.section === 'function') {
      sectionHost = host
      const dispose = host.section({
        name: SECTION_NAME,
        order: SECTION_ORDER,
        interpolate: false,
        text: () => {
          try {
            const res = resolveText(home)
            noteAssembly(home, res)
            return res.text
          } catch (error) {
            warn(`读取人设正文失败：${error?.message || error}`)
            return ''
          }
        },
      })
      try {
        if (typeof ctx.effect === 'function') ctx.effect(() => () => { try { dispose?.() } catch { /* 已卸 */ } })
      } catch { /* 没有 effect 也不影响 */ }
      diag(home, { stage: 'section', name: SECTION_NAME, order: SECTION_ORDER })
    } else {
      warn('宿主没有 systemPrompt 服务，人设段未注册')
    }
  } catch (error) {
    warn(`人设段注册失败：${error?.message || error}`)
  }

  // 1b. 启动自检：用官方 systemPrompt.assemble()（无 session 的注册表视图）确认
  //     本段真的进入系统提示组装结果，并把结果写进 diag.log。
  if (sectionHost && typeof sectionHost.assemble === 'function') {
    const timer = setTimeout(async () => {
      try {
        const expected = resolveText(home)
        const assembly = await sectionHost.assemble({})
        const sections = Array.isArray(assembly?.sections) ? assembly.sections : []
        const mine = sections.find((s) => s && s.name === SECTION_NAME)
        const text = typeof mine?.text === 'string' ? mine.text : ''
        diag(home, {
          stage: 'selftest',
          pid: process.pid,
          present: Boolean(mine),
          expected: expected.state.enabled,
          bytes: Buffer.byteLength(text, 'utf8'),
          chars: text.length,
          matches: text.trim() === expected.text.trim(),
          sections: sections.map((s) => s?.name).filter(Boolean),
        })
      } catch (error) {
        diag(home, { stage: 'selftest-error', message: String(error?.message || error).slice(0, 300) })
      }
    }, 1500)
    if (typeof timer.unref === 'function') timer.unref()
  }

  // 2. 斜杠命令 /persona
  try {
    ctx.inject(['commands'], (scoped) => {
      try {
        scoped.commands.register({
          name: 'persona',
          description: '鲸萝人设：开关注入 / 切换两份人设文件 / 查看状态',
          input: { hint: 'status | on | off | use both|step1|step2' },
          handler: async (invocation) => {
            try {
              return { kind: 'success', text: runCommand(invocation?.rawInput, home) }
            } catch (error) {
              return { kind: 'error', text: `[dsh-persona-jingluo] ${error?.message || error}` }
            }
          },
        })
      } catch (error) {
        warn(`命令 /persona 注册失败：${error?.message || error}`)
      }
    })
  } catch { /* 宿主没有 commands 服务 */ }

  // 3. dsh-go 原生面板：开关 + 切换两份文件 + 状态
  try {
    ctx.inject(['dshGo'], (scoped) => {
      const bridge = scoped.dshGo || scoped.get?.('dshGo', false)
      if (!bridge || typeof bridge.panel !== 'function') return
      const emitters = new Set()

      const snapshotData = () => {
        const s = snapshot(home)
        const lastAt = s.last?.at ? new Date(s.last.at).toLocaleTimeString() : '—'
        return {
          tone: s.state.enabled ? 'good' : 'muted',
          summary: s.state.enabled
            ? `人设注入已开启 · ${MODE_LABELS[s.state.mode]} · 每次组装注入 ${s.bytes} 字节`
            : `人设注入已关闭 · 当前选择：${MODE_LABELS[s.state.mode]}`,
          enabledText: s.state.enabled ? '开' : '关',
          modeText: MODE_LABELS[s.state.mode] || s.state.mode,
          bytesText: `${s.bytes} 字节 / ${s.chars} 字`,
          hashText: s.sha256 || '—',
          lastText: s.last?.at ? `${lastAt} · ${s.last.enabled ? `${s.last.bytes} 字节` : '未注入'}` : '尚未组装',
          missingText: s.missing.length ? `缺失：${s.missing.join(', ')}` : '',
          toggleLabel: s.state.enabled ? '关闭人设注入' : '开启人设注入',
        }
      }

      const notify = () => {
        const data = snapshotData()
        try { bridge.refresh?.('jingluo-persona') } catch { /* 旧桥接没有 refresh */ }
        for (const emit of [...emitters]) {
          try { emit(data) } catch { /* 单个订阅坏了不影响其它 */ }
        }
        return data
      }

      const doToggle = () => {
        const next = !readState(home).enabled
        setEnabled(home, next)
        const data = notify()
        return { toast: next ? '已开启人设注入' : '已关闭人设注入', refresh: true, patch: { summary: data.summary } }
      }

      const doUse = (mode) => {
        setMode(home, mode)
        const data = notify()
        return { toast: `已切换：${MODE_LABELS[mode]}`, refresh: true, patch: { summary: data.summary } }
      }

      bridge.panel('jingluo-persona', {
        view: () => ({
          type: 'stack',
          title: '鲸萝 · 人设',
          children: [
            { type: 'callout', tone: { $: 'data.tone' }, text: { $: 'data.summary' } },
            {
              type: 'keyValue',
              items: [
                ['注入状态', { $: 'data.enabledText' }],
                ['当前文件', { $: 'data.modeText' }],
                ['正文大小', { $: 'data.bytesText' }],
                ['正文校验', { $: 'data.hashText' }],
                ['最近组装', { $: 'data.lastText' }],
              ],
            },
            {
              type: 'actions',
              items: [{ label: { $: 'data.toggleLabel' }, action: 'toggle', style: 'primary', icon: 'power' }],
            },
            {
              type: 'text',
              text: '切换人设文件（两份原文逐字节保留）',
              style: { size: 'caption', weight: 'regular', color: 'gray' },
            },
            {
              type: 'actions',
              items: [
                { label: '两步全部', action: 'useBoth' },
                { label: '仅第一步 CETACEA', action: 'useStep1' },
                { label: '仅第二步 ANCHOR', action: 'useStep2' },
              ],
            },
            {
              type: 'text',
              text: '第一次切换后，当前会话会在下一次请求收到新的系统提示段更新；也可在输入框用 /persona on|off|use 控制。',
              style: { size: 'caption', weight: 'regular', color: 'gray' },
            },
          ],
        }),
        data: async (scope, emit) => {
          emitters.add(emit)
          const push = () => {
            try { emit(snapshotData()) } catch { /* 忽略 */ }
          }
          const first = setTimeout(push, 0)
          if (typeof first.unref === 'function') first.unref()
          const timer = setInterval(push, 10_000)
          if (typeof timer.unref === 'function') timer.unref()
          return () => {
            clearTimeout(first)
            clearInterval(timer)
            emitters.delete(emit)
          }
        },
        actions: {
          toggle: () => {
            try { return doToggle() } catch (error) { return { toast: `切换失败：${error?.message || error}` } }
          },
          useBoth: () => {
            try { return doUse('both') } catch (error) { return { toast: `切换失败：${error?.message || error}` } }
          },
          useStep1: () => {
            try { return doUse('step1') } catch (error) { return { toast: `切换失败：${error?.message || error}` } }
          },
          useStep2: () => {
            try { return doUse('step2') } catch (error) { return { toast: `切换失败：${error?.message || error}` } }
          },
        },
      })
      diag(home, { stage: 'panel', id: 'jingluo-persona' })
    })
  } catch (error) {
    warn(`dsh-go 面板注册失败：${error?.message || error}`)
  }

  return { name, home, section: SECTION_NAME, order: SECTION_ORDER }
}

export default { name, inject, apply, DEFAULTS }
