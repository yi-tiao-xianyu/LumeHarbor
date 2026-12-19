import React, { useEffect, useMemo, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LayoutDashboard,
  Layers3,
  Stethoscope,
  GitCompareArrows,
  History,
  PanelLeft,
  ChevronDown,
  ChevronRight,
  ArrowRight,
  FolderOpen,
  Languages,
  RefreshCw,
  Camera,
  Download,
  ShieldCheck,
  Copy,
  TriangleAlert,
  FileWarning,
  FileText,
  CircleHelp,
  Check,
  CheckCircle2,
  Boxes,
  ArchiveRestore,
  ListChecks,
  PackagePlus,
  LockKeyhole,
  Terminal,
  Monitor,
  Search,
  X,
  FolderSearch,
  Trash2,
  Layers2,
  FileQuestion,
  Info,
  ScanSearch,
  SlidersHorizontal,
  Plus,
  FolderTree,
  Unplug,
  Settings2,
  type LucideIcon,
} from 'lucide-react'
import {
  call,
  compare,
  status,
  scope,
  labels,
  advice,
  matches,
  pretty,
  type Client,
  type Skill,
  type Scan,
  type State,
  type T,
  type Snapshot,
  type Diff,
} from './core'
import logo from './beacon.svg'
import { Manager, SkillActions, Vault, protection, type Request } from './Manage'
import './theme.css'
import './manage.css'
type Page = 'home' | 'skills' | 'issues' | 'diff' | 'history' | 'vault'
type Modal = 'setup' | 'about' | 'save' | 'remove' | 'export' | 'detail' | 'delta'
const empty: State = { snapshots: [], invalid: 0 }
const filePart = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() || p
function App() {
  const [en, English] = useState(false)
  const t: T = (zh, enText) => (en ? enText : zh),
    L = labels(t)
  const [current, setScan] = useState<Scan>()
  const [clients, setClients] = useState<Client[]>([])
  const [state, setState] = useState<State>(empty)
  const [page, go] = useState<Page>('home')
  const [modal, show] = useState<Modal>()
  const [request, ask] = useState<Request>()
  const [batch, multi] = useState(false)
  const [checked, choose] = useState<string[]>([])
  function manage(action: Request) {
    notify('')
    show(undefined)
    ask(action)
  }
  function changed(result: Scan) {
    setScan(result)
    setPreview(undefined)
    choose([])
    multi(false)
    if (request?.operation === 'install') {
      setFilter('all')
      search('')
      list.current?.scrollTo(0, 0)
    }
  }
  const [busy, loading] = useState('scan')
  const [filter, setFilter] = useState('all')
  const [query, search] = useState('')
  const [skill, pick] = useState<Skill>()
  const [choice, select] = useState<Snapshot>()
  const [label, name] = useState('')
  const [reportDir, reportFolder] = useState(''),
    [filename, reportName] = useState(''),
    [saveError, setSaveError] = useState('')
  function prepareReport() {
    call('report')
      .then((r) => {
        reportFolder(r.folder)
        reportName(r.filename)
        setSaveError('')
        show('export')
      })
      .catch(fail)
  }
  const [notice, notify] = useState('')
  const [err, error] = useState('')
  const [other, target] = useState<Scan>()
  const [base, setBase] = useState('')
  const [diffFilter, setDiff] = useState('allDiff')
  const [pair, choosePair] = useState<Diff>()
  const [folderText, folder] = useState('')
  const [candidate, exe] = useState('')
  const [fold, collapse] = useState(false)
  const [limit, more] = useState(100)
  const [preview, setPreview] = useState<Scan>()
  const [startDir, start] = useState('')
  const [defaultClient, setDefaultClient] = useState('')
  const toastTimer = useRef(0),
    list = useRef<HTMLDivElement>(null),
    focus = useRef<HTMLInputElement>(null)
  const initOnce = useRef(false)
  const scan = preview ?? current
  const message: Record<string, string> = {
    missing: t('未找到可用的 Codex，只检查本地文件。', 'No Codex client detected. Showing files only.'),
    protocol: t(
      '无法读取 Codex 清单。检查客户端版本或切换到另一客户端。',
      'Codex did not return a valid catalog. Try another client or version.',
    ),
    timeout: t('Codex 清单请求超时。可稍后重新扫描。', 'Codex timed out. Try another scan.'),
    workspace: t('Codex 未返回此目录的清单。', 'No catalog for this directory.'),
    directory: t('目录不可用，请选择本机已有的文件夹。', 'Choose an existing local directory.'),
    data: t('文件格式不符合预期，无法读取。', 'Unexpected file format.'),
    exists: t(
      '已有同名报告。请选择其他目录，或重新打开导出窗口。',
      'A report already exists. Choose another directory or reopen Export.',
    ),
    filename: t('请检查文件名。', 'Check the filename.'),
    io: t('读写失败，请检查存储权限或换用新文件名。', 'Check permissions and use a new filename.'),
    access: t('无法访问该位置，请检查权限。', 'Access denied. Please check permissions.'),
    unknown: t('操作未完成，请重试。', 'Operation failed. Try again.'),
    busy: t('正在检查，请稍候。', 'A scan is already in progress.'),
    host: t('请使用 LumeHarbor 桌面程序打开。', 'Please open the LumeHarbor desktop app.'),
  }
  const pages: { id: Page; name: string; icon: LucideIcon }[] = [
    { id: 'home', name: t('环境总览', 'Overview'), icon: LayoutDashboard },
    { id: 'skills', name: t('技能库', 'Skills'), icon: Layers3 },
    { id: 'vault', name: t('备份与恢复', 'Backups'), icon: ArchiveRestore },
    { id: 'issues', name: t('诊断中心', 'Diagnostics'), icon: Stethoscope },
    { id: 'diff', name: t('环境对比', 'Compare'), icon: GitCompareArrows },
    { id: 'history', name: t('快照记录', 'Snapshots'), icon: History },
  ]
  const all = scan?.items ?? [],
    count = (tag: string) => all.filter((s) => matches(s, tag)).length
  const known = !!scan && !scan.failure
  const delta = useMemo(() => (current && other ? compare(other, current) : []), [current, other])
  const compactDate = (time: string) => pretty(time).slice(5, 16)
  const note = (msg: string) => {
    notify(msg)
    clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => notify(''), 3600)
  }
  const fail = (e: Error) => {
    error(e.message)
    loading('')
  }
  const visited = (p: Page, keep = false) => {
    choose([])
    multi(false)
    if (!keep) setPreview(undefined)
    go(p)
    show(undefined)
    search('')
    setFilter('all')
    more(100)
    list.current?.scrollTo(0, 0)
  }
  const openSkills = (issue = 'all') => {
    visited('skills', true)
    setFilter(issue)
  }
  const config = () => {
    folder(current?.dir || startDir)
    exe(current?.client?.exe || defaultClient)
    show('setup')
  }
  const copy = (text: string) =>
    call('copy', { text })
      .then(() => note(t('已复制', 'Copied')))
      .catch(fail)
  async function refresh(dir: string, preferred = '', reload = true) {
    show(undefined)
    loading('scan')
    error('')
    try {
      const available = reload ? await call<Client[]>('clients') : clients
      setClients(available)
      const { result, remembered } = await call<{ result: Scan; remembered: boolean }>('scan', {
        dir,
        exe: preferred,
      })
      setScan(result)
      choose([])
      multi(false)
      start(result.dir)
      setDefaultClient(result.client?.exe ?? '')
      setPreview(undefined)
      if (!remembered) note(t('本次目录未能记住', 'Could not save your preferences'))
      if (current?.dir !== result.dir) {
        visited('home')
        target(undefined)
        setBase('')
      } else if (current) note(t('已更新检查结果', 'Results refreshed'))
    } catch (e) {
      fail(e as Error)
    } finally {
      loading('')
    }
  }
  useEffect(() => {
    if (initOnce.current) return
    initOnce.current = true
    call('init')
      .then((i) => {
        English(i.lang === 'en')
        setState(i.state)
        start(i.dir)
        setDefaultClient(i.preferred)
        return refresh(i.dir, i.preferred).then(() => {
          if (i.startSkills) visited('skills')
        })
      })
      .catch(fail)
  }, [])
  useEffect(() => {
    document.documentElement.lang = en ? 'en' : 'zh-CN'
  }, [en])
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (request) return
      if (ev.key === 'Escape') {
        show(undefined)
      }
      if (!modal && !busy && ev.ctrlKey && ev.key.toLowerCase() === 'k') {
        ev.preventDefault()
        openSkills()
        setTimeout(() => focus.current?.focus(), 80)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  useEffect(() => {
    more(100)
    list.current?.scrollTo(0, 0)
  }, [query, filter, diffFilter])
  const save = async () => {
    const next = await call<State>('save', { label })
    setState(next)
    show(undefined)
    note(t('快照已保存，可在「快照记录」中查看', 'Snapshot saved to history'))
  }
  const remove = async () => {
    if (!choice) return
    setState(await call<State>('remove', { key: choice.id }))
    show(undefined)
    if (base === choice.id) {
      target(undefined)
      setBase('')
    }
    setPreview(undefined)
    note(t('快照已移除', 'Snapshot removed'))
  }
  async function chooseBase(key: string, path?: string, client?: string) {
    if (!current) return
    loading('compare')
    error('')
    try {
      let next: Scan
      if (key === 'dir') {
        const dir = path || (await call<string>('choose'))
        if (!dir) return
        next = (await call('compare', { dir, exe: client || current.client?.exe })).result
      } else next = await call<Scan>('load', { key })
      setBase(key)
      target(next)
      setDiff('allDiff')
      visited('diff')
    } catch (e) {
      fail(e as Error)
    } finally {
      loading('')
    }
  }
  const rows = all.filter(
    (s) =>
      matches(s, filter) &&
      [s.name, s.title, s.file].some((x) => x.toLowerCase().includes(query.trim().toLowerCase())),
  )
  const issues: [string, string, LucideIcon, string][] = [
    [
      'error',
      t('Codex 返回了读取错误，检查入口格式', 'Codex reported an error while parsing the entry'),
      FileWarning,
      'red',
    ],
    [
      'absent',
      t('文件存在，当前目录的技能清单未收录', 'Local files missing from the current catalog'),
      FileQuestion,
      'gold',
    ],
    [
      'duplicate',
      t('比较同名入口的来源与文件指纹', 'Review sources and compare entry fingerprints'),
      Copy,
      'gold',
    ],
    [
      'nested',
      t('技能目录内还有其他技能，可能是配套组件', 'A parent directory contains another skill entry'),
      FolderTree,
      'blue',
    ],
    [
      'invalid',
      t('文件头、编码或相对链接需要核对', 'Review headers, encoding or relative links'),
      FileText,
      'gold',
    ],
    ['disabled', t('已识别，客户端标记为禁用', 'Recognized and disabled by the client'), Unplug, 'blue'],
  ]
  function diag(short = false) {
    return (
      <div className={'diagrows ' + (short ? 'short' : '')}>
        {issues.slice(0, short ? 4 : 6).map(([id, desc, Icon, color]) => {
          const n = id === 'duplicate' ? scan!.groups : count(id)
          const breakdown =
            id === 'error' && known && n > 0 && count('header') + count('bom') === n
              ? t('缺少标准文件头 ', 'Missing headers ') +
                count('header') +
                t(' 份，文件头前有 BOM 标记 ', ' · UTF-8 BOM ') +
                count('bom') +
                t(' 份', '')
              : desc
          const unknown = !known && ['error', 'absent', 'disabled'].includes(id)
          return (
            <button
              key={id}
              className="diagrow"
              data-topic={id}
              disabled={unknown || !n}
              onClick={() => openSkills(id)}
            >
              <i className={'tile ' + (n === 0 ? 'gray' : color)}>
                <Icon />
              </i>
              <span className="grow">
                <b>{L[id]}</b>
                <small>{breakdown}</small>
              </span>
              <em className={'badge ' + (n === 0 ? 'gray' : color)}>
                {unknown ? '—' : n + (id === 'duplicate' ? t(' 组', ' groups') : t(' 项', ''))}
              </em>
              <ChevronRight size={15} />
            </button>
          )
        })}
      </div>
    )
  }
  const cards: [string, string, number | string, LucideIcon, string][] = [
    ['local', t('本地技能入口', 'Local entries'), scan?.local ?? 0, Boxes, 'teal'],
    ['listed', t('Codex 已识别', 'Listed by Codex'), known ? scan!.listed : '—', CheckCircle2, 'blue'],
    ['duplicate', t('同名分组', 'Duplicate groups'), scan?.groups ?? 0, Layers2, 'gold'],
    ['error', t('读取报错', 'Load errors'), known ? scan!.errors : '—', FileWarning, 'red'],
  ]
  const detail = (s: Skill) => {
    pick(s)
    show('detail')
  }
  const badge = (s: Skill) => <em className={'badge ' + status(s)}>{L[status(s)]}</em>
  const heading = (name: string, hint: string, extra?: React.ReactNode) => (
    <div className="headline">
      <div className="grow">
        <h2>{name}</h2>
        <p>{hint}</p>
      </div>
      {extra}
    </div>
  )
  const blank = (
    title: string,
    hint: string,
    icon: LucideIcon = ScanSearch,
    button?: React.ReactNode,
  ) => {
    const Icon = icon
    return (
      <div className="empty">
        <i>
          <Icon size={30} />
        </i>
        <h3>{title}</h3>
        <p>{hint}</p>
        {button}
      </div>
    )
  }
  const startSave = () => {
    name('')
    show('save')
  }
  const clientName = (c?: Client | null) =>
    c?.kind === 'desktop' ? t('桌面版内置 CLI', 'Desktop CLI') : 'Codex CLI'
  function home(s: Scan) {
    const extra = count('absent')
    return (
      <>
        <section className="hero">
          <div className="hero-body">
            <div className="hero-meta">
              <span className={'dot ' + (known ? '' : 'warn')} />
              {known ? t('检查完成', 'Scan complete') : t('仅文件检查', 'File scan only')}
              <span className="bar" /> {pretty(s.time)}
            </div>
            <h1>
              {known
                ? s.errors
                  ? t(s.errors + ' 个技能入口读取失败', s.errors + ' skill load errors')
                  : t('技能清单读取完成', 'Skill catalog loaded')
                : t('已完成本地文件检查', 'Local files inspected')}
            </h1>
            <p>
              {known
                ? t(
                    '已启用 ' + s.enabled + ' 个技能，另有 ' + extra + ' 份入口未出现在清单中。',
                    s.enabled + ' enabled skills. ' + extra + ' local entries not listed.',
                  )
                : t('客户端清单不可用，识别和启用状态待验证。', 'Client status could not be verified.')}
            </p>
            <button className="primary" onClick={() => visited('issues')}>
              {t('查看诊断', 'View diagnostics')}
              <ArrowRight size={16} />
            </button>
          </div>
        </section>
        <div className="stats">
          {cards.map(([id, text, value, Icon, color]) => (
            <button
              key={id}
              data-metric={id}
              className="card stat"
              disabled={value === '—'}
              onClick={() => openSkills(id)}
            >
              <span className={'tile ' + color}>
                <Icon size={21} />
              </span>
              <span className="grow">
                <small>{text}</small>
                <strong>{value}</strong>
              </span>
              <ChevronRight size={15} />
            </button>
          ))}
        </div>
        <div className="grid">
          <section className="card">
            <div className="sectionhead">
              <h3>{t('诊断摘要', 'Diagnostics')}</h3>
              <button className="link" onClick={() => visited('issues')}>
                {t('查看全部', 'View all')}
                <ArrowRight size={14} />
              </button>
            </div>
            {diag(true)}
          </section>
          <section className="card clients">
            <div className="sectionhead">
              <h3>{t('本机客户端', 'Local clients')}</h3>
              <button className="link" onClick={config}>
                {t('切换', 'Switch')}
                <ChevronDown size={14} />
              </button>
            </div>
            {clients.length ? (
              clients.slice(0, 3).map((c) => (
                <button
                  className="client"
                  key={c.exe}
                  title={c.exe}
                  onClick={() => {
                    config()
                    exe(c.exe)
                  }}
                >
                  <i className="appIcon">{c.kind === 'desktop' ? <Monitor /> : <Terminal />}</i>
                  <span className="grow">
                    <b>{clientName(c)}</b>
                    <small>{c.version ? 'v' + c.version : t('版本未知', 'Unknown version')}</small>
                  </span>
                  {c.exe === s.client?.exe && <em className="badge teal">{t('当前', 'Active')}</em>}
                </button>
              ))
            ) : (
              <p className="explain">{t('未检测到 codex.exe', 'codex.exe not found')}</p>
            )}
            <div className="sources">
              <div>
                <b>{t('入口来源', 'Entry sources')}</b>
                <span>{s.local}</span>
              </div>
              <div className="stack">
                {['user', 'system', 'repo', 'plugin', 'other'].map((k, i) => (
                  <i
                    key={k}
                    className={'c' + i}
                    style={{ flex: all.filter((x) => scope(x) === k && x.local).length }}
                  />
                ))}
              </div>
              <div className="legend">
                {['user', 'system', 'repo', 'plugin', 'other'].map((k, i) => {
                  const n = all.filter((x) => scope(x) === k && x.local).length
                  return n ? (
                    <span key={k}>
                      <i className={'c' + i} />
                      {L[k]} {n}
                    </span>
                  ) : null
                })}
              </div>
            </div>
          </section>
        </div>
      </>
    )
  }
  function skills() {
    const selectable = (s: Skill) => !!(s.manageable || s.switchable)
    const selected = all.filter((s) => checked.includes(s.file) && selectable(s))
    const eligible = rows.filter((r) => (filter === 'switchOnly' ? r.switchable : r.manageable))
    const limited = selected.some((s) => !s.manageable)
    const toggleRow = (r: Skill) => {
      if (selectable(r))
        choose(checked.includes(r.file) ? checked.filter((p) => p !== r.file) : [...checked, r.file])
    }
    return (
      <>
        {!preview && (
          <div className="headline skill-title">
            <div className="grow">
              <h2>{t('技能管理', 'Manage skills')}</h2>
              <p>
                {t('共', 'Total')} {all.length} {t('项', 'skills')} · {t('可管理文件', 'File controls')}{' '}
                {count('manageable')} · {t('仅可启停', 'Switch only')} {count('switchOnly')} ·{' '}
                {t('已启用', 'Enabled')} {count('enabled')} · {t('已禁用', 'Disabled')}{' '}
                {count('disabled')}
              </p>
            </div>
            <button
              className="ghost"
              data-id="batch"
              onClick={() => {
                choose([])
                multi(!batch)
              }}
            >
              {batch ? <X /> : <ListChecks />}
              {batch ? t('退出批量', 'Exit bulk mode') : t('批量管理', 'Bulk actions')}
            </button>
            {!batch && (
              <button
                className="primary"
                data-op="install"
                onClick={() => manage({ operation: 'install' })}
              >
                <PackagePlus />
                {t('安装技能', 'Install skills')}
              </button>
            )}
          </div>
        )}
        <section className="card library">
          {batch && !preview && (
            <div className="batchbar">
              <label>
                <input
                  type="checkbox"
                  data-id="check-all"
                  checked={eligible.length > 0 && eligible.every((r) => checked.includes(r.file))}
                  disabled={!eligible.length}
                  onChange={(e) => choose(e.target.checked ? eligible.map((r) => r.file) : [])}
                />
                {filter === 'switchOnly'
                  ? t('全选仅可启停项', 'Select switch-only')
                  : t('全选可管理文件项', 'Select file controls')}
              </label>
              <span className="grow">
                {t('已选', 'Selected')} {selected.length}
              </span>
              <SkillActions batch skills={selected} t={t} manage={manage} />
            </div>
          )}
          <div className="tools">
            <div className="search">
              <Search size={17} />
              <input
                autoComplete="off"
                ref={focus}
                data-id="search"
                placeholder={t('搜索名称、描述或路径', 'Search name, description or path')}
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {query ? (
                <button onClick={() => search('')}>
                  <X size={15} />
                </button>
              ) : (
                <kbd>Ctrl K</kbd>
              )}
            </div>
            <div className="selectbox">
              <SlidersHorizontal size={15} />
              <select
                aria-label={t('筛选', 'Filter')}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                {[
                  'all',
                  ...(!preview ? ['manageable', 'switchOnly'] : []),
                  'local',
                  'listed',
                  'enabled',
                  'error',
                  'header',
                  'bom',
                  'absent',
                  'duplicate',
                  'changed',
                  'nested',
                  'invalid',
                  'link',
                  'disabled',
                ].map((k) => (
                  <option key={k} value={k}>
                    {L[k]} ({count(k)})
                  </option>
                ))}
              </select>
              <ChevronDown size={14} />
            </div>
          </div>
          <div className="hint">
            <Info size={15} />
            {batch && limited
              ? t(
                  '已选择仅可启停的技能。取消勾选后，其他技能就能备份或卸载。',
                  'Deselect switch-only entries to back up or uninstall the others.',
                )
              : filter === 'duplicate' || filter === 'changed'
                ? t(
                    '同名不代表内容重复。点击条目比较来源、嵌套关系和文件指纹。',
                    'Names can match even if content differs. Open an entry to compare fingerprints.',
                  )
                : t(
                    preview
                      ? '这是历史记录，仅供查看。'
                      : batch
                        ? '受保护的入口已锁定。取消全选会清空选择。'
                        : '点击技能查看详情。带锁的入口仅供查看，「仅可启停」的目录由其他工具管理。',
                    preview
                      ? 'Snapshots are read only.'
                      : batch
                        ? 'Protected entries are locked. Uncheck all to clear your selection.'
                        : 'Open a skill for details. Locked entries are read only. Switch controls leave protected folders alone.',
                  )}
            <span className="grow" />
            <b>
              {rows.length} {t('项', 'items')}
            </b>
          </div>
          <div className="tbl rowhead">
            <span>{t('技能 / 入口路径', 'Skill / Path')}</span>
            <span>{t('来源', 'Source')}</span>
            <span>{t('客户端状态', 'Client status')}</span>
            <span>{t('检查提示', 'Findings')}</span>
            <span />
          </div>
          {rows.slice(0, limit).map((r) => (
            <button
              className={'tbl row ' + (batch && checked.includes(r.file) ? 'picked' : '')}
              key={r.file}
              onClick={() => (batch ? toggleRow(r) : detail(r))}
              aria-pressed={batch ? checked.includes(r.file) : undefined}
              disabled={batch && !selectable(r)}
            >
              <span className="name">
                <b>
                  {batch && selectable(r) && (
                    <span className="tick">{checked.includes(r.file) && <Check size={12} />}</span>
                  )}
                  {!selectable(r) && !preview && <LockKeyhole className="locked" size={13} />}
                  {r.name}
                </b>
                <small dir="rtl" title={r.file}>
                  {'\u200e' + r.file}
                </small>
              </span>
              <span>{L[scope(r)] || r.scope}</span>
              <span>{badge(r)}</span>
              <span className="chips">
                {!preview && !r.manageable && (r.switchable || r.restriction) && (
                  <small className="scope-limit" title={protection(r, t)}>
                    {r.switchable ? t('仅可启停', 'Switch only') : t('仅供查看', 'View only')}
                  </small>
                )}
                {r.flags
                  .filter((f) => !['error', 'absent', 'disabled'].includes(f))
                  .slice(0, 2)
                  .map((f) => (
                    <small key={f}>{L[f]}</small>
                  ))}
                {(preview || r.manageable || (!r.switchable && !r.restriction)) &&
                  r.flags.every((f) => ['error', 'absent', 'disabled'].includes(f)) &&
                  '—'}
              </span>
              <ChevronRight size={15} />
            </button>
          ))}
          {rows.length === 0 &&
            blank(
              t('没有符合条件的条目', 'No matching entries'),
              t('试试其他关键字或筛选条件。', 'Try another filter or search term.'),
              Search,
              <button className="ghost" onClick={() => openSkills()}>
                {t('清空筛选', 'Reset filters')}
              </button>,
            )}
          {limit < rows.length && (
            <button className="load" onClick={() => more(limit + 100)}>
              {t('显示更多', 'Show more')} ({rows.length - limit})
            </button>
          )}
        </section>
      </>
    )
  }
  function history() {
    return (
      <>
        {heading(
          t('快照记录', 'Snapshots'),
          t(
            '快照留在本机，记录入口路径、名称、指纹与识别状态，不保存正文。',
            'Local snapshots keep paths, names, fingerprints and status, without file contents.',
          ),
          <button className="primary" onClick={startSave}>
            <Plus />
            {t('保存快照', 'Save snapshot')}
          </button>,
        )}
        {state.invalid > 0 && (
          <div className="warning">
            {t('未能读取的历史记录', 'Unreadable snapshots')} · {state.invalid}
          </div>
        )}
        <section className="card">
          {!state.snapshots.length
            ? blank(
                t('还没有快照', 'No snapshots yet'),
                t(
                  '保存当前检查结果，方便在更新后对比变化。',
                  'Save the current results for a later comparison.',
                ),
                Camera,
                <button className="ghost" onClick={startSave}>
                  {t('创建第一份快照', 'Create your first snapshot')}
                </button>,
              )
            : state.snapshots.map((s) => (
                <div className="snap" key={s.id}>
                  <i className="tile teal">
                    <Camera />
                  </i>
                  <div className="grow">
                    <b>{s.label || filePart(s.dir)}</b>
                    <small>
                      {pretty(s.time)} · {t('本地', 'Local')} {s.local} · {t('识别', 'Listed')}{' '}
                      {s.failure ? '—' : s.listed} · {t('报错', 'Errors')} {s.failure ? '—' : s.errors}
                    </small>
                    <small className="truncate" title={s.dir}>
                      {s.dir}
                    </small>
                  </div>
                  <button
                    className="ghost"
                    onClick={async () => {
                      try {
                        const saved = await call<Scan>('load', { key: s.id })
                        visited('skills')
                        setPreview(saved)
                      } catch (e) {
                        fail(e as Error)
                      }
                    }}
                  >
                    {t('查看', 'View')}
                  </button>
                  <button className="ghost" onClick={() => chooseBase(s.id)}>
                    <GitCompareArrows />
                    {t('对比', 'Compare')}
                  </button>
                  <button
                    className="icon remove"
                    title={t('删除快照', 'Delete snapshot')}
                    onClick={() => {
                      select(s)
                      show('remove')
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
        </section>
      </>
    )
  }
  function diff(s: Scan) {
    const visible = delta.filter((d) =>
      diffFilter === 'allDiff' ? d.type !== 'same' : d.type === diffFilter,
    )
    const newer = clients.find((c) => c.exe !== s.client?.exe)
    return (
      <>
        {heading(
          t('对比检查结果', 'Compare inspections'),
          t(
            '从对照环境到当前环境，核对入口内容和识别状态的变化。',
            'See what changed from a previous or alternate environment to the current one.',
          ),
        )}
        <div className="pair">
          <div className="card comparison">
            <small>{t('对照环境', 'Baseline')}</small>
            <b className="truncate" title={other?.dir}>
              {other ? other.dir : t('选择一份检查结果', 'Select a baseline')}
            </b>
            <small>
              {other
                ? (other.client ? clientName(other.client) + ' · ' : '') + pretty(other.time)
                : t('可选另一目录、客户端或历史快照', 'Choose a folder, client or snapshot')}
            </small>
            <div className="actions">
              <button className="ghost" onClick={() => chooseBase('dir')}>
                <FolderOpen />
                {t('选择目录', 'Folder')}
              </button>
              <button className="ghost" onClick={() => visited('history')}>
                <History />
                {t('历史快照', 'Snapshots')}
              </button>
              {newer && (
                <button
                  className="ghost"
                  title={newer.exe}
                  onClick={() => chooseBase('dir', s.dir, newer.exe)}
                >
                  {clientName(newer)}
                </button>
              )}
            </div>
          </div>
          <ArrowRight />
          <div className="card comparison tinted">
            <small>{t('当前环境', 'Current')}</small>
            <b className="truncate" title={s.dir}>
              {s.dir}
            </b>
            <small>
              {s.client ? clientName(s.client) + ' ' + s.client.version + ' · ' : ''}
              {pretty(s.time)}
            </small>
            <div className="actions">
              <button className="ghost" onClick={config}>
                <Settings2 />
                {t('切换环境', 'Switch')}
              </button>
            </div>
          </div>
        </div>
        {other ? (
          <section className="card">
            {other.failure && (
              <div className="warning">
                <TriangleAlert />
                {t('对照环境', 'Baseline')} · {message[other.failure] || message.protocol}
              </div>
            )}
            <div className="hint">
              {base === 'dir' ? t('文件夹对比', 'Folder comparison') : t('历史快照', 'Snapshot')} ·{' '}
              {t(
                '按路径匹配，项目内使用相对路径。仅比较 SKILL.md 内容。',
                'Matched by path, relative within projects. Content checks only cover SKILL.md.',
              )}
            </div>
            <div className="tabs">
              {['allDiff', 'new', 'removed', 'modified', 'status', 'unverified', 'same'].map((k) => (
                <button key={k} className={k === diffFilter ? 'selected' : ''} onClick={() => setDiff(k)}>
                  {L[k]}{' '}
                  {delta.filter((d) => (k === 'allDiff' ? d.type !== 'same' : d.type === k)).length}
                </button>
              ))}
            </div>
            {!visible.length
              ? blank(
                  t('此分类没有差异记录', 'No results in this category'),
                  t('可以选择其他分类，或更换对照环境。', 'Try another category or comparison.'),
                  CheckCircle2,
                )
              : visible.slice(0, limit).map((d) => (
                  <button
                    className="delta"
                    key={d.key}
                    onClick={() => {
                      choosePair(d)
                      show('delta')
                    }}
                  >
                    <span className="grow name">
                      <b>{(d.after ?? d.before)!.name}</b>
                      <small>{(d.after ?? d.before)!.file}</small>
                    </span>
                    <span className="badge blue">{L[d.type]}</span>
                    <ChevronRight size={15} />
                  </button>
                ))}
            {limit < visible.length && (
              <button className="load" onClick={() => more(limit + 100)}>
                {t('显示更多', 'Show more')}
              </button>
            )}
          </section>
        ) : (
          <section className="card">
            {blank(
              t('等待选择对照环境', 'Choose a baseline'),
              t(
                '可以比较两个工作目录，或者检查更新前后的变化。',
                'Compare workspaces or review changes after an update.',
              ),
              GitCompareArrows,
            )}
          </section>
        )}
      </>
    )
  }

  function overlay() {
    if (!modal) return null
    const drawer = modal === 'detail' || modal === 'delta'
    const titles = {
      setup: t('工作环境', 'Workspace'),
      save: t('保存本地快照', 'Save local snapshot'),
      export: t('导出脱敏报告', 'Export anonymous report'),
      remove: t('删除快照', 'Delete snapshot'),
      about: t('关于灯港', 'About LumeHarbor'),
      detail: t('技能详情', 'Skill details'),
      delta: t('对比详情', 'Comparison details'),
    }
    const close = () => show(undefined)
    const control = (text: string, handler: () => any, disabled = false) => (
      <div className="actions end">
        <button className="ghost" onClick={close}>
          {t('取消', 'Cancel')}
        </button>
        <button
          disabled={disabled}
          className={'primary ' + (modal === 'remove' ? 'danger' : '')}
          onClick={() =>
            Promise.resolve(handler()).catch((e) => {
              close()
              fail(e)
            })
          }
        >
          {text}
        </button>
      </div>
    )
    const pathBlock = (s: Skill) => (
      <>
        <div className="path">
          <code>{s.file}</code>
          <button title={t('复制路径', 'Copy path')} className="icon" onClick={() => copy(s.file)}>
            <Copy />
          </button>
        </div>
        <small className="mono">
          SHA-256 · {s.digest ? s.digest.slice(0, 16) + '…' : '—'} · {(s.bytes / 1024).toFixed(1)} KiB
        </small>
      </>
    )
    const siblings = all.filter(
      (s) => s.name.toLowerCase() === skill?.name.toLowerCase() && s.file !== skill.file,
    )
    const tips = advice(t)
    return (
      <div
        className={'backdrop ' + (drawer ? 'right' : '')}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) close()
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={titles[modal]}
          className={'dialog ' + (drawer ? 'drawer' : '')}
        >
          <div className="sectionhead">
            <h3>{titles[modal]}</h3>
            <button className="icon" onClick={close} title={t('关闭', 'Close')}>
              <X />
            </button>
          </div>
          <div className="dialogbody">
            {modal === 'about' && (
              <>
                <div className="identity">
                  <img src={logo} />
                  <div>
                    <h2>LumeHarbor</h2>
                    <p>v0.2.1 · Windows x64</p>
                  </div>
                </div>
                <p>
                  {t(
                    '检查仅在本机进行。确认预览后，灯港可写入技能并通过 Codex 修改启停状态。只在选择 GitHub 来源时下载公开仓库。',
                    'Inspection is local. Confirm a preview to change files and Codex settings. GitHub imports download a public repository.',
                  )}
                </p>
                <h4>{t('检查范围', 'Coverage')}</h4>
                <p>
                  {t(
                    '扫描用户和项目的技能目录，补充所选 Codex 清单中的入口。桌面版检查的是内置命令行程序，不读取正在进行的对话。',
                    'Scans user and project skill folders plus entries returned by Codex. Desktop checks use its bundled CLI, without reading live conversations.',
                  )}
                </p>
                <h4>{t('本地数据', 'Local data')}</h4>
                <p>
                  {t(
                    '偏好、快照、备份和窗口缓存保存在',
                    'Preferences, snapshots, backups and WebView cache live in',
                  )}{' '}
                  <code>%LOCALAPPDATA%\LumeHarbor</code>
                  {t('。', '. ')}
                  {t(
                    '快照用于对比 SKILL.md。文件备份可还原技能目录，「仅启停」记录只能恢复开关。',
                    'Snapshots compare SKILL.md. File backups restore folders. Switch-only records restore the enabled state.',
                  )}
                </p>
                <button className="ghost" onClick={close}>
                  {t('知道了', 'Close')}
                </button>
              </>
            )}
            {modal === 'setup' && (
              <>
                <h4>{t('工作目录', 'Working directory')}</h4>
                <div className="combo">
                  <input
                    aria-label={t('目录路径', 'Folder path')}
                    value={folderText}
                    onChange={(e) => folder(e.target.value)}
                  />
                  <button
                    title={t('浏览', 'Browse')}
                    className="ghost"
                    onClick={async () => {
                      const d = await call('choose').catch(fail)
                      if (d) folder(d)
                    }}
                  >
                    <FolderOpen />
                  </button>
                </div>
                <p>
                  {t(
                    '只检查该目录相关的技能入口，无需把整个项目导入灯港。',
                    'Only skill locations related to this folder are checked.',
                  )}
                </p>
                <h4>{t('选择 Codex 客户端', 'Select Codex client')}</h4>
                {clients.map((c) => (
                  <button
                    className={'option ' + (candidate === c.exe ? 'selected' : '')}
                    key={c.exe}
                    onClick={() => exe(c.exe)}
                  >
                    <span className="grow">
                      <b>
                        {clientName(c)} · {c.version || '—'}
                      </b>
                      <small>
                        {c.package ? t('桌面安装包 ', 'Desktop build ') + c.package + ' · ' : ''}
                        {c.exe}
                      </small>
                    </span>
                    {candidate === c.exe && <CheckCircle2 size={18} />}
                  </button>
                ))}
                <p>
                  {clients.length
                    ? t(
                        '桌面版使用内置 CLI 独立检查，不代表已打开的会话。',
                        'The desktop CLI is checked separately from any open session.',
                      )
                    : message.missing}
                </p>
                {control(
                  t('检查此环境', 'Scan workspace'),
                  () => refresh(folderText.trim().replace(/^"|"$/g, ''), candidate),
                  !folderText.trim(),
                )}
              </>
            )}
            {modal === 'save' && (
              <>
                <p>
                  {t(
                    '保存当前目录的检查结果，方便之后对比。快照包含路径和名称，仅保存在本机。',
                    'Save the current result for comparison. Snapshots include paths and names and stay on this device.',
                  )}
                </p>
                <h4>{t('快照名称（可选）', 'Snapshot name (optional)')}</h4>
                <input
                  className="wide"
                  autoFocus
                  value={label}
                  maxLength={64}
                  placeholder={filePart(current?.dir || '') + ' · ' + compactDate(current!.time)}
                  onChange={(e) => name(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) save().catch(fail)
                  }}
                />
                {control(t('保存快照', 'Save snapshot'), save)}
              </>
            )}
            {modal === 'remove' && choice && (
              <>
                <p>
                  {t(
                    '只删除这份本地快照，原有技能和配置保持不变。此操作无法撤销。',
                    'Only this snapshot will be removed. This cannot be undone. Your configuration and skills remain untouched.',
                  )}
                </p>
                <b>
                  {choice.label || choice.dir} · {pretty(choice.time)}
                </b>
                {control(t('确认删除', 'Delete'), remove)}
              </>
            )}
            {modal === 'export' && (
              <>
                <p>
                  {t(
                    '导出为 Markdown 文件，只包含日期、汇总数量和检查范围。自动生成文件名，保留已有报告。',
                    'Save a Markdown report with the date, aggregate counts and coverage. Existing files are preserved.',
                  )}
                </p>
                <div className="hint">
                  <ShieldCheck />
                  {t(
                    '不含路径、技能名称、正文、账号或日志。',
                    'No paths, names, file contents, accounts or logs.',
                  )}
                </div>
                <h4>{t('保存目录', 'Destination folder')}</h4>
                <div className="combo">
                  <input
                    data-id="report-dir"
                    aria-label={t('保存目录', 'Destination folder')}
                    value={reportDir}
                    onChange={(e) => reportFolder(e.target.value)}
                  />
                  <button
                    className="ghost"
                    title={t('浏览', 'Browse')}
                    onClick={async () => {
                      let path = await call('choose').catch(fail)
                      if (path) reportFolder(path)
                    }}
                  >
                    <FolderOpen />
                  </button>
                </div>
                <div className="path">
                  <code>{filename}</code>
                </div>
                {saveError && (
                  <div role="alert" className="warning">
                    {message[saveError] || message.unknown}
                  </div>
                )}
                {control(
                  t('导出报告', 'Export report'),
                  async () => {
                    try {
                      let file = await call('export', {
                        dir: reportDir.trim().replace(/^"|"$/g, ''),
                        filename,
                      })
                      close()
                      note(t('已导出至 ', 'Saved to ') + file)
                    } catch (e) {
                      setSaveError((e as Error).message)
                    }
                  },
                  !reportDir.trim(),
                )}
              </>
            )}
            {modal === 'detail' && skill && (
              <>
                <h2>{skill.name}</h2>
                <div className="actions">
                  {badge(skill)}
                  <span className="badge gray">{L[scope(skill)] || skill.scope}</span>
                  {preview && <span className="badge gold">{t('历史快照', 'Snapshot')}</span>}
                </div>
                {!preview && <SkillActions t={t} skills={[skill]} manage={manage} />}
                {skill.title && <p className="description">{skill.title}</p>}
                <h4>{t('本地入口', 'Local entry')}</h4>
                {pathBlock(skill)}
                <h4>{t('验证状态', 'Verification')}</h4>
                <div className="facts">
                  <span>{t('文件可访问', 'Local file')}</span>
                  <b>{skill.local ? t('存在', 'Found') : L.unknown}</b>
                  <span>{t('客户端清单', 'Client catalog')}</span>
                  <b>{L[status(skill)]}</b>
                  <span>{t('会话实际调用', 'Used in a session')}</span>
                  <b>{L.unknown}</b>
                </div>
                <p>
                  {t(
                    '灯港不读取聊天记录，也不根据启用状态推断调用情况。',
                    'Chat history is not read. Enablement does not prove execution.',
                  )}
                </p>
                {skill.flags.length > 0 && <h4>{t('检查提示', 'Findings')}</h4>}
                {skill.flags.map((k) => (
                  <div className="finding" key={k}>
                    <b>{L[k]}</b>
                    <p>{tips[k]}</p>
                    {k === 'link' &&
                      skill.missing?.map((path) => (
                        <small className="mono" key={path}>
                          {path}
                        </small>
                      ))}
                  </div>
                ))}
                {siblings.length > 0 && (
                  <>
                    <h4>{t('其他同名入口', 'Other entries with this name')}</h4>
                    {siblings.map((x) => (
                      <button
                        key={x.file}
                        className="sibling"
                        onClick={(e) => {
                          pick(x)
                          e.currentTarget.closest('.dialogbody')?.scrollTo(0, 0)
                        }}
                      >
                        <span className="grow">
                          <b>
                            {!x.digest || !skill.digest
                              ? L.unknown
                              : x.digest === skill.digest
                                ? t('入口文件相同', 'Same entry file')
                                : t('入口文件不同', 'Different entry file')}
                          </b>
                          <small>{x.file}</small>
                        </span>
                        <ChevronRight size={15} />
                      </button>
                    ))}
                  </>
                )}
              </>
            )}
            {modal === 'delta' && pair && (
              <>
                <h2>{(pair.after ?? pair.before)!.name}</h2>
                <span className="badge blue">{L[pair.type]}</span>
                {[pair.before, pair.after].map((x, i) => (
                  <div key={i}>
                    <h4>{i ? t('当前环境', 'Current') : t('对照环境', 'Baseline')}</h4>
                    {x ? (
                      <>
                        {badge(x)}
                        {pathBlock(x)}
                        <p>{x.flags.map((f) => L[f]).join(' · ')}</p>
                      </>
                    ) : (
                      <p>{t('本次清单中没有此路径。', 'Path not in this inventory.')}</p>
                    )}
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    )
  }
  return (
    <div className={'shell ' + (fold ? 'fold' : '')}>
      <aside inert={!!modal || !!busy || !!request}>
        <div className="brand">
          <img src={logo} alt="" />
          <div>
            <strong>LumeHarbor</strong>
            <small>{t('灯港', 'Local diagnostics')}</small>
          </div>
        </div>
        <nav>
          {pages.map(({ id, name, icon: Icon }) => (
            <button
              title={name}
              className={id === page ? 'active' : ''}
              key={id}
              data-page={id}
              onClick={() => visited(id)}
            >
              <Icon />
              <span>{name}</span>
              {id === 'history' && state.snapshots.length > 0 && <em>{state.snapshots.length}</em>}
            </button>
          ))}
        </nav>
        <div className="sidebottom">
          <div className="readonly">
            <ShieldCheck />
            <div>
              <b>{t('本地管理', 'Local controls')}</b>
              <small>{t('写入前预览并确认', 'Review before changes')}</small>
            </div>
          </div>
          <button className="about" title={t('关于灯港', 'About')} onClick={() => show('about')}>
            <CircleHelp />
            <span>{t('关于灯港', 'About')}</span>
            <small>v0.2.1</small>
          </button>
        </div>
      </aside>
      <main inert={!!modal || !!request}>
        <header>
          <button
            title={t('收起或展开侧栏', 'Toggle sidebar')}
            className="icon foldbtn"
            onClick={() => collapse(!fold)}
          >
            <PanelLeft />
          </button>
          <b className="pageName">{pages.find((x) => x.id === page)?.name}</b>
          <span className="divider" />
          <button className="workspace" data-id="workspace" title={scan?.dir} onClick={config}>
            <FolderOpen size={17} />
            <span dir="rtl">{'\u200e' + (scan?.dir || startDir || t('工作目录', 'Workspace'))}</span>
            <ChevronDown size={14} />
          </button>
          <div className="grow" />
          <button
            className="lang"
            data-id="lang"
            title={en ? '简体中文' : 'English'}
            onClick={() => {
              notify('')
              English(!en)
              call('lang', { lang: en ? 'zh' : 'en' }).catch(fail)
            }}
          >
            <Languages size={17} />
            {en ? '中文' : 'EN'}
          </button>
          <button
            className="ghost topaction"
            title={t('导出报告', 'Export report')}
            disabled={!current || !!busy || !!preview}
            onClick={prepareReport}
          >
            <Download />
            <span>{t('导出报告', 'Export')}</span>
          </button>
          <button
            className="ghost topaction"
            title={t('保存快照', 'Save snapshot')}
            disabled={!current || !!busy || !!preview}
            onClick={startSave}
          >
            <Camera />
            <span>{t('保存快照', 'Snapshot')}</span>
          </button>
          <button
            className="primary topaction"
            data-id="refresh"
            disabled={!!busy}
            onClick={() => refresh(current?.dir || startDir, current?.client?.exe)}
          >
            <RefreshCw className={busy ? 'rotate' : ''} />
            {t('重新扫描', 'Rescan')}
          </button>
        </header>
        <div className="scroll" ref={list}>
          <div className="content">
            {err && (
              <div role="alert" className="warning">
                <TriangleAlert />
                {message[err] || message.unknown}
                <span className="grow" />
                <button onClick={config}>{t('更换目录', 'Select folder')}</button>
                <button className="icon" onClick={() => error('')}>
                  <X />
                </button>
              </div>
            )}
            {preview && (
              <div className="hint">
                <History />
                {t('正在查看快照', 'Viewing snapshot')} · {pretty(preview.time)}
                <span className="grow" />
                <button className="link" onClick={() => visited('history')}>
                  {t('返回记录', 'Back')}
                </button>
              </div>
            )}
            {scan?.failure && (
              <div className="warning">
                <TriangleAlert />
                {message[scan.failure] || message.protocol}
              </div>
            )}
            {!!scan?.skipped && (
              <div className="warning">
                <Info />
                {t(
                  '因权限、链接或扫描限制跳过的目录',
                  'Folders skipped due to limits, access or links',
                )}{' '}
                · {scan.skipped}
              </div>
            )}
            {scan ? (
              <>
                {page === 'home' && home(scan)}
                {page === 'skills' && skills()}
                {page === 'issues' && (
                  <>
                    {heading(
                      t('诊断结果', 'Findings'),
                      t(
                        '同一个入口可能同时符合多项检查。点击任意分类查看具体文件。',
                        'One entry can match several checks. Select a category to inspect entries.',
                      ),
                    )}
                    <section className="card">{diag()}</section>
                    <div className="hint">
                      <Info size={16} />
                      {t(
                        '未列出与读取报错分开统计。嵌套目录和重复名称可能是作者有意安排。',
                        'Unlisted entries are counted separately from errors. Nested and repeated names may be intentional.',
                      )}
                    </div>
                  </>
                )}
                {page === 'diff' && diff(scan)}
                {page === 'history' && history()}
                {page === 'vault' && (
                  <Vault
                    key={scan.time}
                    t={t}
                    manage={manage}
                    copy={copy}
                    skillsPage={() => {
                      visited('skills')
                      multi(true)
                    }}
                  />
                )}
              </>
            ) : (
              !busy &&
              blank(
                t('暂无检查结果', 'No inspection yet'),
                t('选择本机项目目录开始检查。', 'Choose a local workspace to start.'),
                FolderSearch,
                <button className="primary" onClick={config}>
                  {t('选择工作目录', 'Choose workspace')}
                </button>,
              )
            )}
          </div>
        </div>
        {busy && (
          <div className="loading">
            <div>
              <img src={logo} />
              <h3>{t('正在核对环境', 'Inspecting your environment')}</h3>
              <p>
                {t('读取本地入口并查询 Codex 技能清单', 'Checking local entries and the Codex catalog')}
              </p>
              <div className="progress" />
            </div>
          </div>
        )}
      </main>
      {overlay()}
      {request && current && (
        <Manager
          request={request}
          t={t}
          dir={current.dir}
          onClose={() => ask(undefined)}
          onDone={changed}
          toVault={() => visited('vault')}
        />
      )}
      {notice && (
        <div className="toast" role="status">
          <Check size={16} />
          {notice}
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
