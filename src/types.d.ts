declare type BuildTemplateFunc = (template: string, templateParams: string, callback: (res: string, err: string) => void) => string

interface Window {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Go: any
  buildMJMLTemplate: BuildTemplateFunc | undefined
  buildHTMLTemplate: BuildTemplateFunc | undefined
}