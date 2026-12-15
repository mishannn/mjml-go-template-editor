import { useMemo } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { html } from '@codemirror/lang-html'
import { xml } from '@codemirror/lang-xml'
import { yaml } from '@codemirror/lang-yaml'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorView } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'

import { cn } from '@/lib/utils'

type EditorLanguage = 'html' | 'mjml' | 'yaml'

interface CodeEditorProps {
  value: string
  onChange?: (value: string) => void
  language: EditorLanguage
  dark: boolean
  readOnly?: boolean
  className?: string
  ariaLabel?: string
}

const basicSetup = {
  lineNumbers: true,
  foldGutter: false,
  highlightActiveLine: true,
  highlightActiveLineGutter: true,
  highlightSelectionMatches: false,
  autocompletion: true,
  bracketMatching: true,
  closeBrackets: true,
  dropCursor: false,
  allowMultipleSelections: false,
  indentOnInput: true,
  closeBracketsKeymap: true,
  defaultKeymap: true,
  searchKeymap: true,
  historyKeymap: true,
  foldKeymap: false,
  completionKeymap: true,
  lintKeymap: false,
}

function createEditorTheme(dark: boolean) {
  const palette = dark
    ? {
        foreground: '#fafafa',
        comment: '#71717a',
        keyword: '#c4b5fd',
        string: '#86efac',
        number: '#fdba74',
        tag: '#fda4af',
        attribute: '#93c5fd',
        function: '#93c5fd',
        type: '#67e8f9',
        punctuation: '#a1a1aa',
        caret: '#fafafa',
        gutter: '#52525b',
        gutterActive: '#a1a1aa',
        activeLine: 'rgba(255, 255, 255, 0.04)',
        selection: 'rgba(96, 165, 250, 0.25)',
        bracket: 'rgba(196, 181, 253, 0.22)',
        search: 'rgba(234, 179, 8, 0.35)',
        popover: '#18181b',
        border: '#27272a',
        muted: '#71717a',
      }
    : {
        foreground: '#18181b',
        comment: '#8b8b94',
        keyword: '#7c3aed',
        string: '#047857',
        number: '#b45309',
        tag: '#be123c',
        attribute: '#1d4ed8',
        function: '#2563eb',
        type: '#0891b2',
        punctuation: '#71717a',
        caret: '#18181b',
        gutter: '#a1a1aa',
        gutterActive: '#52525b',
        activeLine: 'rgba(24, 24, 27, 0.035)',
        selection: 'rgba(59, 130, 246, 0.16)',
        bracket: 'rgba(124, 58, 237, 0.16)',
        search: 'rgba(250, 204, 21, 0.35)',
        popover: '#ffffff',
        border: '#e4e4e7',
        muted: '#a1a1aa',
      }

  const theme = EditorView.theme(
    {
      '&': {
        color: palette.foreground,
        backgroundColor: 'transparent',
        fontSize: '13px',
      },
      '.cm-content': {
        fontFamily: 'var(--font-mono)',
        padding: '12px 0',
        caretColor: palette.caret,
      },
      '.cm-scroller': {
        fontFamily: 'var(--font-mono)',
        lineHeight: '1.65',
      },
      '.cm-gutters': {
        backgroundColor: 'transparent',
        color: palette.gutter,
        border: 'none',
        paddingRight: '4px',
      },
      '.cm-lineNumbers .cm-gutterElement': {
        padding: '0 10px 0 14px',
        minWidth: '42px',
      },
      '.cm-activeLineGutter': {
        backgroundColor: 'transparent',
        color: palette.gutterActive,
      },
      '.cm-activeLine': {
        backgroundColor: palette.activeLine,
      },
      '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': {
        backgroundColor: palette.selection,
      },
      '.cm-cursor, .cm-dropCursor': {
        borderLeftColor: palette.caret,
      },
      '.cm-matchingBracket': {
        backgroundColor: palette.bracket,
        outline: 'none',
      },
      '.cm-tooltip': {
        backgroundColor: palette.popover,
        border: `1px solid ${palette.border}`,
        color: palette.foreground,
        borderRadius: '8px',
        overflow: 'hidden',
      },
      '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
        backgroundColor: palette.selection,
        color: palette.foreground,
      },
      '.cm-panels': {
        backgroundColor: palette.popover,
        color: palette.foreground,
        borderColor: palette.border,
      },
      '.cm-searchMatch': {
        backgroundColor: palette.search,
        outline: '1px solid transparent',
      },
      '.cm-foldPlaceholder': {
        backgroundColor: palette.popover,
        borderColor: palette.border,
        color: palette.muted,
      },
      '.cm-placeholder': {
        color: palette.muted,
      },
    },
    { dark },
  )

  const highlightStyle = HighlightStyle.define([
    { tag: [t.comment, t.meta], color: palette.comment, fontStyle: 'italic' },
    { tag: [t.keyword, t.modifier, t.operatorKeyword, t.controlKeyword], color: palette.keyword },
    { tag: [t.string, t.special(t.string), t.regexp], color: palette.string },
    { tag: [t.number, t.bool, t.null, t.atom], color: palette.number },
    { tag: [t.tagName], color: palette.tag },
    { tag: [t.attributeName, t.propertyName], color: palette.attribute },
    { tag: [t.variableName, t.definition(t.variableName)], color: palette.foreground },
    { tag: [t.typeName, t.className, t.namespace], color: palette.type },
    { tag: [t.function(t.variableName), t.function(t.propertyName)], color: palette.function },
    { tag: [t.operator, t.punctuation, t.bracket, t.angleBracket], color: palette.punctuation },
    { tag: [t.link, t.url], color: palette.attribute, textDecoration: 'underline' },
    { tag: t.invalid, color: '#ef4444' },
  ])

  return [theme, syntaxHighlighting(highlightStyle)]
}

export function CodeEditor({
  value,
  onChange,
  language,
  dark,
  readOnly = false,
  className,
  ariaLabel = 'Code editor',
}: CodeEditorProps) {
  const editorTheme = useMemo(() => createEditorTheme(dark), [dark])
  const languageExtension = useMemo(() => {
    if (language === 'yaml') return yaml()
    if (language === 'mjml') return xml()
    return html()
  }, [language])

  const extensions = useMemo(
    () => [
      languageExtension,
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({ 'aria-label': ariaLabel }),
      ...editorTheme,
    ],
    [languageExtension, ariaLabel, editorTheme],
  )

  return (
    <CodeMirror
      value={value}
      onChange={(nextValue) => onChange?.(nextValue)}
      height="100%"
      theme="none"
      extensions={extensions}
      basicSetup={basicSetup}
      editable={!readOnly}
      readOnly={readOnly}
      className={cn('cm-theme h-full', className)}
    />
  )
}
