export type ParamKind = 'string' | 'number' | 'boolean' | 'array' | 'object'

export interface ParamSchema {
  kind: ParamKind
  fields?: ParamField[]
  item?: ParamSchema
}

export interface ParamField extends ParamSchema {
  name: string
  origin?: 'template' | 'yaml'
}

export type ParamValues = Record<string, unknown>

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function defaultValueForSchema(schema: ParamSchema): unknown {
  switch (schema.kind) {
    case 'object': {
      const result: ParamValues = {}
      for (const field of schema.fields ?? []) {
        result[field.name] = defaultValueForSchema(field)
      }
      return result
    }
    case 'array':
      return []
    case 'number':
      return 0
    case 'boolean':
      return false
    case 'string':
    default:
      return ''
  }
}

export function mergeParamDefaults(fields: ParamField[], values: ParamValues): ParamValues {
  const result: ParamValues = { ...values }
  for (const field of fields) {
    const current = result[field.name]
    if (current === undefined || current === null) {
      result[field.name] = defaultValueForSchema(field)
    } else if (field.kind === 'object' && isRecord(current)) {
      result[field.name] = mergeParamDefaults(field.fields ?? [], current)
    } else if (field.kind === 'array' && Array.isArray(current) && field.item?.kind === 'object') {
      result[field.name] = current.map((item) =>
        isRecord(item) ? mergeParamDefaults(field.item?.fields ?? [], item) : item,
      )
    }
  }
  return result
}
