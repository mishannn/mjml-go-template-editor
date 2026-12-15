import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react'
import { Toaster, toast } from 'sonner'
import {
  AlertCircle,
  Braces,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  FormInput,
  LayoutTemplate,
  Loader2,
  Mail,
  Monitor,
  Moon,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Tablet,
  X,
} from 'lucide-react'

import { CodeEditor } from '@/components/CodeEditor'
import { ParamBuilder } from '@/components/ParamBuilder'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { DEFAULT_HTML, DEFAULT_MJML, DEFAULT_PARAMS } from '@/defaults'
import { cn } from '@/lib/utils'
import { mergeParamDefaults, type ParamField, type ParamValues } from '@/lib/params'
import { analyzeTemplateInGo, convertValuesToYaml, loadWasm } from '@/lib/wasm'

type Theme = 'light' | 'dark'
type MobileView = 'code' | 'params' | 'preview'
type ParamsTab = 'builder' | 'yaml'
type PreviewTab = 'preview' | 'html'
type Device = 'desktop' | 'tablet' | 'mobile'

const STORAGE_PREFIX = 'go-template-studio:v2'
const TYPE_KEY = `${STORAGE_PREFIX}:type`
const THEME_KEY = `${STORAGE_PREFIX}:theme`
const AUTO_BUILD_KEY = `${STORAGE_PREFIX}:auto-build`
const codeKey = (type: TemplateType) => `${STORAGE_PREFIX}:code:${type}`
const paramsKey = (type: TemplateType) => `${STORAGE_PREFIX}:params:${type}`

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Storage can be unavailable in restricted browsing modes.
  }
}

function getInitialTheme(): Theme {
  const stored = readStorage(THEME_KEY)
  if (stored === 'light' || stored === 'dark') return stored
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function getDefaultCode(type: TemplateType) {
  return type === 'mjml' ? DEFAULT_MJML : DEFAULT_HTML
}

function getInitialState() {
  const storedType = readStorage(TYPE_KEY)
  const type: TemplateType = storedType === 'mjml' ? 'mjml' : 'html'
  return {
    type,
    code: readStorage(codeKey(type)) ?? getDefaultCode(type),
    paramsYaml: readStorage(paramsKey(type)) ?? DEFAULT_PARAMS,
    theme: getInitialTheme(),
    autoBuild: readStorage(AUTO_BUILD_KEY) !== 'false',
  }
}

function TooltipIconButton({
  tooltip,
  children,
  ...props
}: ComponentProps<typeof Button> & { tooltip: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  )
}

function PreviewEmptyState({
  building,
  wasmStatus,
  onBuild,
  mode,
}: {
  building: boolean
  wasmStatus: 'loading' | 'ready' | 'error'
  onBuild: () => void
  mode: PreviewTab
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      <div className="flex size-12 items-center justify-center rounded-2xl border bg-background shadow-sm">
        {mode === 'html' ? (
          <Code2 className="size-5 text-muted-foreground" />
        ) : (
          <Mail className="size-5 text-muted-foreground" />
        )}
      </div>
      <div className="space-y-1">
        <p className="text-sm font-medium">
          {mode === 'html' ? 'No generated HTML yet' : 'Nothing to preview yet'}
        </p>
        <p className="mx-auto max-w-xs text-xs leading-relaxed text-muted-foreground">
          {wasmStatus === 'loading'
            ? 'Loading the Go WebAssembly runtime…'
            : wasmStatus === 'error'
              ? 'The Go WebAssembly runtime failed to load.'
              : building
                ? 'Rendering your template…'
                : mode === 'html'
                  ? 'Press Build to generate the rendered HTML output.'
                  : 'Edit the template and parameters, then press Build or turn on Auto to render it here.'}
        </p>
      </div>
      {wasmStatus === 'ready' && !building && (
        <Button type="button" variant="outline" size="sm" onClick={onBuild}>
          <Play className="size-3.5" /> Build preview
        </Button>
      )}
    </div>
  )
}

function App() {
  const [initial] = useState(getInitialState)
  const [type, setType] = useState<TemplateType>(initial.type)
  const [code, setCode] = useState(initial.code)
  const [paramsYaml, setParamsYaml] = useState(initial.paramsYaml)
  const [theme, setTheme] = useState<Theme>(initial.theme)
  const [autoBuild, setAutoBuild] = useState(initial.autoBuild)

  const [wasmStatus, setWasmStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [wasmError, setWasmError] = useState<string | null>(null)

  const [fields, setFields] = useState<ParamField[]>([])
  const [values, setValues] = useState<ParamValues>({})
  const [templateError, setTemplateError] = useState<string | undefined>()
  const [yamlError, setYamlError] = useState<string | undefined>()

  const [html, setHtml] = useState('')
  const [building, setBuilding] = useState(false)
  const [buildError, setBuildError] = useState<string | null>(null)
  const buildSeq = useRef(0)

  const [paramsTab, setParamsTab] = useState<ParamsTab>('builder')
  const [previewTab, setPreviewTab] = useState<PreviewTab>('preview')
  const [device, setDevice] = useState<Device>('desktop')
  const [mobileView, setMobileView] = useState<MobileView>('code')

  const lineCount = useMemo(() => code.split('\n').length, [code])
  const displayError = buildError ?? wasmError

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', theme === 'dark')
    root.style.colorScheme = theme
    writeStorage(THEME_KEY, theme)
  }, [theme])

  useEffect(() => {
    let cancelled = false
    loadWasm()
      .then(() => {
        if (!cancelled) setWasmStatus('ready')
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setWasmStatus('error')
        setWasmError(error instanceof Error ? error.message : String(error))
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    writeStorage(TYPE_KEY, type)
  }, [type])

  useEffect(() => {
    writeStorage(codeKey(type), code)
  }, [type, code])

  useEffect(() => {
    writeStorage(paramsKey(type), paramsYaml)
  }, [type, paramsYaml])

  useEffect(() => {
    writeStorage(AUTO_BUILD_KEY, String(autoBuild))
  }, [autoBuild])

  useEffect(() => {
    if (wasmStatus !== 'ready') return
    const timer = window.setTimeout(() => {
      const result = analyzeTemplateInGo(type, code, paramsYaml)
      setFields(result.fields)
      setTemplateError(result.templateError || undefined)
      setYamlError(result.yamlError || undefined)
      if (!result.yamlError) {
        setValues((previous) => {
          const next = mergeParamDefaults(result.fields, result.values ?? {})
          return JSON.stringify(previous) === JSON.stringify(next) ? previous : next
        })
      }
    }, 140)
    return () => window.clearTimeout(timer)
  }, [wasmStatus, type, code, paramsYaml])

  const handleValuesChange = useCallback((next: ParamValues) => {
    setValues(next)
    const converted = convertValuesToYaml(next)
    if (converted.error) {
      setYamlError(converted.error)
      return
    }
    setParamsYaml(converted.yaml)
  }, [])

  const runBuild = useCallback(() => {
    if (wasmStatus !== 'ready') return
    const build = type === 'mjml' ? window.buildMJMLTemplate : window.buildHTMLTemplate
    if (!build) {
      setBuildError('Go WebAssembly runtime is not ready yet')
      return
    }

    const seq = ++buildSeq.current
    setBuilding(true)
    setBuildError(null)

    build(code, paramsYaml, (res, err) => {
      if (seq !== buildSeq.current) return
      setBuilding(false)
      if (err) {
        setBuildError(typeof err === 'string' ? err : String(err))
        return
      }
      setHtml(typeof res === 'string' ? res : String(res ?? ''))
    })
  }, [type, code, paramsYaml, wasmStatus])

  useEffect(() => {
    if (wasmStatus !== 'ready' || !autoBuild) return
    const timer = window.setTimeout(() => {
      runBuild()
    }, 500)
    return () => window.clearTimeout(timer)
  }, [wasmStatus, autoBuild, runBuild])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault()
        runBuild()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [runBuild])

  function handleManualBuild() {
    runBuild()
    if (window.matchMedia('(max-width: 1023px)').matches) {
      setMobileView('preview')
    }
  }

  function handleTypeChange(nextType: TemplateType) {
    if (nextType === type) return
    writeStorage(codeKey(type), code)
    writeStorage(paramsKey(type), paramsYaml)

    const nextCode = readStorage(codeKey(nextType)) ?? getDefaultCode(nextType)
    const nextParams = readStorage(paramsKey(nextType)) ?? DEFAULT_PARAMS

    buildSeq.current += 1
    setType(nextType)
    setCode(nextCode)
    setParamsYaml(nextParams)
    setHtml('')
    setBuildError(null)
    setBuilding(false)
    setPreviewTab('preview')
    setFields([])
    setValues({})
    setTemplateError(undefined)
    setYamlError(undefined)
    toast.info(`Switched to ${nextType.toUpperCase()} template`)
  }

  function resetCode() {
    setCode(getDefaultCode(type))
    toast.success('Template reset to default')
  }

  function resetParams() {
    setParamsYaml(DEFAULT_PARAMS)
    toast.success('Parameters reset to default')
  }

  async function copyText(text: string, label: string) {
    if (!text) {
      toast.error(`Nothing to copy — ${label} is empty`)
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      toast.success(`${label} copied to clipboard`)
    } catch {
      try {
        const textarea = document.createElement('textarea')
        textarea.value = text
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        document.execCommand('copy')
        textarea.remove()
        toast.success(`${label} copied to clipboard`)
      } catch {
        toast.error(`Failed to copy ${label.toLowerCase()}`)
      }
    }
  }

  function downloadHtml() {
    if (!html) {
      toast.error('Nothing to download yet')
      return
    }
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = type === 'mjml' ? 'mjml-template.html' : 'html-template.html'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
    toast.success('HTML downloaded')
  }

  function openInNewTab() {
    if (!html) {
      toast.error('Nothing to open yet')
      return
    }
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank', 'noopener,noreferrer')
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  const previewWidthClass =
    device === 'desktop'
      ? 'w-full'
      : device === 'tablet'
        ? 'w-[768px] max-w-full'
        : 'w-[375px] max-w-full'

  return (
    <TooltipProvider>
      <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-muted/40 text-foreground">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur sm:gap-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <Mail className="size-4" />
            </div>
            <div className="hidden min-w-0 sm:block">
              <div className="truncate text-sm leading-tight font-semibold">
                Go Template Studio
              </div>
              <div className="hidden truncate font-mono text-[10px] leading-tight text-muted-foreground lg:block">
                HTML · MJML · Markdown
              </div>
            </div>
          </div>

          <div className="ml-1 lg:ml-3">
            <Tabs
              value={type}
              onValueChange={(value) => handleTypeChange(value as TemplateType)}
            >
              <TabsList className="h-8 bg-muted/80 p-[3px]">
                <TabsTrigger value="html" className="h-6 gap-1.5 px-2.5 text-xs">
                  <FileCode2 className="size-3.5" /> HTML
                </TabsTrigger>
                <TabsTrigger value="mjml" className="h-6 gap-1.5 px-2.5 text-xs">
                  <LayoutTemplate className="size-3.5" /> MJML
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Badge
                  variant="outline"
                  className="h-7 cursor-default gap-1.5 rounded-full bg-background px-2 text-[11px] font-medium max-[380px]:hidden"
                >
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      wasmStatus === 'ready' && 'bg-emerald-500',
                      wasmStatus === 'loading' && 'animate-pulse bg-amber-500',
                      wasmStatus === 'error' && 'bg-destructive',
                    )}
                  />
                  <span className="hidden sm:inline">
                    {wasmStatus === 'ready'
                      ? 'WASM ready'
                      : wasmStatus === 'loading'
                        ? 'Loading'
                        : 'WASM error'}
                  </span>
                </Badge>
              </TooltipTrigger>
              <TooltipContent>
                {wasmStatus === 'error'
                  ? (wasmError ?? 'Failed to load the Go WebAssembly runtime')
                  : wasmStatus === 'ready'
                    ? 'Go WebAssembly runtime is ready'
                    : 'Loading the Go WebAssembly runtime…'}
              </TooltipContent>
            </Tooltip>

            <TooltipIconButton
              tooltip={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle color theme"
            >
              {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </TooltipIconButton>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleManualBuild}
                  disabled={wasmStatus === 'loading'}
                  className="h-8 gap-1.5 px-3 shadow-sm max-[380px]:px-2.5"
                >
                  {building ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Play className="size-3.5 fill-current" />
                  )}
                  <span className="max-[380px]:hidden">Build</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                Build preview
                <kbd className="ml-1.5 rounded bg-primary-foreground/20 px-1 font-mono text-[10px]">
                  Ctrl ↵
                </kbd>
              </TooltipContent>
            </Tooltip>
          </div>
        </header>

        <div className="shrink-0 border-b bg-background px-3 py-2 lg:hidden">
          <Tabs
            value={mobileView}
            onValueChange={(value) => setMobileView(value as MobileView)}
          >
            <TabsList className="h-9 w-full">
              <TabsTrigger value="code" className="text-xs">
                <Code2 className="size-3.5" /> Code
              </TabsTrigger>
              <TabsTrigger value="params" className="text-xs">
                <SlidersHorizontal className="size-3.5" /> Parameters
                {fields.length > 0 && (
                  <Badge variant="secondary" className="ml-0.5 h-4 px-1 text-[10px]">
                    {fields.length}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="preview" className="text-xs">
                <Eye className="size-3.5" /> Preview
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <main className="min-h-0 flex-1 p-3 md:p-4">
          <div className="flex h-full min-h-0 flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)]">
            <div
              className={cn(
                'min-h-0 min-w-0 flex-col gap-3 lg:flex',
                mobileView === 'preview' ? 'hidden' : 'flex flex-1',
              )}
            >
              <section
                className={cn(
                  'min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-card shadow-sm',
                  mobileView === 'code' ? 'flex flex-1' : 'hidden',
                  'lg:flex lg:flex-[1.12]',
                )}
              >
                <div className="flex h-11 shrink-0 items-center gap-2 border-b bg-card/60 px-3">
                  <div className="flex min-w-0 items-center gap-2">
                    {type === 'html' ? (
                      <FileCode2 className="size-4 shrink-0 text-muted-foreground" />
                    ) : (
                      <LayoutTemplate className="size-4 shrink-0 text-muted-foreground" />
                    )}
                    <span className="truncate font-mono text-xs font-medium">
                      {type === 'html' ? 'template.html' : 'template.mjml'}
                    </span>
                    <Badge
                      variant="secondary"
                      className="hidden h-5 px-1.5 text-[10px] font-normal sm:inline-flex"
                    >
                      {lineCount} lines
                    </Badge>
                  </div>
                  <div className="ml-auto flex items-center gap-0.5">
                    <TooltipIconButton
                      tooltip="Copy template"
                      onClick={() => void copyText(code, 'Template')}
                      aria-label="Copy template"
                    >
                      <Copy className="size-4" />
                    </TooltipIconButton>
                    <TooltipIconButton
                      tooltip="Reset template to default"
                      onClick={resetCode}
                      aria-label="Reset template"
                    >
                      <RotateCcw className="size-4" />
                    </TooltipIconButton>
                  </div>
                </div>
                <div className="min-h-0 flex-1">
                  <CodeEditor
                    value={code}
                    onChange={setCode}
                    language={type === 'mjml' ? 'mjml' : 'html'}
                    dark={theme === 'dark'}
                    ariaLabel="Template source code"
                  />
                </div>
              </section>

              <section
                className={cn(
                  'min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-card shadow-sm',
                  mobileView === 'params' ? 'flex flex-1' : 'hidden',
                  'lg:flex lg:flex-[0.88]',
                )}
              >
                <Tabs
                  value={paramsTab}
                  onValueChange={(value) => setParamsTab(value as ParamsTab)}
                  className="min-h-0 flex-1 gap-0"
                >
                  <div className="flex h-11 shrink-0 items-center gap-2 border-b bg-card/60 px-3">
                    <SlidersHorizontal className="size-4 shrink-0 text-muted-foreground" />
                    <span className="text-sm font-medium max-[380px]:hidden">Parameters</span>
                    {fields.length > 0 && (
                      <Badge variant="secondary" className="h-5 px-1.5 text-[10px] max-[380px]:hidden">
                        {fields.length}
                      </Badge>
                    )}
                    <div className="ml-auto flex items-center gap-1">
                      <TabsList className="h-8 bg-muted/80 p-[3px]">
                        <TabsTrigger value="builder" className="h-6 gap-1 px-2 text-xs">
                          <FormInput className="size-3.5" /> Builder
                        </TabsTrigger>
                        <TabsTrigger value="yaml" className="h-6 gap-1 px-2 text-xs">
                          <Braces className="size-3.5" /> YAML
                        </TabsTrigger>
                      </TabsList>
                      <TooltipIconButton
                        tooltip="Reset parameters to default"
                        onClick={resetParams}
                        aria-label="Reset parameters"
                        className="size-7"
                      >
                        <RotateCcw className="size-3.5" />
                      </TooltipIconButton>
                    </div>
                  </div>

                  <TabsContent
                    value="builder"
                    className="app-scroll m-0 min-h-0 flex-1 overflow-auto p-3"
                  >
                    <ParamBuilder
                      fields={fields}
                      values={values}
                      onChange={handleValuesChange}
                      templateError={templateError}
                      yamlError={yamlError}
                    />
                  </TabsContent>

                  <TabsContent
                    value="yaml"
                    className="m-0 flex min-h-0 flex-1 flex-col"
                  >
                    {yamlError && (
                      <div className="flex items-start gap-2 border-b border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                        <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                        <span className="min-w-0 font-mono text-[11px] break-words">
                          {yamlError}
                        </span>
                      </div>
                    )}
                    <div className="min-h-0 flex-1">
                      <CodeEditor
                        value={paramsYaml}
                        onChange={setParamsYaml}
                        language="yaml"
                        dark={theme === 'dark'}
                        ariaLabel="Template parameters in YAML"
                      />
                    </div>
                  </TabsContent>
                </Tabs>
              </section>
            </div>

            <section
              className={cn(
                'min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-card shadow-sm lg:flex',
                mobileView === 'preview' ? 'flex flex-1' : 'hidden',
              )}
            >
              <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b bg-card/60 px-3 py-1.5">
                <div className="flex items-center gap-2">
                  <Eye className="size-4 shrink-0 text-muted-foreground" />
                  <span className="text-sm font-medium">Preview</span>
                </div>

                <Tabs
                  value={previewTab}
                  onValueChange={(value) => setPreviewTab(value as PreviewTab)}
                >
                  <TabsList className="h-8 bg-muted/80 p-[3px]">
                    <TabsTrigger value="preview" className="h-6 gap-1 px-2 text-xs">
                      <Eye className="size-3.5" /> Email
                    </TabsTrigger>
                    <TabsTrigger value="html" className="h-6 gap-1 px-2 text-xs">
                      <Code2 className="size-3.5" /> HTML
                    </TabsTrigger>
                  </TabsList>
                </Tabs>

                <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground select-none">
                    <Switch
                      checked={autoBuild}
                      onCheckedChange={setAutoBuild}
                      aria-label="Rebuild automatically"
                    />
                    <span className="hidden sm:inline">Auto</span>
                  </label>

                  {previewTab === 'preview' && html && (
                    <div className="flex items-center gap-0.5 rounded-lg bg-muted/80 p-[3px]">
                      {(
                        [
                          { id: 'desktop', label: 'Desktop', icon: Monitor },
                          { id: 'tablet', label: 'Tablet', icon: Tablet },
                          { id: 'mobile', label: 'Mobile', icon: Smartphone },
                        ] as const
                      ).map(({ id, label, icon: Icon }) => (
                        <Tooltip key={id}>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => setDevice(id)}
                              aria-label={`${label} preview width`}
                              aria-pressed={device === id}
                              className={cn(
                                'size-6 rounded-md text-muted-foreground hover:text-foreground',
                                device === id &&
                                  'bg-background text-foreground shadow-sm hover:bg-background dark:bg-input/60',
                              )}
                            >
                              <Icon className="size-3.5" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>{label}</TooltipContent>
                        </Tooltip>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-0.5">
                    <TooltipIconButton
                      tooltip="Copy generated HTML"
                      onClick={() => void copyText(html, 'HTML')}
                      disabled={!html}
                      aria-label="Copy generated HTML"
                    >
                      <Copy className="size-4" />
                    </TooltipIconButton>
                    <TooltipIconButton
                      tooltip="Open preview in a new tab"
                      onClick={openInNewTab}
                      disabled={!html}
                      aria-label="Open preview in a new tab"
                    >
                      <ExternalLink className="size-4" />
                    </TooltipIconButton>
                    <TooltipIconButton
                      tooltip="Download HTML"
                      onClick={downloadHtml}
                      disabled={!html}
                      aria-label="Download generated HTML"
                    >
                      <Download className="size-4" />
                    </TooltipIconButton>
                  </div>
                </div>
              </div>

              {displayError && (
                <div className="flex items-start gap-2 border-b border-destructive/20 bg-destructive/5 px-3 py-2.5 text-destructive">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium">
                      {wasmError && !buildError ? 'Runtime error' : 'Build failed'}
                    </p>
                    <pre className="app-scroll mt-0.5 max-h-24 overflow-auto font-mono text-[11px] leading-relaxed break-words whitespace-pre-wrap">
                      {displayError}
                    </pre>
                  </div>
                  {buildError && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="size-6 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => setBuildError(null)}
                      aria-label="Dismiss error"
                    >
                      <X className="size-3.5" />
                    </Button>
                  )}
                </div>
              )}

              {previewTab === 'html' ? (
                <div className="relative min-h-0 flex-1">
                  {html ? (
                    <CodeEditor
                      value={html}
                      language="html"
                      dark={theme === 'dark'}
                      readOnly
                      ariaLabel="Generated HTML output"
                    />
                  ) : (
                    <div className="preview-surface h-full">
                      <PreviewEmptyState
                        mode="html"
                        building={building}
                        wasmStatus={wasmStatus}
                        onBuild={handleManualBuild}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="preview-surface relative min-h-0 flex-1 overflow-hidden">
                  {html ? (
                    <div className="app-scroll flex h-full w-full justify-center overflow-auto p-2 sm:p-4">
                      <div
                        className={cn(
                          'h-full shrink-0 overflow-hidden rounded-xl border border-border bg-white shadow-lg transition-[width] duration-300 ease-out',
                          previewWidthClass,
                        )}
                      >
                        <iframe
                          title="Email preview"
                          srcDoc={html}
                          className="h-full w-full border-0 bg-white"
                          sandbox="allow-popups allow-popups-to-escape-sandbox"
                        />
                      </div>
                    </div>
                  ) : (
                    <PreviewEmptyState
                      mode="preview"
                      building={building}
                      wasmStatus={wasmStatus}
                      onBuild={handleManualBuild}
                    />
                  )}
                  {building && (
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 overflow-hidden">
                      <div className="building-bar h-full w-1/3 bg-primary" />
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        </main>

        <Toaster theme={theme} position="bottom-right" richColors closeButton />
      </div>
    </TooltipProvider>
  )
}

export default App
