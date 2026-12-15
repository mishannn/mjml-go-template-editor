import { useState } from 'react'
import { AlertCircle, Braces, Info, List, Plus, Trash2 } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
  defaultValueForSchema,
  isRecord,
  type ParamField,
  type ParamSchema,
  type ParamValues,
} from '@/lib/params'

interface ParamBuilderProps {
  fields: ParamField[]
  values: ParamValues
  onChange: (values: ParamValues) => void
  templateError?: string
  yamlError?: string
}

function OriginBadge({ field }: { field: ParamField }) {
  if (field.origin !== 'yaml') return null
  return (
    <Badge
      variant="outline"
      className="h-4 px-1.5 text-[10px] font-normal text-muted-foreground"
    >
      extra
    </Badge>
  )
}

function NumberField({
  value,
  onChange,
  id,
}: {
  value: number
  onChange: (value: number) => void
  id?: string
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const safeValue = Number.isFinite(value) ? value : 0

  return (
    <Input
      id={id}
      type="text"
      inputMode="decimal"
      value={editing ? draft : String(safeValue)}
      onFocus={() => {
        setEditing(true)
        setDraft(String(safeValue))
      }}
      onBlur={() => {
        setEditing(false)
        if (draft.trim() === '' || !Number.isFinite(Number(draft))) {
          return
        }
        const parsed = Number(draft)
        if (parsed !== safeValue) {
          onChange(parsed)
        }
      }}
      onChange={(event) => {
        const next = event.target.value
        setDraft(next)
        if (next.trim() !== '' && Number.isFinite(Number(next))) {
          onChange(Number(next))
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur()
        }
      }}
      className="font-mono text-[13px]"
      spellCheck={false}
    />
  )
}

function ScalarControl({
  schema,
  name,
  value,
  onChange,
  id,
}: {
  schema: ParamSchema
  name: string
  value: unknown
  onChange: (value: unknown) => void
  id?: string
}) {
  if (schema.kind === 'boolean') {
    const checked = Boolean(value)
    return (
      <Switch
        checked={checked}
        onCheckedChange={(next) => onChange(next)}
        aria-label={name}
      />
    )
  }

  if (schema.kind === 'number') {
    const numericValue =
      typeof value === 'number'
        ? value
        : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))
          ? Number(value)
          : 0
    return <NumberField id={id} value={numericValue} onChange={onChange} />
  }

  const stringValue = typeof value === 'string' ? value : value == null ? '' : String(value)
  const multiline = stringValue.includes('\n')

  if (multiline) {
    const rows = Math.min(12, Math.max(3, stringValue.split('\n').length))
    return (
      <Textarea
        id={id}
        value={stringValue}
        onChange={(event) => onChange(event.target.value)}
        rows={rows}
        aria-label={name}
        className="resize-y font-mono text-[13px] leading-relaxed"
        spellCheck={false}
      />
    )
  }

  return (
    <Input
      id={id}
      value={stringValue}
      onChange={(event) => onChange(event.target.value)}
      aria-label={name}
      className="font-mono text-[13px]"
      spellCheck={false}
    />
  )
}

function ArrayItem({
  index,
  schema,
  value,
  onChange,
  onRemove,
}: {
  index: number
  schema: ParamSchema
  value: unknown
  onChange: (value: unknown) => void
  onRemove: () => void
}) {
  if (schema.kind === 'object') {
    const objectValue = isRecord(value) ? value : {}
    const fields = schema.fields ?? []

    return (
      <div className="rounded-md border bg-background/70 p-2.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-muted-foreground">#{index + 1}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-6 text-muted-foreground hover:text-destructive"
            onClick={onRemove}
            aria-label={`Remove item ${index + 1}`}
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
        {fields.length === 0 ? (
          <p className="text-xs text-muted-foreground">Empty object</p>
        ) : (
          <div className="space-y-2.5">
            {fields.map((field) => (
              <FieldBlock
                key={field.name}
                field={field}
                value={objectValue[field.name]}
                onChange={(next) => onChange({ ...objectValue, [field.name]: next })}
              />
            ))}
          </div>
        )}
      </div>
    )
  }

  if (schema.kind === 'array') {
    const items = Array.isArray(value) ? value : []
    const itemSchema = schema.item ?? { kind: 'string' as const }
    return (
      <div className="rounded-md border bg-background/70 p-2.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-muted-foreground">#{index + 1}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-6 text-muted-foreground hover:text-destructive"
            onClick={onRemove}
            aria-label={`Remove item ${index + 1}`}
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
        <div className="space-y-2">
          {items.map((item, itemIndex) => (
            <ArrayItem
              key={itemIndex}
              index={itemIndex}
              schema={itemSchema}
              value={item}
              onChange={(next) => {
                const copy = [...items]
                copy[itemIndex] = next
                onChange(copy)
              }}
              onRemove={() => onChange(items.filter((_, i) => i !== itemIndex))}
            />
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 w-full border-dashed text-xs"
            onClick={() => onChange([...items, defaultValueForSchema(itemSchema)])}
          >
            <Plus className="size-3.5" /> Add item
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-1.5">
      <div className="min-w-0 flex-1">
        <ScalarControl
          schema={schema}
          name={`item-${index + 1}`}
          value={value}
          onChange={onChange}
        />
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="size-7 shrink-0 text-muted-foreground hover:text-destructive"
        onClick={onRemove}
        aria-label={`Remove item ${index + 1}`}
      >
        <Trash2 className="size-3.5" />
      </Button>
    </div>
  )
}

function FieldBlock({
  field,
  value,
  onChange,
  depth = 0,
}: {
  field: ParamField
  value: unknown
  onChange: (value: unknown) => void
  depth?: number
}) {
  if (field.kind === 'object') {
    const objectValue = isRecord(value) ? value : {}
    const childFields = field.fields ?? []

    return (
      <div
        className={cn(
          'overflow-hidden rounded-lg border bg-muted/30',
          depth > 0 && 'bg-background/50',
        )}
      >
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <Braces className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="font-mono text-xs font-semibold">{field.name}</span>
          <Badge variant="secondary" className="h-4 px-1.5 text-[10px] font-normal">
            object
          </Badge>
          <OriginBadge field={field} />
        </div>
        <div className="space-y-3 p-3">
          {childFields.length === 0 ? (
            <p className="text-xs text-muted-foreground">No fields</p>
          ) : (
            childFields.map((child) => (
              <FieldBlock
                key={child.name}
                field={child}
                value={objectValue[child.name]}
                onChange={(next) => onChange({ ...objectValue, [child.name]: next })}
                depth={depth + 1}
              />
            ))
          )}
        </div>
      </div>
    )
  }

  if (field.kind === 'array') {
    const items = Array.isArray(value) ? value : []
    const itemSchema = field.item ?? { kind: 'string' as const }

    return (
      <div
        className={cn(
          'overflow-hidden rounded-lg border bg-muted/30',
          depth > 0 && 'bg-background/50',
        )}
      >
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <List className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="font-mono text-xs font-semibold">{field.name}</span>
          <Badge variant="secondary" className="h-4 px-1.5 text-[10px] font-normal">
            list · {items.length}
          </Badge>
          <OriginBadge field={field} />
        </div>
        <div className="space-y-2 p-3">
          {items.length === 0 && <p className="text-xs text-muted-foreground">No items yet.</p>}
          {items.map((item, index) => (
            <ArrayItem
              key={index}
              index={index}
              schema={itemSchema}
              value={item}
              onChange={(next) => {
                const copy = [...items]
                copy[index] = next
                onChange(copy)
              }}
              onRemove={() => onChange(items.filter((_, i) => i !== index))}
            />
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 w-full border-dashed text-xs"
            onClick={() => onChange([...items, defaultValueForSchema(itemSchema)])}
          >
            <Plus className="size-3.5" /> Add item
          </Button>
        </div>
      </div>
    )
  }

  if (field.kind === 'boolean') {
    const checked = Boolean(value)
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border bg-background/60 px-3 py-2 dark:bg-input/20">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-mono text-xs font-medium">{field.name}</span>
          <OriginBadge field={field} />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="font-mono text-[11px] text-muted-foreground">
            {checked ? 'true' : 'false'}
          </span>
          <Switch checked={checked} onCheckedChange={(next) => onChange(next)} aria-label={field.name} />
        </div>
      </div>
    )
  }

  const inputId = `param-${depth}-${field.name}`

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <Label htmlFor={inputId} className="font-mono text-xs font-medium text-foreground/90">
          {field.name}
        </Label>
        <OriginBadge field={field} />
      </div>
      <ScalarControl
        schema={field}
        name={field.name}
        value={value}
        onChange={onChange}
        id={inputId}
      />
    </div>
  )
}

export function ParamBuilder({
  fields,
  values,
  onChange,
  templateError,
  yamlError,
}: ParamBuilderProps) {
  const [newName, setNewName] = useState('')
  const trimmedName = newName.trim()
  const canAdd =
    trimmedName !== '' && !Object.prototype.hasOwnProperty.call(values, trimmedName)

  function addParameter() {
    if (!canAdd) return
    onChange({ ...values, [trimmedName]: '' })
    setNewName('')
  }

  return (
    <div className="space-y-4">
      {templateError && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <div className="min-w-0">
            <p className="font-medium">Template syntax error</p>
            <p className="mt-0.5 font-mono text-[11px] break-words opacity-90">{templateError}</p>
          </div>
        </div>
      )}
      {yamlError && (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <div className="min-w-0">
            <p className="font-medium">YAML error</p>
            <p className="mt-0.5 font-mono text-[11px] break-words opacity-90">{yamlError}</p>
          </div>
        </div>
      )}

      {fields.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center">
          <div className="flex size-9 items-center justify-center rounded-lg bg-muted">
            <Braces className="size-4 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium">No parameters found</p>
          <p className="max-w-xs text-xs text-muted-foreground">
            Reference values in your template with <code className="font-mono">{'{{ .Name }}'}</code> or add one below.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {fields.map((field) => (
            <FieldBlock
              key={field.name}
              field={field}
              value={values[field.name]}
              onChange={(next) => onChange({ ...values, [field.name]: next })}
            />
          ))}
        </div>
      )}

      <div className="flex items-center gap-2 border-t border-dashed pt-3">
        <Input
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
          placeholder="newParam"
          aria-label="New parameter name"
          className="h-8 font-mono text-xs"
          spellCheck={false}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              addParameter()
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={addParameter}
          disabled={!canAdd}
          className="shrink-0"
        >
          <Plus className="size-3.5" /> Add
        </Button>
      </div>
    </div>
  )
}
