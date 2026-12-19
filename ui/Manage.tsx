import { useEffect, useRef, useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowDownToLine,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  CirclePower,
  CloudDownload,
  FileArchive,
  FolderOpen,
  FolderPlus,
  History,
  Info,
  LoaderCircle,
  PackageCheck,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react'
import { call, pretty, type T, type Skill, type Scan } from './core'

type Op = 'install' | 'update' | 'enable' | 'disable' | 'backup' | 'uninstall' | 'restore'
type Backup = {
  id: string
  file: string
  name: string
  time: string
  reason: Op
  stateOnly: boolean
  count: number
  bytes: number
  enabled: boolean | null
}
type VaultData = { items: Backup[]; invalid: number; folder: string }
type Choice = { entry: string; name: string; title: string; count: number; bytes: number }
type Bundle = { id: string; source: string; single: boolean; choices: Choice[] }
type Item = {
  name: string
  file: string
  enabled: boolean | null
  desired: boolean | null
  count: number
  bytes: number
  added: string[]
  changed: string[]
  removed: string[]
  localEdits: boolean
  nested: boolean
  duplicate: boolean
  saveFirst: boolean
  normalized: boolean
  stateOnly: boolean
  originInvalid: boolean
  companionsUnverified: boolean
}
type Plan = { id: string; items: Item[] }
type Completed = {
  scan: Scan
  items: { name: string; file: string; error: string | null; backupId: string | null }[]
}
export type Request = { operation: Op; skills?: Skill[]; backup?: Backup }
export type Manage = (r: Request) => void

const size = (n: number) =>
  n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB'
function verbs(t: T) {
  return {
    install: t('安装', 'Install'),
    update: t('更新', 'Update'),
    enable: t('启用', 'Enable'),
    disable: t('禁用', 'Disable'),
    backup: t('备份', 'Back up'),
    uninstall: t('卸载', 'Uninstall'),
    restore: t('恢复', 'Restore'),
  }
}
function enabledLabel(value: boolean | null, t: T) {
  return value == null
    ? t('未验证', 'Unverified')
    : value
      ? t('已启用', 'Enabled')
      : t('已禁用', 'Disabled')
}
function explain(code: string, t: T) {
  const messages: Record<string, string> = {
    protected: t(
      '该位置受保护。仅能操作当前工作区或个人目录下的独立技能。恢复项目技能前请切回原工作区。',
      'Protected location. Choose an independent user or workspace skill. To restore a project skill, switch back to its workspace.',
    ),
    stateMismatch: t(
      '备份对应的入口文件已经改变。请核对当前技能，手动选择需要的启停状态。',
      'This switch record belongs to a different entry version. Check the skill and set its current state manually.',
    ),
    git: t(
      '目录内有 Git 记录。请重新扫描，只调整启停状态。',
      'Git data found. Rescan to use switch controls only.',
    ),
    conflict: t(
      '目标目录已存在或选择的技能重名。若想替换已有内容，请打开原技能并选择「更新」。',
      'The destination exists or names collide. To replace a skill, open its details and choose Update.',
    ),
    noSkill: t(
      '没有找到有效的 SKILL.md。请检查文件头里是否有 name 和 description。',
      'No valid SKILL.md found. Check the name and description fields in the header.',
    ),
    same: t('已是目标状态，没有需要写入的变化。', 'Already up to date. No changes needed.'),
    stale: t(
      '文件或启停状态有变化。请关闭窗口，重新扫描后再预览。',
      'Files or state changed. Close this dialog, rescan and preview again.',
    ),
    source: t(
      '请选择本机文件夹、ZIP、SKILL.md 或公开 GitHub 地址。',
      'Choose a local folder, ZIP, SKILL.md or public GitHub URL.',
    ),
    unsafe: t(
      '目录中有链接、版本库或不安全的路径。请检查来源和目标文件夹。',
      'Check both folders for links, a Git repository or unsafe paths.',
    ),
    identity: t(
      '来源与当前技能名称不同。请选择同名技能，避免覆盖其他技能。',
      'Names differ. Select a matching skill or install it separately.',
    ),
    home: t(
      '客户端使用的个人目录和灯港不同，已停止写入。',
      'The client uses a different Codex home. No changes made.',
    ),
    limit: t(
      '文件过多或过大。单个来源上限 96 MB、8,000 项，每批最多 512 个技能。请缩小范围。',
      'Limit reached. Use up to 96 MB and 8,000 entries per package, 512 skills per batch.',
    ),
    github: t(
      '请粘贴公开仓库主页或 GitHub 的 tree 目录链接。',
      'Paste a public GitHub repository or tree URL.',
    ),
    download: t(
      'GitHub 下载失败。请检查网络和公开链接，或改用本地 ZIP。',
      'GitHub download failed. Check the network and URL or use a local ZIP.',
    ),
    backup: t(
      '备份不完整或已被改动，无法恢复。原目录未改动。',
      'Backup incomplete or modified. No files were restored.',
    ),
    stateUnknown: t(
      '文件已写入，Codex 尚未确认状态。请在诊断中心检查后再开新会话。',
      'Files written. Codex has not confirmed the state. Check Diagnostics before opening a new session.',
    ),
    toggle: t(
      'Codex 没有确认启停变更，已回退。',
      'Codex did not confirm the switch. The change was rolled back.',
    ),
    unlisted: t(
      '无法核对当前状态。请重新扫描，并选择能识别该技能的 Codex。',
      'Unable to confirm state. Rescan with a client that lists the skill.',
    ),
    rollback: t(
      '自动回退未完成。请保留临时目录，检查现状并从备份恢复。',
      'Rollback incomplete. Keep the staging directory, inspect the skill and restore a backup.',
    ),
    cleanup: t(
      '写入已完成。临时文件未能清理，请在技能目录上一级检查 .lumeharbor- 开头的目录。',
      'Changes applied. Check for leftover .lumeharbor- folders next to the skills directory.',
    ),
    verify: t(
      '结果与预期不一致，请重新检查并核对备份。',
      'Unexpected result. Rescan and check the backup.',
    ),
    data: t(
      '文件或压缩包无法读取，请检查格式。',
      'Could not read the file or archive. Check its format.',
    ),
    access: t('无法访问文件，请检查读写权限。', 'Access denied. Check permissions.'),
    io: t(
      '文件被占用或读写失败，请检查目录和可用空间。',
      'File busy or I/O error. Check the folder and available space.',
    ),
    timeout: t('请求超时，请稍后重试。', 'Request timed out. Try again.'),
    directory: t('所选目录不存在，请重新选择。', 'Directory not found. Select another folder.'),
    busy: t('另一项操作还在进行，请稍后重试。', 'Another operation is running. Try again.'),
  }
  return (
    messages[code] ||
    t(
      '操作没有完成，请重新扫描并检查文件。',
      'Could not complete the operation. Rescan and inspect the files.',
    )
  )
}

export function protection(skill: Skill, t: T) {
  switch (skill.restriction) {
    case 'git':
      return t(
        '这个目录含有 Git 记录。请用 Git 管理文件。',
        'Git data detected. Manage these files with Git.',
      )
    case 'limit':
      return t('目录大小或文件数量超过备份上限。', 'This folder exceeds the backup limits.')
    case 'unsafe':
      return t('目录含有文件链接或不支持的路径。', 'This folder includes links or unsupported paths.')
    case 'entry':
      return t(
        '无法完整读取入口文件，请先检查文件大小和权限。',
        'Check entry size and permissions before managing this skill.',
      )
    case 'access':
      return t(
        '无法完整读取目录，请先检查访问权限。',
        'Some files are inaccessible. Check folder permissions.',
      )
    case 'stale':
      return explain('stale', t)
    default:
      return t(
        '内置、插件和嵌套入口由原来源管理。',
        'Built-ins, plugins and nested entries are managed by their owner.',
      )
  }
}
export function SkillActions({
  t,
  skills,
  manage,
  batch = false,
}: {
  t: T
  skills: Skill[]
  manage: Manage
  batch?: boolean
}) {
  const single = skills[0],
    labels = verbs(t)
  const restricted = !batch && !single.manageable
  const ops: Op[] = batch
    ? ['enable', 'disable', 'backup', 'uninstall']
    : restricted
      ? single.switchable
        ? [single.enabled ? 'disable' : 'enable']
        : []
      : [single.enabled ? 'disable' : 'enable', 'update', 'backup', 'uninstall']
  return (
    <>
      {restricted && (
        <div className="hint protected" data-id="restriction">
          <ShieldCheck size={16} />
          <span>
            <b>{single.switchable ? t('仅可启停', 'Switch only') : t('仅供查看', 'View only')}</b> ·{' '}
            {protection(single, t)}
            {single.switchable && t(' 灯港只保存启停状态。', ' Only the switch state is saved.')}
          </span>
        </div>
      )}
      {ops.length > 0 && (
        <div className={'actions skillactions ' + (batch ? 'batch' : '')}>
          {ops.map((op) => {
            const toggle = op === 'enable' || op === 'disable'
            const allowed =
              skills.length > 0 &&
              (toggle
                ? skills.every((x) => x.switchable) && skills.some((x) => x.enabled !== (op === 'enable'))
                : skills.every((x) => x.manageable))
            const Icon = toggle
              ? CirclePower
              : op === 'backup'
                ? Archive
                : op === 'update'
                  ? ArrowDownToLine
                  : Trash2
            return (
              <button
                key={op}
                data-op={op}
                disabled={!allowed}
                title={
                  !toggle && !allowed
                    ? t('此操作需要选中可管理文件的技能', 'Select skills that support file operations')
                    : toggle && !allowed
                      ? t(
                          '请选中 Codex 已识别且需要切换状态的技能',
                          'Select listed skills that need a change',
                        )
                      : labels[op]
                }
                className={'ghost ' + (op === 'uninstall' ? 'uninstall' : '')}
                onClick={() => manage({ operation: op, skills })}
              >
                <Icon />
                {labels[op]}
              </button>
            )
          })}
        </div>
      )}
    </>
  )
}

export function Vault({
  t,
  manage,
  copy,
  skillsPage,
}: {
  t: T
  manage: Manage
  copy: (x: string) => void
  skillsPage: () => void
}) {
  const [vault, setVault] = useState<VaultData>()
  const [err, error] = useState('')
  const [q, search] = useState('')
  const [filter, setFilter] = useState('all')
  useEffect(() => {
    call<VaultData>('backups')
      .then(setVault)
      .catch((e) => error(e.message))
  }, [])
  const list =
    vault?.items.filter(
      (b) =>
        (filter === 'all' || (filter === 'manual') === (b.reason === 'backup')) &&
        (b.name + ' ' + b.file).toLowerCase().includes(q.toLowerCase().trim()),
    ) ?? []
  return (
    <>
      <div className="headline vault-title">
        <div className="grow">
          <h2>{t('备份与恢复', 'Backup & restore')}</h2>
          <p>
            {t(
              '文件备份可还原整个目录。「仅启停」只恢复当时的启用或禁用状态。',
              'File backups restore whole folders. Switch records restore only the previous enabled state.',
            )}
          </p>
        </div>
        <button className="ghost" onClick={skillsPage}>
          <Archive size={16} />
          {t('去备份', 'Back up skills')}
        </button>
      </div>
      {err && <div className="warning">{explain(err, t)}</div>}
      {vault && (
        <>
          <div className="card vault">
            <div className="tools">
              <div className="search">
                <Search size={16} />
                <input
                  aria-label={t('搜索备份', 'Search backups')}
                  placeholder={t('搜索技能或原路径', 'Search by skill or path')}
                  value={q}
                  onChange={(e) => search(e.target.value)}
                />
              </div>
              <div className="actions filters">
                {[
                  ['all', t('全部', 'All')],
                  ['manual', t('手动', 'Manual')],
                  ['auto', t('自动', 'Automatic')],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    className={filter === id ? 'chosen' : ''}
                    onClick={() => setFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="hint">
              <Archive size={15} />
              <b>
                {list.length} {t('份备份', 'backups')}
              </b>{' '}
              · {size(list.reduce((v, b) => v + b.bytes, 0))} <span className="grow" />
              <button className="link" title={vault.folder} onClick={() => copy(vault.folder)}>
                {t('复制存储路径', 'Copy storage path')}
              </button>
            </div>
            {list.length === 0 && (
              <div className="vault-empty">
                <ArchiveRestore size={35} />
                <h3>
                  {vault.items.length
                    ? t('没有匹配的备份', 'No matches')
                    : t('还没有备份', 'No backups yet')}
                </h3>
                <p>
                  {t(
                    '在技能库选择技能后点「备份」，或在更新、启停、卸载时自动保存。',
                    'Choose Back up in Skills. Updates, switches and uninstalls also create backups.',
                  )}
                </p>
              </div>
            )}
            {list.map((b) => (
              <div className="vault-row" key={b.id} data-reason={b.reason}>
                <i className="tile teal">
                  <Archive />
                </i>
                <div className="grow">
                  <div className="actions">
                    <b>{b.name}</b>
                    <span className="badge gray">
                      {b.reason === 'backup'
                        ? t('手动备份', 'Manual')
                        : t(verbs(t)[b.reason] + '前', 'Before ' + verbs(t)[b.reason].toLowerCase())}
                    </span>
                  </div>
                  <small title={b.file} className="shortpath" dir="rtl">
                    {'\u200e' + b.file}
                  </small>
                </div>
                <div>
                  <b>{pretty(b.time)}</b>
                  <small>
                    {b.stateOnly ? (
                      <span className="badge blue">{t('仅启停', 'Switch only')}</span>
                    ) : (
                      <>
                        {b.count} {t('个文件', 'files')} · {size(b.bytes)}
                      </>
                    )}{' '}
                    · {enabledLabel(b.enabled, t)}
                  </small>
                </div>
                <button
                  className="ghost"
                  data-op="restore"
                  onClick={() => manage({ operation: 'restore', backup: b })}
                >
                  <RotateCcw />
                  {t('恢复', 'Restore')}
                </button>
              </div>
            ))}
          </div>
          {vault.invalid > 0 && (
            <div className="warning">
              {t('无法读取的记录', 'Unreadable records')} · {vault.invalid}
            </div>
          )}
          <small className="vault-note">
            <ShieldCheck size={15} />
            {t(
              '备份只保存在本机。文件备份含有技能原文和配套文件，请勿公开私人内容。',
              'Stored locally. File backups include skill text and resources. Keep private contents out of public repositories.',
            )}
          </small>
        </>
      )}
    </>
  )
}

function Changes({ item, t, op }: { item: Item; t: T; op: Op }) {
  const sets = [
    ['+', item.added, 'add'],
    ['~', item.changed, 'modify'],
    ['−', item.removed, 'remove'],
  ] as const
  return (
    <section className="preview-item">
      <div className="actions">
        <b className="grow">{item.name}</b>
        <small>
          {item.stateOnly ? (
            t('仅启停', 'Switch only')
          ) : (
            <>
              {item.count} {t('个文件', 'files')} · {size(item.bytes)}
            </>
          )}
        </small>
      </div>
      <small className="fullpath">{item.file}</small>
      {item.desired != null && (
        <div className="statechange">
          {item.saveFirst ? enabledLabel(item.enabled, t) : t('未安装', 'Not installed')}{' '}
          <ChevronRight size={14} /> <b>{enabledLabel(item.desired, t)}</b>
        </div>
      )}
      {op === 'backup' && (
        <small>
          {t('当前状态', 'Current state')} · {enabledLabel(item.enabled, t)}
        </small>
      )}
      {item.stateOnly && (
        <small className="state-note">
          {t(
            '只记录和更改启停状态，不备份或改动目录中的文件。',
            'Only the switch state is recorded and changed. Folder contents are untouched.',
          )}
        </small>
      )}
      {item.originInvalid && (
        <div className="warning" data-id="origin-invalid">
          {t(
            '来源记录损坏，已跳过。备份和恢复仍可用。',
            'Damaged source record ignored. Backup and restore remain available.',
          )}
        </div>
      )}
      {item.companionsUnverified &&
        !item.originInvalid &&
        !item.localEdits &&
        (op === 'update' || op === 'restore' || op === 'uninstall') && (
          <div className="warning" data-id="origin-unknown">
            {t(
              '缺少原版配套文件的记录，无法判断哪些是个人修改。请核对文件清单。',
              'No original reference for companion files. Check for local edits before continuing.',
            )}
          </div>
        )}
      {item.normalized && (
        <div className="hint">
          {t(
            '导入副本将移除 SKILL.md 开头的 UTF-8 标记，让 Codex 能识别文件头。原文件保持不变。',
            'The imported copy will omit the UTF-8 BOM so Codex can read the header. The source stays unchanged.',
          )}
        </div>
      )}
      {item.localEdits && (
        <div className="warning" data-id="local-edits">
          {t(
            '检测到个人修改，请核对将被替换或移除的文件。',
            'Local edits detected. Check files being replaced or removed.',
          )}
        </div>
      )}
      {item.nested && (
        <div className="warning">
          {t(
            '包含子技能，整个目录会一起处理。启停只影响所选入口。',
            'Includes nested skills. File operations cover the full folder. Switches affect only this entry.',
          )}
        </div>
      )}
      {item.duplicate && (op === 'install' || op === 'restore') && (
        <div className="warning">
          {t(
            '其他位置已有同名入口，可能影响 Codex 的选择。',
            'Another entry has the same name. This may affect discovery.',
          )}
        </div>
      )}
      {sets.some(([, files]) => files.length > 0) && (
        <details
          className="changes"
          open={
            (item.localEdits || item.originInvalid || item.companionsUnverified) &&
            item.removed.length + item.changed.length > 0
          }
        >
          <summary>
            {t('查看文件清单', 'Review file list')}{' '}
            {sets.map(([mark, files, key]) => (
              <b key={key} className={'count-' + key}>
                {mark}
                {files.length}
              </b>
            ))}
          </summary>
          {sets.map(([mark, files, key]) =>
            files.map((p) => (
              <div key={mark + p} className={'mono count-' + key}>
                {mark} {p}
              </div>
            )),
          )}
        </details>
      )}
    </section>
  )
}

export function Manager({
  request,
  t,
  onClose,
  onDone,
  toVault,
  dir,
}: {
  request: Request
  t: T
  onClose: () => void
  onDone: (scan: Scan) => void
  toVault: () => void
  dir: string
}) {
  const { operation: op, skills = [], backup } = request
  const importing = op === 'install' || op === 'update'
  const labels = verbs(t)
  const [source, changeSource] = useState('')
  const [remote, setRemote] = useState(false)
  const [scope, chooseScope] = useState('user')
  const [bundle, setBundle] = useState<Bundle>()
  const [selected, select] = useState<number[]>([])
  const [plan, setPlan] = useState<Plan>()
  const [done, setDone] = useState<Completed>()
  const [err, error] = useState('')
  const [progress, advance] = useState(0)
  // Keep inputs unavailable until the initial request finishes. A late source
  // response must never overwrite a path the user has already typed.
  const [working, work] = useState(op === 'install' ? '' : op === 'update' ? 'origin' : 'preview')
  const [ack, agree] = useState(false)
  const mounted = useRef(false)
  const title =
    op === 'install'
      ? t('安装技能', 'Install skills')
      : op === 'update'
        ? t('更新技能', 'Update skill')
        : labels[op] + t('技能', ' skills')
  const input = useRef<HTMLInputElement>(null)
  async function run(action: string, cb: () => Promise<void>) {
    error('')
    work(action)
    try {
      await cb()
    } catch (e) {
      error((e as Error).message)
    } finally {
      work('')
    }
  }
  function close() {
    if (working) return
    call('discard').catch(() => {})
    onClose()
  }
  function preview(pack = bundle, choices = selected) {
    return run('preview', async () => {
      agree(false)
      const result = await call<Plan>('preview', {
        operation: op,
        files: skills.map((s) => s.file),
        backupId: backup?.id,
        sourceId: pack?.id,
        selected: choices,
        scope,
      })
      setPlan(result)
    })
  }
  function submit() {
    return run('apply', async () => {
      const result = await call<Completed>('apply', { token: plan!.id }, advance)
      setDone(result)
      onDone(result.scan)
    })
  }
  useEffect(() => {
    if (mounted.current) return
    mounted.current = true
    if (!importing) void preview()
    else if (op === 'update') {
      void run('origin', async () => {
        const origin = await call('origin', { file: skills[0].file })
        if (origin?.source) {
          changeSource(origin.source)
          setRemote(origin.source.startsWith('https://'))
        }
      })
    }
  }, [])
  useEffect(() => {
    const listen = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  })
  async function pick(kind: string) {
    await run('choose', async () => {
      const path = await call<string | null>('pickSource', { kind })
      if (path) {
        setRemote(false)
        changeSource(path)
      }
    })
  }
  function load() {
    void run('import', async () => {
      const pack = await call<Bundle>('import', { source })
      const candidates = pack.choices
        .map((s, i) => ({ s, i }))
        .filter(({ s }) => op === 'install' || s.name.toLowerCase() === skills[0].name.toLowerCase())
      if (!candidates.length) throw Error('identity')
      const choices = candidates.length === 1 ? [candidates[0].i] : []
      setBundle(pack)
      select(choices)
      if (pack.choices.length === 1) await preview(pack, choices)
    })
  }
  const label = t('取消', 'Cancel')
  const saved = done?.items.filter((s) => s.backupId).length ?? 0
  const failed = done?.items.filter((s) => s.error).length ?? 0
  const destructive =
    op === 'uninstall' ||
    op === 'update' ||
    (op === 'restore' && plan?.items.some((i) => i.saveFirst && !i.stateOnly))
  const caution = !!(destructive || importing || plan?.items.some((i) => i.nested && op === 'restore'))
  const action = done
    ? t('完成', 'Done')
    : plan
      ? t('确认', 'Confirm ') + labels[op]
      : bundle
        ? t('预览变化', 'Preview changes')
        : t('读取并预览', 'Read & preview')
  const step = done ? 3 : plan ? 2 : 1
  const busyText =
    working === 'apply'
      ? t('正在处理并重新核对 Codex 状态…', 'Applying and checking Codex…')
      : working === 'import' && remote
        ? t('正在从 GitHub 读取技能…', 'Reading GitHub archive…')
        : t('正在核对文件…', 'Checking files…')
  return (
    <div
      className="backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !working) close()
      }}
    >
      <div className="dialog manage-dialog" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sectionhead">
          <h3>{title}</h3>
          <button className="icon" title={t('关闭', 'Close')} onClick={close} disabled={!!working}>
            <X />
          </button>
        </div>
        {importing && (
          <div className="stepper">
            {[t('选择来源', 'Source'), t('确认变化', 'Review'), t('查看结果', 'Result')].map(
              (text, i) => (
                <span key={i} className={step >= i + 1 ? 'on' : ''}>
                  <i>{i + 1}</i>
                  {text}
                </span>
              ),
            )}
          </div>
        )}
        <div className="dialogbody" key={String(step) + !!bundle}>
          {working ? (
            <div className="waiting">
              <LoaderCircle size={26} className="rotate" />
              <p>{busyText}</p>
              {progress > 0 && plan && plan.items.length > 1 && (
                <small>
                  {progress} / {plan.items.length}
                </small>
              )}
            </div>
          ) : done ? (
            <>
              <div className={'result-summary ' + (failed ? 'partial' : '')} data-id="result">
                {failed ? <CircleAlert size={25} /> : <CheckCircle2 size={25} />}
                <div>
                  <h3>
                    {failed
                      ? t('有项目需要核对', 'Some items need attention')
                      : labels[op] + t('完成', ' complete')}
                  </h3>
                  <small>
                    {t('已完成', 'Completed')} {done.items.length - failed} / {done.items.length} ·{' '}
                    {t('新增备份', 'New backups')} {saved}
                  </small>
                </div>
              </div>
              {done.items.map((row) => {
                const skill = done.scan.items.find((s) => s.file.toLowerCase() === row.file.toLowerCase())
                return (
                  <div key={row.file} className="result-line">
                    <div className="actions">
                      <b className="grow">{row.name}</b>
                      {row.error ? (
                        <span className="badge gold">{t('请核对', 'Review')}</span>
                      ) : (
                        <span className="badge teal">
                          {op === 'uninstall'
                            ? t('已卸载', 'Uninstalled')
                            : op === 'backup'
                              ? t('已备份', 'Saved')
                              : enabledLabel(skill?.enabled ?? null, t)}
                        </span>
                      )}
                    </div>
                    <small className="fullpath">{row.file}</small>
                    {row.error && <div className="warning">{explain(row.error, t)}</div>}
                  </div>
                )
              })}
              {op !== 'backup' && (
                <small className="vault-note">
                  <Info size={15} />
                  {t(
                    '清单已重新读取。已打开的会话可能仍保留原状态，请用新会话验证。',
                    'Catalog refreshed. Open sessions may retain earlier state. Verify in a new session.',
                  )}
                </small>
              )}
            </>
          ) : plan ? (
            <>
              {backup && (
                <p>
                  {backup.stateOnly
                    ? t('恢复启停状态', 'Restore switch state')
                    : t('恢复到原位置', 'Restore to original location')}{' '}
                  · {pretty(backup.time)}
                </p>
              )}
              {importing && (
                <small className="fullpath from">
                  {t('来源', 'Source')} · {bundle?.source}
                </small>
              )}
              {op === 'backup' ? (
                <div className="hint">
                  <Archive size={17} />
                  {t(
                    '备份保存在本机，包含整个技能目录和已知启停状态。',
                    'A local backup saves the entire skill folder and known enabled state.',
                  )}
                </div>
              ) : (
                plan.items.some((i) => i.saveFirst) && (
                  <div className="hint">
                    <ShieldCheck size={17} />
                    {t(
                      '操作前自动保存文件或启停状态。校验失败的技能保持原样。',
                      'Automatic backup first. If verification fails, the affected skill stays untouched.',
                    )}
                  </div>
                )
              )}
              <div className="preview-list">
                {plan.items.map((item) => (
                  <Changes key={item.file} item={item} t={t} op={op} />
                ))}
              </div>
              {op === 'uninstall' && (
                <small>
                  {t(
                    '卸载会移除整个目录，Codex 会保留该路径的启停设置。',
                    'Uninstall removes the folder. Codex keeps its switch setting for that path.',
                  )}
                </small>
              )}
              {(op === 'enable' || op === 'disable') && (
                <small>
                  {t(
                    '通过所选 Codex 修改此路径的配置。共用该配置的客户端都会受到影响。',
                    'The selected Codex updates this path. Other clients sharing the configuration are affected.',
                  )}
                </small>
              )}
              {caution && (
                <label className="verify">
                  <input
                    data-id="ack"
                    type="checkbox"
                    checked={ack}
                    onChange={(e) => agree(e.target.checked)}
                  />
                  {op === 'uninstall'
                    ? t(
                        '我已核对路径，同意卸载以上技能及配套文件。',
                        'I checked the paths and agree to remove the selected folders.',
                      )
                    : op === 'restore'
                      ? t(
                          '我已核对备份和目标，允许还原以上文件。',
                          'I checked the backup and target and agree to restore these files.',
                        )
                      : t(
                          '我信任此来源，并已核对上方列出的文件变化。',
                          'I trust the source and have reviewed the file changes.',
                        )}
                </label>
              )}
            </>
          ) : bundle ? (
            <>
              <div className="actions">
                <h3 className="grow">{t('选择要导入的技能', 'Select skills')}</h3>
                <small>
                  {selected.length} / {bundle.choices.length}
                </small>
              </div>
              <small className="fullpath">{bundle.source}</small>
              <div className="candidate-list">
                {bundle.choices.map((c, i) => (
                  <label key={i} className="candidate">
                    <input
                      type={op === 'install' ? 'checkbox' : 'radio'}
                      checked={selected.includes(i)}
                      disabled={op === 'update' && c.name.toLowerCase() !== skills[0].name.toLowerCase()}
                      onChange={(e) => {
                        error('')
                        select(
                          op === 'update'
                            ? [i]
                            : e.target.checked
                              ? [...selected, i]
                              : selected.filter((k) => k !== i),
                        )
                      }}
                    />
                    <span className="grow">
                      <b>{c.name}</b>
                      <small>
                        {c.entry || '/'} · {c.count} {t('个文件', 'files')} · {size(c.bytes)}
                      </small>
                      <small>{c.title}</small>
                    </span>
                  </label>
                ))}
              </div>
            </>
          ) : importing ? (
            <>
              {op === 'update' && (
                <div className="hint">
                  <PackageCheck size={16} />
                  <b>{skills[0].name}</b>
                  {t('选择同名新版，灯港会比较文件内容。', 'Choose a matching version to compare files.')}
                </div>
              )}
              <h4>{t('技能来源', 'Skill source')}</h4>
              <div className="source-buttons">
                <button onClick={() => pick('folder')}>
                  <FolderOpen />
                  {t('本地文件夹', 'Local folder')}
                </button>
                <button onClick={() => pick('file')}>
                  <FileArchive />
                  ZIP / SKILL.md
                </button>
                <button
                  className={remote ? 'selected' : ''}
                  onClick={() => {
                    if (!remote) changeSource('')
                    setRemote(true)
                    input.current?.focus()
                  }}
                >
                  <CloudDownload />
                  GitHub
                </button>
              </div>
              <input
                className="wide"
                ref={input}
                data-id="source"
                value={source}
                autoComplete="off"
                placeholder={
                  remote
                    ? 'https://github.com/owner/repo/tree/main/skills/name'
                    : t('选择或粘贴路径，也可以输入 GitHub 链接', 'Paste a local path or a GitHub URL')
                }
                onChange={(e) => {
                  error('')
                  changeSource(e.target.value)
                  setRemote(/^https:/i.test(e.target.value))
                }}
              />
              <small className="source-help">
                {remote
                  ? t(
                      '仅支持公开仓库主页或目录。预览时从 GitHub 下载压缩包。',
                      'Use a public repository or folder. Preview downloads an archive from GitHub.',
                    )
                  : t(
                      '文件夹与 ZIP 会导入配套文件。单独选择 SKILL.md 只处理入口文件。',
                      'Folders and ZIPs include resources. Selecting SKILL.md alone affects only that file.',
                    )}
              </small>
              {op === 'install' && (
                <>
                  <h4>{t('安装位置', 'Destination')}</h4>
                  <div className="destinations">
                    {[
                      [
                        'user',
                        t('个人技能', 'Personal'),
                        t('当前用户的 Codex 技能目录', 'Your Codex skills folder'),
                      ],
                      ['project', t('项目技能', 'Project'), dir + '\\.agents\\skills'],
                    ].map(([key, text, sub]) => (
                      <label className={scope === key ? 'selected' : ''} key={key}>
                        <input
                          type="radio"
                          name="scope"
                          value={key}
                          checked={scope === key}
                          onChange={() => chooseScope(key)}
                        />
                        <span title={sub}>
                          <b>{text}</b>
                          <small>
                            {key === 'project' ? t('仅用于当前工作目录', 'Only in this workspace') : sub}
                          </small>
                        </span>
                      </label>
                    ))}
                  </div>
                </>
              )}
              <div className="hint importer">
                <ShieldCheck size={17} />
                {t(
                  '预览不会安装技能或运行脚本。只安装你信任的内容。',
                  'Preview does not install files or run scripts. Choose trusted sources.',
                )}
              </div>
            </>
          ) : null}
          {err && (
            <div role="alert" className="warning manage-error">
              <CircleAlert />
              {explain(err, t)}
            </div>
          )}
        </div>
        {!working && (
          <div className="actions manage-footer">
            {done && saved > 0 && (
              <button
                className="ghost"
                onClick={() => {
                  close()
                  toVault()
                }}
              >
                <History />
                {t('查看备份', 'View backups')}
              </button>
            )}
            {!done && importing && (bundle || plan) && (
              <button
                className="link"
                onClick={() => {
                  error('')
                  agree(false)
                  if (plan && bundle && bundle.choices.length > 1) setPlan(undefined)
                  else {
                    setPlan(undefined)
                    setBundle(undefined)
                    select([])
                  }
                }}
              >
                {t('上一步', 'Back')}
              </button>
            )}
            <span className="grow" />
            {!done && (
              <button data-id="cancel" className="ghost" onClick={close}>
                {label}
              </button>
            )}
            {(done || plan || importing) && (
              <button
                className={'primary ' + (!done && plan && op === 'uninstall' ? 'danger' : '')}
                data-id={done ? 'finish' : plan ? 'apply' : bundle ? 'review' : 'read'}
                disabled={
                  !done &&
                  (plan ? (caution && !ack) || !!err : bundle ? !selected.length : !source.trim())
                }
                onClick={() => (done ? close() : plan ? submit() : bundle ? preview() : load())}
              >
                {!done && !plan && <FolderPlus />}
                {action}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
