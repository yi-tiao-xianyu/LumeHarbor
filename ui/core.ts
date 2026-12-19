export type Client = { kind: string; exe: string; version: string; package?: string }
export type Skill = {
  name: string
  file: string
  title: string
  bytes: number
  digest: string
  scope: string
  local: boolean
  manageable?: boolean
  switchable?: boolean
  restriction?: string | null
  enabled: boolean | null
  flags: string[]
  missing: string[]
}
export type Scan = {
  dir: string
  time: string
  client: Client | null
  failure: string | null
  listed: number
  errors: number
  skipped: number
  enabled: number
  local: number
  groups: number
  items: Skill[]
}
export type Snapshot = Pick<
  Scan,
  'dir' | 'time' | 'local' | 'listed' | 'errors' | 'groups' | 'failure'
> & { id: string; label: string; version: string }
export type State = { snapshots: Snapshot[]; invalid: number }
export type T = (cn: string, en: string) => string
type Host = {
  postMessage(m: object): void
  addEventListener(name: string, func: (e: MessageEvent) => void): void
}
const host = (window as unknown as { chrome: { webview?: Host } }).chrome?.webview
let id = 0
const requests = new Map<
  number,
  { accept: (v: any) => void; reject: (e: Error) => void; progress?: (index: number) => void }
>()
host?.addEventListener('message', ({ data: { id, value, error, progress } }) => {
  const target = requests.get(id)
  if (progress) {
    target?.progress?.(progress)
    return
  }
  requests.delete(id)
  if (error) target?.reject(Error(error))
  else target?.accept(value)
})
export function call<T = any>(
  action: string,
  params: object = {},
  progress?: (index: number) => void,
): Promise<T> {
  return new Promise((accept, reject) => {
    if (!host) {
      reject(Error('host'))
      return
    }
    requests.set(++id, { accept, reject, progress })
    host.postMessage({ action, id, ...params })
  })
}
export function pretty(d: string) {
  const t = new Date(d),
    s = (n: number) => String(n).padStart(2, '0')
  return (
    t.getFullYear() +
    '-' +
    s(t.getMonth() + 1) +
    '-' +
    s(t.getDate()) +
    ' ' +
    s(t.getHours()) +
    ':' +
    s(t.getMinutes()) +
    ':' +
    s(t.getSeconds())
  )
}
export function labels(t: T): Record<string, string> {
  return {
    all: t('所有条目', 'All entries'),
    manageable: t('可管理文件', 'File controls'),
    switchOnly: t('仅可启停', 'Switch only'),
    stale: t('清单已过期', 'Out of date'),
    local: t('本地入口', 'Local files'),
    listed: t('客户端列出', 'Listed by Codex'),
    enabled: t('已启用', 'Enabled'),
    disabled: t('已禁用', 'Disabled'),
    duplicate: t('同名技能', 'Duplicate names'),
    nested: t('嵌套入口', 'Nested entries'),
    changed: t('同名不同内容', 'Name conflicts'),
    absent: t('清单未列出', 'Not listed'),
    error: t('读取报错', 'Load errors'),
    invalid: t('格式与引用', 'Structure & links'),
    bom: t('文件头有 BOM', 'UTF-8 BOM'),
    header: t('缺少文件头', 'Missing header'),
    name: t('名称异常', 'Invalid name'),
    yaml: t('文件头格式异常', 'Invalid YAML'),
    description: t('描述异常', 'Invalid description'),
    rejected: t('客户端读取失败', 'Client rejection'),
    encoding: t('编码异常', 'Invalid UTF-8'),
    case: t('文件名大小写', 'Filename case'),
    link: t('引用待核对', 'Check links'),
    large: t('文件过大', 'File too large'),
    unreadable: t('无法读取', 'Unreadable'),
    user: t('个人', 'User'),
    system: t('内置', 'System'),
    repo: t('项目', 'Project'),
    project: t('项目', 'Project'),
    plugin: t('插件', 'Plugin'),
    other: t('其他', 'Other'),
    unknown: t('未验证', 'Unverified'),
    new: t('新增', 'Added'),
    removed: t('移除', 'Removed'),
    modified: t('入口变化', 'File changed'),
    status: t('识别变化', 'Status changed'),
    same: t('无变化', 'Unchanged'),
    unverified: t('无法核对', 'Incomplete'),
    allDiff: t('全部差异', 'All differences'),
  }
}
export function advice(t: T): Record<string, string> {
  return {
    stale: t(
      '入口名称与 Codex 清单不一致。请重新扫描。',
      'The file name and Codex listing differ. Rescan to continue.',
    ),
    error: t(
      'Codex 在读取这个入口时返回了错误。先核对下面的文件格式提示。',
      'Codex reported an error reading this entry. Review the format notes below.',
    ),
    absent: t(
      '文件存在，但所选客户端未在该目录的清单中返回它。请核对项目范围、嵌套目录和客户端版本。',
      'The entry was not returned for this workspace. Check project scope, nested folders and the client version.',
    ),
    duplicate: t(
      '多个入口使用了相同名称。比较各自的来源和配套文件后再决定是否保留。',
      'Several entries share a name. Compare source folders and supporting files before making changes.',
    ),
    changed: t(
      '同名入口的 SHA-256 指纹不同，内容可能包含个人修改或不同版本。',
      'The SHA-256 fingerprints differ. Copies may contain other versions or local edits.',
    ),
    nested: t(
      '上层目录也有 SKILL.md。可能是技能包自带的组件，请结合实际清单判断。',
      'A parent folder also contains SKILL.md. This may be an intentional part of a bundle.',
    ),
    disabled: t(
      '客户端返回了此入口，并将它标记为已禁用。请核对客户端的技能设置。',
      'The client lists this entry as disabled. Check its skill settings.',
    ),
    link: t(
      '常用子目录中的相对链接可能缺少目标。核对说明中的路径和示例。',
      'A relative link may be missing its target. Check the paths and examples in the instructions.',
    ),
    bom: t(
      '发现 UTF-8 BOM 标记，客户端也报告未找到文件头。请检查入口能否另存为无 BOM 的 UTF-8 格式。',
      'A UTF-8 BOM precedes the header, which Codex could not locate. Check whether the file can be saved as UTF-8 without BOM.',
    ),
    header: t(
      '入口开头需要用两行 --- 包围名称和描述。请确认文件是否只是一份资料。',
      'The name and description need a header delimited by two --- lines. This file might be documentation.',
    ),
    yaml: t(
      '检查文件头的缩进、冒号、引号或重复字段。',
      'Check indentation, colons, quotes and duplicate keys in the header.',
    ),
    name: t('核对文件头的 name 字段。', 'Review the name field in the header.'),
    description: t('核对文件头的 description 字段。', 'Review the description field in the header.'),
    encoding: t('本地检查无法按 UTF-8 解码文件。', 'The entry could not be read as UTF-8.'),
    case: t('入口文件通常命名为 SKILL.md，注意大小写。', 'Check the case of the SKILL.md filename.'),
    unreadable: t(
      '确认本地文件是否存在且有读取权限，或是否为被跳过的链接。',
      'Check local read access and whether the entry is a skipped link.',
    ),
    large: t('入口超过 4 MiB，已跳过正文检查。', 'Content inspection was skipped above 4 MiB.'),
    rejected: t(
      '请在客户端检查错误详情。灯港不会记录原始日志。',
      'Check the client for details. Raw logs are not retained.',
    ),
  }
}
export function matches(s: Skill, filter: string) {
  switch (filter) {
    case 'all':
      return true
    case 'listed':
      return s.enabled !== null
    case 'switchOnly':
      return !s.manageable && !!s.switchable
    case 'manageable':
      return !!s.manageable
    case 'local':
      return s.local
    case 'enabled':
      return s.enabled === true
    case 'invalid':
      return s.flags.some((f) =>
        [
          'bom',
          'header',
          'name',
          'yaml',
          'description',
          'case',
          'link',
          'large',
          'encoding',
          'unreadable',
        ].includes(f),
      )
    default:
      return s.flags.includes(filter)
  }
}
export function status(s: Skill) {
  return s.enabled === true
    ? 'enabled'
    : s.enabled === false
      ? 'disabled'
      : s.flags.includes('error')
        ? 'error'
        : s.flags.includes('absent')
          ? 'absent'
          : 'unknown'
}
export function scope(s: Skill) {
  return /[\\/]plugins[\\/]cache[\\/]/i.test(s.file) ? 'plugin' : s.scope
}
export type Diff = { key: string; type: string; before?: Skill; after?: Skill }
export function compare(left: Scan, right: Scan) {
  // Local project paths can move. Global and plugin entries retain their path identity.
  function index(scan: Scan) {
    const prefix = scan.dir.toLowerCase().replace(/\\?$/, '\\')
    return new Map(
      scan.items.map((s) => {
        const key = s.file.toLowerCase()
        return [
          key.startsWith(prefix) && ['repo', 'project'].includes(scope(s))
            ? './' + key.slice(prefix.length)
            : key,
          s,
        ]
      }),
    )
  }
  const from = index(left),
    to = index(right),
    out: Diff[] = []
  for (const key of new Set([...from.keys(), ...to.keys()])) {
    const before = from.get(key),
      after = to.get(key)
    const uncertain = !!(left.failure || right.failure || left.skipped || right.skipped)
    let type = 'same'
    if (!before || !after) type = uncertain ? 'unverified' : before ? 'removed' : 'new'
    else if (!before.digest || !after.digest) type = 'unverified'
    else if (before.digest !== after.digest) type = 'modified'
    else if (left.failure || right.failure) type = 'unverified'
    else if (
      status(before) !== status(after) ||
      before.enabled !== after.enabled ||
      before.scope !== after.scope ||
      before.flags.join() !== after.flags.join()
    )
      type = 'status'
    out.push({ key, type, before, after })
  }
  return out
}
