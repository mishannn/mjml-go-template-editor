import type { ParamField, ParamValues } from './params'

export interface AnalyzeResponse {
  fields: ParamField[]
  values: ParamValues
  templateError?: string
  yamlError?: string
}

let loadPromise: Promise<void> | null = null

export function loadWasm(): Promise<void> {
  if (loadPromise) {
    return loadPromise
  }

  loadPromise = (async () => {
    const go = new window.Go()
    const response = await fetch(`${import.meta.env.BASE_URL}main.wasm`)
    if (!response.ok) {
      throw new Error(`Failed to fetch main.wasm (${response.status} ${response.statusText})`)
    }
    const bytes = await response.arrayBuffer()
    const result = await WebAssembly.instantiate(bytes, go.importObject)
    void go.run(result.instance).catch((error) => {
      console.error('Go WASM runtime exited with an error:', error)
    })

    if (typeof window.analyzeTemplate !== 'function' || typeof window.paramsJSONToYAML !== 'function') {
      throw new Error('Go WASM runtime did not register its functions')
    }
  })()

  return loadPromise
}

export function analyzeTemplateInGo(
  kind: TemplateType,
  code: string,
  paramsYaml: string,
): AnalyzeResponse {
  const analyze = window.analyzeTemplate
  if (!analyze) {
    return { fields: [], values: {} }
  }

  try {
    const parsed = JSON.parse(analyze(kind, code, paramsYaml)) as Partial<AnalyzeResponse>
    return {
      fields: Array.isArray(parsed.fields) ? parsed.fields : [],
      values: parsed.values && typeof parsed.values === 'object' ? parsed.values : {},
      templateError: parsed.templateError,
      yamlError: parsed.yamlError,
    }
  } catch (error) {
    return {
      fields: [],
      values: {},
      templateError: error instanceof Error ? error.message : String(error),
    }
  }
}

export function convertValuesToYaml(values: ParamValues): { yaml: string; error?: string } {
  const convert = window.paramsJSONToYAML
  if (!convert) {
    return { yaml: '', error: 'Go WASM runtime is not ready yet' }
  }

  try {
    const parsed = JSON.parse(convert(JSON.stringify(values))) as { yaml?: string; error?: string }
    return { yaml: parsed.yaml ?? '', error: parsed.error }
  } catch (error) {
    return { yaml: '', error: error instanceof Error ? error.message : String(error) }
  }
}
