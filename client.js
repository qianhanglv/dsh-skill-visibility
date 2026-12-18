/**
 * Browser half of DSH Skill Visibility.
 *
 * Adds the “Skills” control in `conversation.input.left` (same row as the
 * token-budget control) and the plugin settings page in `plugins.bundle.config`.
 * All policy lives on the Host; this file only renders and calls the plugin's
 * owner-only JSON API.
 */

window.__ModuleLoader__.load({
  id: '@qianhanglv/dsh-skill-visibility',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement

    const NS = 'skillVisibility'
    const BUNDLE = '@qianhanglv/dsh-skill-visibility'
    const API_STATE = '/api/plugins/dsh-skill-visibility/state'
    const API_MUTATE = '/api/plugins/dsh-skill-visibility/mutate'
    const MENU_WIDTH = 320

    const zh = {
      'control.label': '技能',
      'control.title': '管理本会话中 AI 可见的技能',
      'control.aria': '打开本会话的技能可见性面板，当前 {visible} / {total} 个可见',
      'menu.title': 'AI 可见技能',
      'menu.scope': '仅本会话',
      'menu.loading': '正在读取技能列表…',
      'menu.error': '读取失败：{detail}',
      'menu.retry': '重试',
      'menu.emptyTitle': '还没有由本插件管理的技能',
      'menu.emptyHint': '请在左侧「插件」中打开本插件，向下找到「技能可见性」卡片，勾选要在这里管理的技能。',
      'menu.emptyInstalled': '由本插件管理的技能目前在本会话中都不存在。',
      'menu.noDescription': '（没有说明）',
      'menu.saveError': '保存失败：{detail}',
      'settings.title': '技能可见性',
      'settings.intro': '选择哪些技能由本插件管理，并设置它们在新建会话中的默认可见性。被管理的技能会出现在对话输入框的「技能」展开栏里。',
      'settings.note': '只有下面勾选了「管理」的技能由本插件控制；没有勾选的技能保持原样，不受本插件影响。',
      'settings.search': '搜索技能名称或说明',
      'settings.count': '{managed} 个已管理 · {installed} 个已发现',
      'settings.searchCount': '显示 {shown} / {total}',
      'settings.loading': '正在读取技能列表…',
      'settings.error': '读取失败：{detail}',
      'settings.retry': '重试',
      'settings.emptyInstalled': '没有发现已安装的技能。',
      'settings.emptySearch': '没有匹配的技能。',
      'settings.colManage': '管理',
      'settings.colSkill': '技能',
      'settings.colDefault': '新会话默认',
      'settings.manageAria': '由本插件管理 {name}',
      'settings.defaultAria': '新会话默认是否可见：{name}',
      'settings.defaultOn': '可见',
      'settings.defaultOff': '隐藏',
      'settings.defaultDisabled': '未管理',
      'settings.manualOnly': '仅手动',
      'settings.missing': '当前未发现',
      'settings.defaultHint': '勾选「管理」后，可用右侧选项设置新会话默认可见还是隐藏。新纳入管理的技能会立即以「可见」出现在已有会话中，可在输入框的「技能」面板逐会话调整；之后修改这里的默认值只影响新建会话，已有会话保留自己的选择。',
      'settings.manualNote': '取消「管理」会让这个技能退出本插件的管理并恢复原状，不会删除技能文件或修改 SKILL.md。若要让 AI 看不到它，请在「技能」展开栏取消勾选本会话的可见性，或把「新会话默认」设为「隐藏」（仅影响新建会话）。原本允许手动调用的技能，仍可用 /技能名 显式调用；关闭后已载入对话的指令不会撤回。',
      'settings.saveError': '保存失败：{detail}',
      'settings.summary': '{managed} 个已管理 · {visible} 个默认可见',
      'settings.summaryLoading': '技能可见性设置',
      'filter.label': '来源筛选',
      'filter.all': '全部来源',
      'filter.user': '用户自定义',
      'filter.project': '项目技能',
      'filter.bundled': '内置技能',
      'filter.runtime': '运行时技能',
      'filter.other': '其他',
      'sort.label': '排序',
      'sort.name': '按名称',
      'sort.installedDesc': '安装时间：新 → 旧',
      'sort.installedAsc': '安装时间：旧 → 新',
      'sort.hint': '安装时间取技能文件的创建时间；没有文件路径的技能排在最后。',
      'source.userDsh': '用户目录',
      'source.userAgents': '通用用户目录',
      'source.projectDsh': '项目目录',
      'source.projectAgents': '项目通用目录',
      'source.bundled': '内置',
      'source.runtime': '运行时',
      'source.custom': '自定义',
    }

    const en = {
      'control.label': 'Skills',
      'control.title': 'Manage which skills the AI can see in this session',
      'control.aria': 'Open skill visibility for this session; {visible} of {total} visible',
      'menu.title': 'AI-visible skills',
      'menu.scope': 'This session only',
      'menu.loading': 'Reading the skill list…',
      'menu.error': 'Could not load: {detail}',
      'menu.retry': 'Retry',
      'menu.emptyTitle': 'No skills are managed by this plugin yet',
      'menu.emptyHint': 'Open this plugin from Plugins on the left and find the “Skill visibility” card further down, then select the skills to list here.',
      'menu.emptyInstalled': 'None of the skills managed by this plugin currently exist in this session.',
      'menu.noDescription': '(no description)',
      'menu.saveError': 'Could not save: {detail}',
      'settings.title': 'Skill visibility',
      'settings.intro': 'Choose which skills this plugin manages and whether they are visible by default in new sessions. Managed skills appear in the Skills popover beside the composer.',
      'settings.note': 'Only skills with “Manage” checked below are controlled by this plugin. Unchecked skills stay exactly as they are.',
      'settings.search': 'Search skill names or descriptions',
      'settings.count': '{managed} managed · {installed} discovered',
      'settings.searchCount': 'Showing {shown} / {total}',
      'settings.loading': 'Reading the skill list…',
      'settings.error': 'Could not load: {detail}',
      'settings.retry': 'Retry',
      'settings.emptyInstalled': 'No installed skills were discovered.',
      'settings.emptySearch': 'No skills match this search.',
      'settings.colManage': 'Manage',
      'settings.colSkill': 'Skill',
      'settings.colDefault': 'New-session default',
      'settings.manageAria': 'Manage {name} with this plugin',
      'settings.defaultAria': 'New-session default for {name}',
      'settings.defaultOn': 'Visible',
      'settings.defaultOff': 'Hidden',
      'settings.defaultDisabled': 'Unmanaged',
      'settings.manualOnly': 'Manual only',
      'settings.missing': 'Not currently found',
      'settings.defaultHint': 'After you check “Manage”, choose whether new sessions start Visible or Hidden with the option on the right. A newly managed skill immediately appears as Visible in existing sessions and can be adjusted per session from the Skills panel in the composer. Later changes to this default affect only new sessions; existing sessions keep their own choices.',
      'settings.manualNote': 'Clearing “Manage” removes the skill from this plugin’s control and restores its original behavior; it does not delete files or edit SKILL.md. To hide it from the AI, turn off its visibility for this session in the Skills popover, or set its New-session default to Hidden (which affects only new sessions). Skills that allow user invocation can still be called explicitly with /skill-name. Instructions already loaded into a conversation are not withdrawn.',
      'settings.saveError': 'Could not save: {detail}',
      'settings.summary': '{managed} managed · {visible} visible by default',
      'settings.summaryLoading': 'Skill visibility settings',
      'filter.label': 'Source filter',
      'filter.all': 'All sources',
      'filter.user': 'User-defined',
      'filter.project': 'Project skills',
      'filter.bundled': 'Built-in skills',
      'filter.runtime': 'Runtime skills',
      'filter.other': 'Other',
      'sort.label': 'Sort',
      'sort.name': 'By name',
      'sort.installedDesc': 'Install time: newest first',
      'sort.installedAsc': 'Install time: oldest first',
      'sort.hint': 'Install time comes from the skill file’s creation time; skills without a file path sort last.',
      'source.userDsh': 'User directory',
      'source.userAgents': 'Shared user directory',
      'source.projectDsh': 'Project directory',
      'source.projectAgents': 'Shared project directory',
      'source.bundled': 'Built in',
      'source.runtime': 'Runtime',
      'source.custom': 'Custom',
    }

    const SOURCE_KEYS = {
      'user-dsh': 'source.userDsh',
      'user-agents': 'source.userAgents',
      'project-dsh': 'source.projectDsh',
      'project-agents': 'source.projectAgents',
      bundled: 'source.bundled',
      runtime: 'source.runtime',
      custom: 'source.custom',
    }

    const SOURCE_GROUPS = {
      'user-dsh': 'user',
      'user-agents': 'user',
      custom: 'user',
      'project-dsh': 'project',
      'project-agents': 'project',
      bundled: 'bundled',
      runtime: 'runtime',
    }

    const SOURCE_FILTERS = ['all', 'user', 'project', 'bundled', 'runtime', 'other']
    const SORT_OPTIONS = ['name', 'installedDesc', 'installedAsc']

    function sourceGroupOf(skill) {
      return SOURCE_GROUPS[skill.source] ?? 'other'
    }

    const CSS = `
      .dsh-sv-host { display: inline-flex; align-items: center; }
      .dsh-sv-trigger {
        font: inherit; font-size: 12px; line-height: 20px; display: inline-flex; align-items: center;
        gap: 6px; height: 26px; padding: 0 8px; border-radius: 6px; border: 1px solid transparent;
        background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; white-space: nowrap;
      }
      .dsh-sv-trigger:hover { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
      .dsh-sv-trigger[aria-expanded="true"] {
        background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
        border-color: var(--dsw-alias-border-l1);
      }
      .dsh-sv-trigger:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
      .dsh-sv-trigger:disabled { opacity: .5; cursor: default; }
      .dsh-sv-count {
        font-size: 11px; line-height: 17px; font-variant-numeric: tabular-nums;
        color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2);
        border-radius: 999px; padding: 0 5px;
      }
      .dsh-sv-menu {
        position: fixed; z-index: 80; width: min(320px, calc(100vw - 16px)); box-sizing: border-box;
        display: flex; flex-direction: column; overflow: hidden;
        background: var(--dsw-alias-bg-overlay); color: var(--dsw-alias-label-primary);
        border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px;
        box-shadow: 0 12px 32px rgba(0, 0, 0, .18);
      }
      .dsh-sv-menu-head { padding: 10px 14px; border-bottom: 1px solid var(--dsw-alias-border-l1); flex: 0 0 auto; }
      .dsh-sv-menu:focus { outline: none; }
      .dsh-sv-menu:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
      .dsh-sv-menu-title-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .dsh-sv-menu-title { margin: 0; font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); }
      .dsh-sv-menu-scope {
        font-size: 11px; line-height: 18px; padding: 0 7px; white-space: nowrap;
        color: var(--dsw-alias-label-secondary); border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px;
      }
      .dsh-sv-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 6px; display: flex; flex-direction: column; gap: 2px; }
      .dsh-sv-row {
        display: flex; align-items: flex-start; gap: 9px; padding: 7px 8px; border-radius: 8px;
        cursor: pointer; user-select: none;
      }
      .dsh-sv-row:hover { background: var(--dsw-alias-bg-layer-2); }
      .dsh-sv-row input[type="checkbox"] {
        flex: 0 0 auto; margin: 2px 0 0; width: 15px; height: 15px;
        accent-color: var(--dsw-alias-brand-primary); cursor: pointer;
      }
      .dsh-sv-row-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
      .dsh-sv-name {
        font-size: 12.5px; line-height: 1.35; font-weight: 600; color: var(--dsw-alias-label-primary);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .dsh-sv-desc {
        font-size: 11.5px; line-height: 1.4; color: var(--dsw-alias-label-secondary);
        display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
      }
      .dsh-sv-menu-message { padding: 20px 16px; text-align: center; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
      .dsh-sv-menu-message strong { display: block; margin-bottom: 4px; font-size: 12.5px; color: var(--dsw-alias-label-primary); }
      .dsh-sv-status { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; padding: 7px 14px; border-top: 1px solid var(--dsw-alias-border-l1); font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
      .dsh-sv-error { color: var(--dsw-alias-state-error-primary); }
      .dsh-sv-linkbutton {
        font: inherit; font-size: inherit; padding: 0; border: none; background: transparent;
        color: var(--dsw-alias-brand-primary); cursor: pointer; text-decoration: underline; text-underline-offset: 2px;
      }
      .dsh-sv-settings { display: flex; flex-direction: column; gap: 12px; padding: 12px 0; color: var(--dsw-alias-label-primary); }
      .dsh-sv-card {
        display: flex; flex-direction: column; gap: 10px; padding: 16px; border-radius: 12px;
        background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1);
      }
      .dsh-sv-h3 { margin: 0; font-size: 14px; font-weight: 600; color: var(--dsw-alias-label-primary); }
      .dsh-sv-p { margin: 0; font-size: 12.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
      .dsh-sv-toolbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 2px; }
      .dsh-sv-search {
        flex: 1 1 200px; min-width: 160px; box-sizing: border-box; font: inherit; font-size: 12.5px;
        height: 30px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
      }
      .dsh-sv-search:focus { outline: 2px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 35%, transparent); outline-offset: -1px; }
      .dsh-sv-select {
        box-sizing: border-box; font: inherit; font-size: 12px; height: 30px; padding: 0 8px;
        border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
      }
      .dsh-sv-select:focus { outline: 2px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 35%, transparent); outline-offset: -1px; }
      .dsh-sv-toolbar-note { font-size: 11.5px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
      .dsh-sv-table { border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; overflow: hidden; background: var(--dsw-alias-bg-base); }
      .dsh-sv-thead, .dsh-sv-srow { display: grid; grid-template-columns: 52px minmax(0, 1fr) 104px; gap: 10px; align-items: center; }
      .dsh-sv-thead {
        padding: 8px 12px; border-bottom: 1px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-layer-2); font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-secondary);
      }
      .dsh-sv-srows { max-height: 420px; overflow-y: auto; }
      .dsh-sv-srow { padding: 9px 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
      .dsh-sv-srow:last-child { border-bottom: none; }
      .dsh-sv-srow.is-disabled { opacity: .58; }
      .dsh-sv-skillcell { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
      .dsh-sv-skillhead { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .dsh-sv-skillname { font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
      .dsh-sv-pill {
        display: inline-block; font-size: 10.5px; line-height: 16px; padding: 0 6px; border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary);
        border: 1px solid var(--dsw-alias-border-l1); white-space: nowrap;
      }
      .dsh-sv-pill.is-warn { color: var(--dsw-alias-state-warn-primary); }
      .dsh-sv-sdesc { font-size: 11.5px; line-height: 1.45; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
      .dsh-sv-check-label, .dsh-sv-def-label {
        display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px;
        color: var(--dsw-alias-label-secondary); cursor: pointer;
      }
      .dsh-sv-check-label { min-height: 30px; padding: 0 8px; margin-left: -8px; border-radius: 6px; }
      .dsh-sv-check-label:hover { background: var(--dsw-alias-bg-layer-2); }
      .dsh-sv-check-label input, .dsh-sv-def-label input {
        width: 15px; height: 15px; margin: 0; accent-color: var(--dsw-alias-brand-primary);
      }
      .dsh-sv-check-label input:disabled, .dsh-sv-def-label input:disabled { cursor: default; }
      .dsh-sv-empty { padding: 22px 12px; text-align: center; font-size: 12px; color: var(--dsw-alias-label-secondary); }
      .dsh-sv-errorbox { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; color: var(--dsw-alias-state-error-primary); }
      .dsh-sv-summary { font-size: 12px; color: var(--dsw-alias-label-secondary); }
      @media (max-width: 480px) {
        .dsh-sv-thead, .dsh-sv-srow { grid-template-columns: 40px minmax(0, 1fr) 76px; gap: 6px; }
        .dsh-sv-thead { padding: 8px; }
        .dsh-sv-srow { padding: 9px 8px; }
        .dsh-sv-card { padding: 12px; }
      }
    `

    function messageOf(error) {
      return error instanceof Error ? error.message : String(error)
    }

    function fill(template, values) {
      let text = String(template)
      for (const key of Object.keys(values)) text = text.split(`{${key}}`).join(String(values[key]))
      return text
    }

    function useT(props) {
      return typeof props.t === 'function' ? props.t : key => key
    }

    function sourceLabel(t, source) {
      const key = SOURCE_KEYS[source]
      return key === undefined ? source : t(key)
    }

    async function requestState(sessionId) {
      let url = API_STATE
      if (typeof sessionId === 'string' && sessionId.length > 0) url += `?sessionId=${encodeURIComponent(sessionId)}`
      const response = await fetch(url, {
        method: 'GET',
        credentials: 'same-origin',
        headers: { accept: 'application/json' },
      })
      let payload = null
      try { payload = await response.json() } catch {}
      if (!response.ok || payload?.ok !== true) {
        throw new Error(payload?.message ?? `HTTP ${response.status}`)
      }
      return payload.value
    }

    async function requestMutation(body) {
      const response = await fetch(API_MUTATE, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
      })
      let payload = null
      try { payload = await response.json() } catch {}
      if (!response.ok || payload?.ok !== true) {
        throw new Error(payload?.message ?? `HTTP ${response.status}`)
      }
      return payload
    }

    function EyeIcon() {
      return h('svg', {
        width: 14,
        height: 14,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.7,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
      },
        h('path', { d: 'M2.5 12s3.6-6.2 9.5-6.2S21.5 12 21.5 12s-3.6 6.2-9.5 6.2S2.5 12 2.5 12Z' }),
        h('path', { d: 'M9.2 12.2l2 2 3.7-4' }))
    }

    /**
     * Composer control and its fixed-position popover.
     * @param props - `conversation.input.left` slot props, including sessionId and t.
     */
    function SkillControl(props) {
      const t = useT(props)
      const sessionId = typeof props.sessionId === 'string' ? props.sessionId : ''
      const sessionRef = React.useRef(sessionId)
      sessionRef.current = sessionId
      const buttonRef = React.useRef(null)
      const menuRef = React.useRef(null)
      const requestSeq = React.useRef(0)
      const [open, setOpen] = React.useState(false)
      const [rect, setRect] = React.useState(null)
      const [state, setState] = React.useState(null)
      const [loading, setLoading] = React.useState(true)
      const [loadError, setLoadError] = React.useState('')
      const [pending, setPending] = React.useState(null)
      const [mutationError, setMutationError] = React.useState('')

      const load = React.useCallback(async () => {
        const seq = ++requestSeq.current
        setLoading(true)
        setLoadError('')
        try {
          const value = await requestState(sessionId)
          if (seq !== requestSeq.current) return
          setState(value)
        } catch (error) {
          if (seq !== requestSeq.current) return
          setLoadError(messageOf(error))
        } finally {
          if (seq === requestSeq.current) setLoading(false)
        }
      }, [sessionId])

      React.useEffect(() => {
        setOpen(false)
        setRect(null)
        setState(null)
        setLoadError('')
        setPending(null)
        setMutationError('')
        void load()
        return () => { requestSeq.current += 1 }
      }, [load])

      React.useEffect(() => {
        if (!open) return undefined
        const onDown = event => {
          if (event.target instanceof Element
            && (event.target.closest('[data-dsh-sv-menu]') !== null
              || event.target.closest('[data-dsh-sv-trigger]') !== null)) return
          setOpen(false)
        }
        const onKey = event => {
          if (event.key === 'Escape') {
            setOpen(false)
            if (buttonRef.current !== null) buttonRef.current.focus()
          }
        }
        const onResize = () => setOpen(false)
        document.addEventListener('mousedown', onDown)
        document.addEventListener('keydown', onKey)
        window.addEventListener('resize', onResize)
        return () => {
          document.removeEventListener('mousedown', onDown)
          document.removeEventListener('keydown', onKey)
          window.removeEventListener('resize', onResize)
        }
      }, [open])

      // Move focus into the portaled dialog once per opening so Tab continues
      // with its checkboxes instead of walking the rest of the page first.
      React.useEffect(() => {
        if (!open) return undefined
        const frame = window.requestAnimationFrame(() => {
          if (menuRef.current !== null) menuRef.current.focus({ preventScroll: true })
        })
        return () => window.cancelAnimationFrame(frame)
      }, [open])

      const installedByName = new Map((state?.installed ?? []).map(skill => [skill.name, skill]))
      const rows = (state?.managed ?? [])
        .map(item => ({ name: item.name, defaultOn: item.defaultOn, skill: installedByName.get(item.name) }))
        .filter(row => row.skill !== undefined)
      const choices = state?.session?.choices ?? {}
      const visibleCount = rows.reduce((count, row) => count + ((typeof choices[row.name] === 'boolean' ? choices[row.name] : row.defaultOn) ? 1 : 0), 0)
      const total = rows.length
      const showCount = state !== null && total > 0

      const toggleOpen = () => {
        if (open) {
          setOpen(false)
          return
        }
        const node = buttonRef.current
        if (node === null) return
        setRect(node.getBoundingClientRect())
        setOpen(true)
        setMutationError('')
        void load()
      }

      const toggleSkill = async (name, nextVisible) => {
        if (state === null || state.session === null || pending !== null) return
        const forSession = sessionId
        const previous = state
        setPending(name)
        setMutationError('')
        setState(current => current === null ? current : ({
          ...current,
          session: {
            ...current.session,
            choices: { ...(current.session?.choices ?? {}), [name]: nextVisible },
          },
        }))
        try {
          const payload = await requestMutation({
            action: 'set-session',
            sessionId: forSession,
            name,
            visible: nextVisible,
          })
          if (sessionRef.current !== forSession) return
          if (payload.value !== null && payload.value !== undefined) setState(payload.value)
          else await load()
        } catch (error) {
          if (sessionRef.current !== forSession) return
          setState(previous)
          setMutationError(messageOf(error))
        } finally {
          if (sessionRef.current === forSession) setPending(null)
        }
      }

      let body
      if (state === null) {
        if (loading) {
          body = h('div', { className: 'dsh-sv-menu-message' }, t('menu.loading'))
        } else {
          body = h('div', { className: 'dsh-sv-menu-message' },
            h('div', { className: 'dsh-sv-error' }, fill(t('menu.error'), { detail: loadError })),
            h('div', { style: { marginTop: 8 } },
              h('button', {
                type: 'button',
                className: 'dsh-sv-linkbutton',
                onClick: () => { void load() },
              }, t('menu.retry'))))
        }
      } else if (rows.length === 0) {
        body = h('div', { className: 'dsh-sv-menu-message' },
          state.managed.length === 0
            ? h(React.Fragment, null,
              h('strong', null, t('menu.emptyTitle')),
              h('span', null, t('menu.emptyHint')))
            : h('span', null, t('menu.emptyInstalled')))
      } else {
        body = h('div', { className: 'dsh-sv-list', role: 'group', 'aria-label': t('menu.title') },
          rows.map(row => {
            const visible = typeof choices[row.name] === 'boolean' ? choices[row.name] : row.defaultOn
            const desc = typeof row.skill.description === 'string' && row.skill.description.length > 0
              ? row.skill.description
              : t('menu.noDescription')
            return h('label', {
              key: row.name,
              className: 'dsh-sv-row',
              title: desc,
            },
              h('input', {
                type: 'checkbox',
                checked: visible,
                'aria-label': row.name,
                onClick: event => { if (pending !== null) event.preventDefault() },
                onChange: event => { void toggleSkill(row.name, event.currentTarget.checked) },
              }),
              h('span', { className: 'dsh-sv-row-main' },
                h('span', { className: 'dsh-sv-name' }, row.name),
                h('span', { className: 'dsh-sv-desc' }, desc)))
          }))
      }

      const status = mutationError.length > 0
        ? h('div', { className: 'dsh-sv-status', role: 'status' },
          h('span', { className: 'dsh-sv-error' }, fill(t('menu.saveError'), { detail: mutationError })))
        : null

      const menuNode = open && rect !== null
        ? ReactDOM.createPortal(
          h('div', {
            ref: menuRef,
            tabIndex: -1,
            className: 'dsh-sv-menu',
            'data-dsh-sv-menu': 'true',
            role: 'dialog',
            'aria-label': t('menu.title'),
            style: {
              left: Math.round(Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - MENU_WIDTH - 8))),
              bottom: Math.round(Math.max(8, window.innerHeight - rect.top + 6)),
              maxHeight: Math.round(Math.max(170, Math.min(420, rect.top - 10))),
            },
          },
            h('div', { className: 'dsh-sv-menu-head' },
              h('div', { className: 'dsh-sv-menu-title-row' },
                h('h2', { className: 'dsh-sv-menu-title' }, t('menu.title')),
                h('span', { className: 'dsh-sv-menu-scope' }, t('menu.scope')))),
            body,
            status),
          document.body)
        : null

      return h('span', { className: 'dsh-sv-host' },
        h('button', {
          ref: buttonRef,
          type: 'button',
          className: 'dsh-sv-trigger',
          'data-dsh-sv-trigger': 'true',
          'aria-haspopup': 'dialog',
          'aria-expanded': open,
          'aria-label': fill(t('control.aria'), { visible: visibleCount, total }),
          title: t('control.title'),
          disabled: sessionId.length === 0,
          onMouseDown: event => { event.preventDefault() },
          onClick: toggleOpen,
        },
          h(EyeIcon),
          h('span', null, t('control.label')),
          showCount ? h('span', { className: 'dsh-sv-count' }, `${visibleCount}/${total}`) : null),
        menuNode)
    }

    /**
     * Bundle configuration page. Lists every discovered skill with two per-row
     * controls: whether the plugin manages it, and its new-session default.
     */
    function SettingsPage(props) {
      const t = useT(props)
      const requestSeq = React.useRef(0)
      const [state, setState] = React.useState(null)
      const [loading, setLoading] = React.useState(true)
      const [error, setError] = React.useState('')
      const [query, setQuery] = React.useState('')
      const [sourceFilter, setSourceFilter] = React.useState('all')
      const [sortBy, setSortBy] = React.useState('name')
      const [pending, setPending] = React.useState('')
      const [actionError, setActionError] = React.useState('')

      const load = React.useCallback(async () => {
        const seq = ++requestSeq.current
        setLoading(true)
        setError('')
        try {
          const value = await requestState(undefined)
          if (seq !== requestSeq.current) return
          setState(value)
        } catch (caught) {
          if (seq !== requestSeq.current) return
          setError(messageOf(caught))
        } finally {
          if (seq === requestSeq.current) setLoading(false)
        }
      }, [])

      React.useEffect(() => {
        void load()
        return () => { requestSeq.current += 1 }
      }, [load])

      const managedMap = new Map((state?.managed ?? []).map(item => [item.name, item]))

      if (props.view === 'summary') {
        if (state === null) return h('span', { className: 'dsh-sv-summary' }, t('settings.summaryLoading'))
        const visible = state.managed.reduce((count, item) => count + (item.defaultOn ? 1 : 0), 0)
        return h('span', { className: 'dsh-sv-summary' }, fill(t('settings.summary'), { managed: state.managed.length, visible }))
      }

      const installed = state?.installed ?? []
      const installedMap = new Map(installed.map(skill => [skill.name, skill]))
      const missing = (state?.managed ?? [])
        .filter(item => !installedMap.has(item.name))
        .map(item => ({
          name: item.name,
          description: '',
          source: '',
          modelInvocable: true,
          userInvocable: false,
          missing: true,
        }))
      const all = [...installed, ...missing].sort((left, right) => left.name.localeCompare(right.name))
      const term = query.trim().toLowerCase()
      const filtered = all.filter(skill => {
        if (term.length > 0 && !`${skill.name} ${skill.description ?? ''}`.toLowerCase().includes(term)) return false
        return sourceFilter === 'all' || sourceGroupOf(skill) === sourceFilter
      })
      const visibleSkills = [...filtered].sort((left, right) => {
        if (sortBy === 'installedDesc' || sortBy === 'installedAsc') {
          const leftTime = Number.isFinite(left.installedAt) ? left.installedAt : null
          const rightTime = Number.isFinite(right.installedAt) ? right.installedAt : null
          if (leftTime === null && rightTime !== null) return 1
          if (leftTime !== null && rightTime === null) return -1
          if (leftTime !== null && rightTime !== null && leftTime !== rightTime) {
            return sortBy === 'installedDesc' ? rightTime - leftTime : leftTime - rightTime
          }
        }
        return left.name.localeCompare(right.name)
      })

      const changeManaged = async (skill, nextManaged) => {
        if (pending !== '') return
        const existing = managedMap.get(skill.name)
        const defaultOn = existing === undefined ? true : existing.defaultOn
        const previous = state
        setPending(`manage:${skill.name}`)
        setActionError('')
        // Update the clicked checkbox immediately. Waiting for the response
        // makes a controlled checkbox snap back and forth, which reads as a
        // flash when every row is re-rendered.
        setState(current => {
          if (current === null) return current
          if (!nextManaged) return { ...current, managed: current.managed.filter(item => item.name !== skill.name) }
          const others = current.managed.filter(item => item.name !== skill.name)
          return {
            ...current,
            managed: [...others, { name: skill.name, defaultOn }].sort((left, right) => left.name.localeCompare(right.name)),
          }
        })
        try {
          const payload = await requestMutation({
            action: 'set-managed',
            name: skill.name,
            managed: nextManaged,
            defaultOn,
          })
          if (payload.value !== null && payload.value !== undefined) setState(payload.value)
          else await load()
        } catch (caught) {
          setState(previous)
          setActionError(messageOf(caught))
        } finally {
          setPending('')
        }
      }

      const changeDefault = async (name, defaultOn) => {
        if (pending !== '') return
        const previous = state
        setPending(`default:${name}`)
        setActionError('')
        setState(current => current === null ? current : ({
          ...current,
          managed: current.managed.map(item => item.name === name ? { ...item, defaultOn } : item),
        }))
        try {
          const payload = await requestMutation({ action: 'set-default', name, defaultOn })
          if (payload.value !== null && payload.value !== undefined) setState(payload.value)
          else await load()
        } catch (caught) {
          setState(previous)
          setActionError(messageOf(caught))
        } finally {
          setPending('')
        }
      }

      const toolbar = h('div', { className: 'dsh-sv-toolbar' },
        h('input', {
          className: 'dsh-sv-search',
          type: 'search',
          value: query,
          disabled: state === null,
          placeholder: t('settings.search'),
          'aria-label': t('settings.search'),
          onChange: event => { setQuery(event.currentTarget.value) },
        }),
        h('select', {
          className: 'dsh-sv-select',
          value: sourceFilter,
          disabled: state === null,
          title: t('filter.label'),
          'aria-label': t('filter.label'),
          onChange: event => { setSourceFilter(event.currentTarget.value) },
        }, SOURCE_FILTERS.map(value => h('option', { key: value, value }, t(value === 'all' ? 'filter.all' : `filter.${value}`)))),
        h('select', {
          className: 'dsh-sv-select',
          value: sortBy,
          disabled: state === null,
          title: t('sort.hint'),
          'aria-label': t('sort.label'),
          onChange: event => { setSortBy(event.currentTarget.value) },
        }, SORT_OPTIONS.map(value => h('option', { key: value, value }, t(value === 'name' ? 'sort.name' : `sort.${value}`)))),
        state === null ? null : h('span', { className: 'dsh-sv-toolbar-note' },
          term.length > 0 || sourceFilter !== 'all'
            ? fill(t('settings.searchCount'), { shown: visibleSkills.length, total: all.length })
            : fill(t('settings.count'), { managed: state.managed.length, installed: installed.length })))

      let table = null
      if (state !== null) {
        if (all.length === 0) {
          table = h('div', { className: 'dsh-sv-empty' }, t('settings.emptyInstalled'))
        } else if (visibleSkills.length === 0) {
          table = h('div', { className: 'dsh-sv-empty' }, t('settings.emptySearch'))
        } else {
          table = h('div', { className: 'dsh-sv-table' },
            h('div', { className: 'dsh-sv-thead', role: 'row' },
              h('span', null, t('settings.colManage')),
              h('span', null, t('settings.colSkill')),
              h('span', null, t('settings.colDefault'))),
            h('div', { className: 'dsh-sv-srows' },
              visibleSkills.map(skill => {
                const managed = managedMap.get(skill.name)
                const isManaged = managed !== undefined
                const defaultOn = isManaged ? managed.defaultOn === true : false
                const manualOnly = skill.modelInvocable === false
                const disabledRow = !isManaged && (manualOnly || skill.missing === true)
                const source = skill.source === '' ? '' : sourceLabel(t, skill.source)
                const desc = typeof skill.description === 'string' ? skill.description : ''
                return h('div', {
                  key: skill.name,
                  className: `dsh-sv-srow${disabledRow ? ' is-disabled' : ''}`,
                  role: 'row',
                },
                  h('label', {
                    className: 'dsh-sv-check-label',
                    title: t('settings.colManage'),
                  },
                    h('input', {
                      type: 'checkbox',
                      checked: isManaged,
                      disabled: disabledRow,
                      'aria-label': fill(t('settings.manageAria'), { name: skill.name }),
                      onClick: event => { if (pending !== '') event.preventDefault() },
                      onChange: event => { void changeManaged(skill, event.currentTarget.checked) },
                    })),
                  h('div', { className: 'dsh-sv-skillcell', role: 'cell' },
                    h('div', { className: 'dsh-sv-skillhead' },
                      h('span', { className: 'dsh-sv-skillname' }, skill.name),
                      source.length > 0 ? h('span', { className: 'dsh-sv-pill' }, source) : null,
                      manualOnly ? h('span', { className: 'dsh-sv-pill is-warn' }, t('settings.manualOnly')) : null,
                      skill.missing === true ? h('span', { className: 'dsh-sv-pill is-warn' }, t('settings.missing')) : null),
                    desc.length > 0 ? h('div', { className: 'dsh-sv-sdesc' }, desc) : null),
                  h('label', {
                    className: 'dsh-sv-def-label',
                    title: t('settings.colDefault'),
                  },
                    h('input', {
                      type: 'checkbox',
                      checked: isManaged && defaultOn,
                      disabled: !isManaged,
                      'aria-label': fill(t('settings.defaultAria'), { name: skill.name }),
                      onClick: event => { if (pending !== '') event.preventDefault() },
                      onChange: event => { void changeDefault(skill.name, event.currentTarget.checked) },
                    }),
                    h('span', null, !isManaged
                      ? t('settings.defaultDisabled')
                      : defaultOn ? t('settings.defaultOn') : t('settings.defaultOff'))))
              })))
        }
      }

      return h('div', { className: 'dsh-sv-settings' },
        h('section', { className: 'dsh-sv-card' },
          h('h3', { className: 'dsh-sv-h3' }, t('settings.title')),
          h('p', { className: 'dsh-sv-p' }, t('settings.intro')),
          h('p', { className: 'dsh-sv-p' }, t('settings.note')),
          toolbar,
          state === null
            ? (loading
              ? h('div', { className: 'dsh-sv-empty' }, t('settings.loading'))
              : h('div', { className: 'dsh-sv-errorbox' },
                h('span', null, fill(t('settings.error'), { detail: error })),
                h('button', {
                  type: 'button',
                  className: 'dsh-sv-linkbutton',
                  onClick: () => { void load() },
                }, t('settings.retry'))))
            : table,
          actionError.length > 0
            ? h('div', { className: 'dsh-sv-errorbox', role: 'alert' },
              h('span', null, fill(t('settings.saveError'), { detail: actionError })))
            : null,
          h('p', { className: 'dsh-sv-p' }, t('settings.defaultHint')),
          h('p', { className: 'dsh-sv-p' }, t('settings.manualNote'))))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }))

        ctx.effect(() => {
          const style = document.createElement('style')
          style.setAttribute('data-dsh-sv-style', 'true')
          style.textContent = CSS
          document.head.appendChild(style)
          return () => { style.remove() }
        }, 'skill-visibility styles')

        ctx.effect(() => ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'skill-visibility',
          order: 20,
          locale: NS,
        }, props => h(SkillControl, props))))

        ctx.effect(() => ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: BUNDLE,
          locale: NS,
        }, props => h(SettingsPage, props))))
      },
    }
  },
})
