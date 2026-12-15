declare type TemplateType = 'html' | 'mjml'

declare type BuildTemplateFunc = (
  template: string,
  templateParams: string,
  callback: (res: string, err: string) => void,
) => void

interface Window {
  Go: new () => {
    importObject: WebAssembly.Imports
    run(instance: WebAssembly.Instance): Promise<void>
  }
  buildMJMLTemplate?: BuildTemplateFunc
  buildHTMLTemplate?: BuildTemplateFunc
  analyzeTemplate?: (kind: TemplateType, code: string, templateParams: string) => string
  paramsJSONToYAML?: (valuesJSON: string) => string
}
