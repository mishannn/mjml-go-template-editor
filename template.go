package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	htmltemplate "html/template"
	"reflect"
	"sort"
	"strings"
	texttemplate "text/template"
	"text/template/parse"
	"time"

	"github.com/preslavrachev/gomjml/mjml"
	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/extension"
	"gopkg.in/yaml.v3"
)

var markdownEngine = goldmark.New(goldmark.WithExtensions(extension.GFM))

func renderMarkdownHTML(markdown goldmark.Markdown, source string) (htmltemplate.HTML, error) {
	var buf bytes.Buffer
	if err := markdown.Convert([]byte(source), &buf); err != nil {
		return "", fmt.Errorf("render markdown: %w", err)
	}

	//nolint:gosec // G203: goldmark escapes text, omits raw HTML and strips dangerous URLs.
	return htmltemplate.HTML(buf.String()), nil
}

func templateFuncMap() htmltemplate.FuncMap {
	return htmltemplate.FuncMap{
		"markdown": func(source string) (htmltemplate.HTML, error) {
			return renderMarkdownHTML(markdownEngine, source)
		},
	}
}

func parseParamsYAML(paramsYAML string) (map[string]any, error) {
	params := map[string]any{}
	if strings.TrimSpace(paramsYAML) == "" {
		return params, nil
	}

	if err := yaml.Unmarshal([]byte(paramsYAML), &params); err != nil {
		return nil, fmt.Errorf("can't parse params: %w", err)
	}
	if params == nil {
		params = map[string]any{}
	}
	return params, nil
}

func buildHTMLFromTemplate(code, paramsYAML string) (string, error) {
	params, err := parseParamsYAML(paramsYAML)
	if err != nil {
		return "", err
	}

	tmpl, err := htmltemplate.New("tmpl").Funcs(templateFuncMap()).Option("missingkey=error").Parse(code)
	if err != nil {
		return "", fmt.Errorf("can't parse template: %w", err)
	}

	var buf strings.Builder
	if err := tmpl.Execute(&buf, params); err != nil {
		return "", fmt.Errorf("can't execute template: %w", err)
	}
	return buf.String(), nil
}

func buildMJMLFromTemplate(code, paramsYAML string) (string, error) {
	params, err := parseParamsYAML(paramsYAML)
	if err != nil {
		return "", err
	}

	renderedMJML, err := mjml.Render(code)
	if err != nil {
		return "", fmt.Errorf("can't render MJML: %w", err)
	}

	tmpl, err := htmltemplate.New("tmpl").Funcs(templateFuncMap()).Option("missingkey=error").Parse(renderedMJML)
	if err != nil {
		return "", fmt.Errorf("can't parse template: %w", err)
	}

	var buf strings.Builder
	if err := tmpl.Execute(&buf, params); err != nil {
		return "", fmt.Errorf("can't execute template: %w", err)
	}
	return buf.String(), nil
}

// AnalyzeResult is returned to the frontend by analyzeTemplate. It describes
// the parameters referenced by the template AST together with the values
// parsed from the current YAML document.
type AnalyzeResult struct {
	Fields        []*ParamField  `json:"fields"`
	Values        map[string]any `json:"values"`
	TemplateError string         `json:"templateError,omitempty"`
	YAMLError     string         `json:"yamlError,omitempty"`
}

type ParamSchema struct {
	Kind   string        `json:"kind"`
	Fields []*ParamField `json:"fields,omitempty"`
	Item   *ParamSchema  `json:"item,omitempty"`
}

type ParamField struct {
	Name   string        `json:"name"`
	Kind   string        `json:"kind"`
	Origin string        `json:"origin,omitempty"`
	Fields []*ParamField `json:"fields,omitempty"`
	Item   *ParamSchema  `json:"item,omitempty"`
}

type schemaNode struct {
	name        string
	kind        string
	origin      string
	children    []*schemaNode
	childByName map[string]*schemaNode
	item        *schemaNode
}

func newSchemaNode(name string) *schemaNode {
	return &schemaNode{name: name, childByName: map[string]*schemaNode{}}
}

func (n *schemaNode) child(name string, origin string) *schemaNode {
	if existing, ok := n.childByName[name]; ok {
		if existing.origin == "" && origin != "" {
			existing.origin = origin
		}
		return existing
	}
	child := newSchemaNode(name)
	child.origin = origin
	n.children = append(n.children, child)
	n.childByName[name] = child
	return child
}

func (n *schemaNode) ensureItem() *schemaNode {
	if n.item == nil {
		n.item = newSchemaNode("")
	}
	return n.item
}

func analyzeTemplate(_ string, code, paramsYAML string) AnalyzeResult {
	result := AnalyzeResult{
		Fields: []*ParamField{},
		Values: map[string]any{},
	}

	root := newSchemaNode("")

	if strings.TrimSpace(code) != "" {
		if err := collectTemplateParams(root, code); err != nil {
			result.TemplateError = err.Error()
		}
	}

	if strings.TrimSpace(paramsYAML) != "" {
		var raw any
		if err := yaml.Unmarshal([]byte(paramsYAML), &raw); err != nil {
			result.YAMLError = "can't parse params: " + err.Error()
		} else {
			normalized := normalizeYAMLValue(raw)
			if normalized == nil {
				normalized = map[string]any{}
			}
			valuesMap, ok := normalized.(map[string]any)
			if !ok {
				result.YAMLError = "params must be a YAML mapping (key: value)"
			} else {
				result.Values = valuesMap
				mergeYAMLMap(root, valuesMap)
			}
		}
	}

	finalizeSchema(root)
	result.Fields = schemaToFields(root)
	return result
}

func paramsJSONToYAML(valuesJSON string) (string, error) {
	decoder := json.NewDecoder(strings.NewReader(valuesJSON))
	decoder.UseNumber()

	var raw any
	if err := decoder.Decode(&raw); err != nil {
		return "", fmt.Errorf("can't parse values JSON: %w", err)
	}

	values, ok := convertJSONNumbers(raw).(map[string]any)
	if !ok {
		return "", fmt.Errorf("values must be a JSON object")
	}

	encoded, err := yaml.Marshal(values)
	if err != nil {
		return "", fmt.Errorf("can't encode YAML: %w", err)
	}
	return string(encoded), nil
}

func convertJSONNumbers(value any) any {
	switch v := value.(type) {
	case map[string]any:
		out := make(map[string]any, len(v))
		for key, item := range v {
			out[key] = convertJSONNumbers(item)
		}
		return out
	case []any:
		out := make([]any, len(v))
		for i, item := range v {
			out[i] = convertJSONNumbers(item)
		}
		return out
	case json.Number:
		if i, err := v.Int64(); err == nil {
			return i
		}
		if f, err := v.Float64(); err == nil {
			return f
		}
		return v.String()
	default:
		return value
	}
}

func normalizeYAMLValue(value any) any {
	switch v := value.(type) {
	case map[string]any:
		out := make(map[string]any, len(v))
		for key, item := range v {
			out[key] = normalizeYAMLValue(item)
		}
		return out
	case map[any]any:
		out := make(map[string]any, len(v))
		for key, item := range v {
			out[fmt.Sprint(key)] = normalizeYAMLValue(item)
		}
		return out
	case []any:
		out := make([]any, len(v))
		for i, item := range v {
			out[i] = normalizeYAMLValue(item)
		}
		return out
	case time.Time:
		return v.Format(time.RFC3339)
	default:
		return value
	}
}

func kindFromValue(value any) string {
	switch value.(type) {
	case nil:
		return ""
	case string, time.Time:
		return "string"
	case bool:
		return "boolean"
	case map[string]any, map[any]any:
		return "object"
	case []any:
		return "array"
	}

	rv := reflect.ValueOf(value)
	switch rv.Kind() {
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64,
		reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64,
		reflect.Float32, reflect.Float64:
		return "number"
	}
	return ""
}

func mergeYAMLMap(node *schemaNode, values map[string]any) {
	keys := make([]string, 0, len(values))
	for key := range values {
		keys = append(keys, key)
	}
	sort.Strings(keys)

	for _, key := range keys {
		field := node.child(key, "yaml")
		mergeYAMLIntoNode(field, values[key])
	}
}

func mergeYAMLIntoNode(node *schemaNode, value any) {
	switch v := value.(type) {
	case map[string]any:
		node.kind = "object"
		mergeYAMLMap(node, v)
	case []any:
		node.kind = "array"
		item := node.ensureItem()
		for _, element := range v {
			mergeYAMLItem(item, element)
		}
	case nil:
		if node.kind == "" && len(node.children) == 0 && node.item == nil {
			node.kind = "string"
		}
	default:
		kind := kindFromValue(value)
		if len(node.children) == 0 && node.item == nil {
			node.kind = kind
		}
	}
}

func mergeYAMLItem(item *schemaNode, value any) {
	switch v := value.(type) {
	case map[string]any:
		item.kind = "object"
		mergeYAMLMap(item, v)
	case []any:
		item.kind = "array"
		subItem := item.ensureItem()
		for _, element := range v {
			mergeYAMLItem(subItem, element)
		}
	default:
		if len(item.children) == 0 && item.item == nil {
			if kind := kindFromValue(value); kind != "" {
				item.kind = kind
			}
		}
	}
}

func finalizeSchema(node *schemaNode) {
	if node.kind == "array" || node.item != nil {
		node.kind = "array"
		item := node.ensureItem()
		finalizeSchema(item)
		return
	}
	if len(node.children) > 0 || node.kind == "object" {
		node.kind = "object"
		for _, child := range node.children {
			if child.origin == "" {
				child.origin = "yaml"
			}
			finalizeSchema(child)
			if child.origin == "" {
				child.origin = "yaml"
			}
		}
		return
	}
	if node.kind == "" {
		node.kind = "string"
	}
}

func schemaToFields(node *schemaNode) []*ParamField {
	fields := make([]*ParamField, 0, len(node.children))
	for _, child := range node.children {
		field := &ParamField{
			Name:   child.name,
			Kind:   child.kind,
			Origin: child.origin,
		}
		if child.kind == "object" {
			field.Fields = schemaToFields(child)
		}
		if child.kind == "array" {
			field.Item = schemaToSchema(child.item)
		}
		fields = append(fields, field)
	}
	return fields
}

func schemaToSchema(node *schemaNode) *ParamSchema {
	if node == nil {
		return &ParamSchema{Kind: "string"}
	}
	kind := node.kind
	if kind == "" {
		if len(node.children) > 0 {
			kind = "object"
		} else {
			kind = "string"
		}
	}
	result := &ParamSchema{Kind: kind}
	if kind == "object" {
		result.Fields = schemaToFields(node)
	}
	if kind == "array" {
		result.Item = schemaToSchema(node.item)
	}
	return result
}

// --- Go template AST parameter extraction ---

type varBinding struct {
	path     string
	resolved bool
}

type walkContext struct {
	dot     string
	unknown bool
	vars    map[string]varBinding
}

func (c *walkContext) clone() *walkContext {
	vars := make(map[string]varBinding, len(c.vars))
	for key, value := range c.vars {
		vars[key] = value
	}
	return &walkContext{dot: c.dot, unknown: c.unknown, vars: vars}
}

type templateAnalyzer struct {
	root      *schemaNode
	templates map[string]*parse.Tree
	visited   map[string]bool
}

func collectTemplateParams(root *schemaNode, code string) error {
	tmpl, err := texttemplate.New("tmpl").Funcs(texttemplate.FuncMap{
		"markdown": func(source string) string { return source },
	}).Parse(code)
	if err != nil {
		return err
	}

	analyzer := &templateAnalyzer{
		root:      root,
		templates: map[string]*parse.Tree{},
		visited:   map[string]bool{},
	}
	for _, t := range tmpl.Templates() {
		if t.Tree != nil {
			analyzer.templates[t.Name()] = t.Tree
		}
	}

	if tmpl.Tree != nil {
		analyzer.walkTree("tmpl", &walkContext{dot: "", vars: map[string]varBinding{}})
	}
	for name := range analyzer.templates {
		if analyzer.visited[name] {
			continue
		}
		analyzer.walkTree(name, &walkContext{dot: "", vars: map[string]varBinding{}})
	}
	return nil
}

func (a *templateAnalyzer) walkTree(name string, ctx *walkContext) {
	if a.visited[name] {
		return
	}
	tree, ok := a.templates[name]
	if !ok || tree == nil || tree.Root == nil {
		return
	}
	a.visited[name] = true
	a.walkNode(tree.Root, ctx)
}

func (a *templateAnalyzer) walkNode(node parse.Node, ctx *walkContext) {
	switch n := node.(type) {
	case nil:
		return
	case *parse.ListNode:
		a.walkList(n, ctx)
	case *parse.ActionNode:
		a.walkPipe(n.Pipe, ctx, true)
	case *parse.IfNode:
		a.walkIf(n, ctx)
	case *parse.RangeNode:
		a.walkRange(n, ctx)
	case *parse.WithNode:
		a.walkWith(n, ctx)
	case *parse.TemplateNode:
		a.walkTemplate(n, ctx)
	case *parse.PipeNode:
		a.walkPipe(n, ctx, true)
	case *parse.CommandNode:
		a.walkCommand(n, ctx)
	case *parse.FieldNode:
		if path, ok := a.resolveField(n, ctx); ok {
			a.register(path, "")
		}
	case *parse.VariableNode:
		if path, ok := a.resolveVariable(n, ctx); ok {
			a.register(path, "")
		}
	case *parse.ChainNode:
		if path, ok := a.resolveChain(n, ctx); ok {
			a.register(path, "")
		}
		a.walkNode(n.Node, ctx)
	case *parse.DotNode:
		if !ctx.unknown && ctx.dot != "" {
			a.register(ctx.dot, "")
		}
	case *parse.IdentifierNode, *parse.StringNode, *parse.NumberNode, *parse.BoolNode,
		*parse.NilNode, *parse.TextNode, *parse.CommentNode, *parse.BreakNode, *parse.ContinueNode:
		return
	}
}

func (a *templateAnalyzer) walkList(list *parse.ListNode, ctx *walkContext) {
	if list == nil {
		return
	}
	for _, node := range list.Nodes {
		a.walkNode(node, ctx)
	}
}

func (a *templateAnalyzer) walkIf(node *parse.IfNode, ctx *walkContext) {
	pipeCtx := ctx.clone()
	valuePath, resolved := a.resolvePipeValue(node.Pipe, ctx)
	a.walkPipeCommands(node.Pipe, ctx)
	for _, decl := range node.Pipe.Decl {
		if resolved {
			pipeCtx.vars[decl.Ident[0]] = varBinding{path: valuePath, resolved: true}
		} else {
			pipeCtx.vars[decl.Ident[0]] = varBinding{}
		}
	}
	bodyCtx := pipeCtx.clone()
	a.walkList(node.List, bodyCtx)
	elseCtx := pipeCtx.clone()
	a.walkList(node.ElseList, elseCtx)
}

func (a *templateAnalyzer) walkRange(node *parse.RangeNode, ctx *walkContext) {
	collectionPath, resolved := a.resolvePipeValue(node.Pipe, ctx)
	a.walkPipeCommands(node.Pipe, ctx)

	if resolved && collectionPath != "" && !ctx.unknown {
		a.register(collectionPath, "array")
		collectionPath = markArray(collectionPath)
	}

	bodyCtx := ctx.clone()
	if resolved && !ctx.unknown {
		bodyCtx.dot = collectionPath
	} else {
		bodyCtx.dot = ""
		bodyCtx.unknown = true
	}

	for i, decl := range node.Pipe.Decl {
		name := decl.Ident[0]
		// With two variables the first one is the index, the second is the element.
		if len(node.Pipe.Decl) == 2 && i == 0 {
			bodyCtx.vars[name] = varBinding{}
			continue
		}
		if resolved && !ctx.unknown {
			bodyCtx.vars[name] = varBinding{path: bodyCtx.dot, resolved: true}
		} else {
			bodyCtx.vars[name] = varBinding{}
		}
	}

	a.walkList(node.List, bodyCtx)

	elseCtx := ctx.clone()
	a.walkList(node.ElseList, elseCtx)
}

func (a *templateAnalyzer) walkWith(node *parse.WithNode, ctx *walkContext) {
	valuePath, resolved := a.resolvePipeValue(node.Pipe, ctx)
	a.walkPipeCommands(node.Pipe, ctx)

	bodyCtx := ctx.clone()
	if resolved && !ctx.unknown {
		bodyCtx.dot = valuePath
		if valuePath != "" {
			a.register(valuePath, "object")
		}
	} else {
		bodyCtx.dot = ""
		bodyCtx.unknown = true
	}

	for _, decl := range node.Pipe.Decl {
		name := decl.Ident[0]
		if resolved && !ctx.unknown {
			bodyCtx.vars[name] = varBinding{path: valuePath, resolved: true}
		} else {
			bodyCtx.vars[name] = varBinding{}
		}
	}

	a.walkList(node.List, bodyCtx)

	elseCtx := ctx.clone()
	a.walkList(node.ElseList, elseCtx)
}

func (a *templateAnalyzer) walkTemplate(node *parse.TemplateNode, ctx *walkContext) {
	templateCtx := ctx.clone()
	if node.Pipe != nil {
		path, resolved := a.resolvePipeValue(node.Pipe, ctx)
		a.walkPipeCommands(node.Pipe, ctx)
		if resolved && !ctx.unknown {
			templateCtx.dot = path
		} else {
			templateCtx.dot = ""
			templateCtx.unknown = false
		}
	}
	if !a.visited[node.Name] {
		a.walkTree(node.Name, templateCtx)
	}
}

func (a *templateAnalyzer) walkPipe(pipe *parse.PipeNode, ctx *walkContext, bindDecls bool) {
	if pipe == nil {
		return
	}

	var valuePath string
	var resolved bool
	if bindDecls && len(pipe.Decl) > 0 {
		valuePath, resolved = a.resolvePipeValue(pipe, ctx)
	}

	a.walkPipeCommands(pipe, ctx)

	if bindDecls {
		for _, decl := range pipe.Decl {
			if resolved {
				ctx.vars[decl.Ident[0]] = varBinding{path: valuePath, resolved: true}
			} else {
				ctx.vars[decl.Ident[0]] = varBinding{}
			}
		}
	}
}

func (a *templateAnalyzer) walkPipeCommands(pipe *parse.PipeNode, ctx *walkContext) {
	if pipe == nil {
		return
	}
	for _, command := range pipe.Cmds {
		a.walkCommand(command, ctx)
	}
}

func (a *templateAnalyzer) walkCommand(command *parse.CommandNode, ctx *walkContext) {
	if command == nil || len(command.Args) == 0 {
		return
	}

	if ident, ok := command.Args[0].(*parse.IdentifierNode); ok {
		switch ident.Ident {
		case "index":
			if len(command.Args) >= 2 {
				a.walkNode(command.Args[1], ctx)
				if basePath, ok := a.resolveNode(command.Args[1], ctx); ok && basePath != "" && !ctx.unknown {
					hint := ""
					for _, arg := range command.Args[2:] {
						if _, isNumber := arg.(*parse.NumberNode); isNumber {
							hint = "array"
						} else if _, isString := arg.(*parse.StringNode); isString && hint == "" {
							hint = "object"
						}
					}
					if hint != "" {
						a.register(basePath, hint)
					}
				}
				for _, arg := range command.Args[2:] {
					a.walkNode(arg, ctx)
				}
			}
			return
		default:
			for _, arg := range command.Args[1:] {
				a.walkNode(arg, ctx)
			}
			return
		}
	}

	for _, arg := range command.Args {
		a.walkNode(arg, ctx)
	}
}

func (a *templateAnalyzer) resolveNode(node parse.Node, ctx *walkContext) (string, bool) {
	switch n := node.(type) {
	case *parse.FieldNode:
		return a.resolveField(n, ctx)
	case *parse.VariableNode:
		return a.resolveVariable(n, ctx)
	case *parse.ChainNode:
		return a.resolveChain(n, ctx)
	case *parse.DotNode:
		if ctx.unknown {
			return "", false
		}
		return ctx.dot, true
	case *parse.PipeNode:
		return a.resolvePipeValue(n, ctx)
	case *parse.CommandNode:
		return a.resolveCommand(n, ctx)
	default:
		return "", false
	}
}

func (a *templateAnalyzer) resolveField(node *parse.FieldNode, ctx *walkContext) (string, bool) {
	if ctx.unknown {
		return "", false
	}
	path := ctx.dot
	for _, field := range node.Ident {
		path = joinPath(path, field)
	}
	return path, true
}

func (a *templateAnalyzer) resolveVariable(node *parse.VariableNode, ctx *walkContext) (string, bool) {
	if len(node.Ident) == 0 {
		return "", false
	}
	name := node.Ident[0]
	if name == "$" {
		if ctx.unknown {
			return "", false
		}
		path := ""
		for _, field := range node.Ident[1:] {
			path = joinPath(path, field)
		}
		return path, true
	}

	binding, ok := ctx.vars[name]
	if !ok || !binding.resolved {
		return "", false
	}
	path := binding.path
	for _, field := range node.Ident[1:] {
		path = joinPath(path, field)
	}
	return path, true
}

func (a *templateAnalyzer) resolveChain(node *parse.ChainNode, ctx *walkContext) (string, bool) {
	base, ok := a.resolveNode(node.Node, ctx)
	if !ok {
		return "", false
	}
	path := base
	for _, field := range node.Field {
		path = joinPath(path, field)
	}
	return path, true
}

func (a *templateAnalyzer) resolveCommand(command *parse.CommandNode, ctx *walkContext) (string, bool) {
	if command == nil || len(command.Args) == 0 {
		return "", false
	}
	if ident, ok := command.Args[0].(*parse.IdentifierNode); ok {
		if ident.Ident == "markdown" && len(command.Args) >= 2 {
			return a.resolveNode(command.Args[len(command.Args)-1], ctx)
		}
		return "", false
	}
	if len(command.Args) == 1 {
		return a.resolveNode(command.Args[0], ctx)
	}
	return "", false
}

func (a *templateAnalyzer) resolvePipeValue(pipe *parse.PipeNode, ctx *walkContext) (string, bool) {
	if pipe == nil || len(pipe.Cmds) == 0 {
		return "", false
	}
	command := pipe.Cmds[len(pipe.Cmds)-1]
	path, ok := a.resolveCommand(command, ctx)
	if !ok {
		// A pipeline like "{{ .Value | printf \"%s\" }}" resolves to its first
		// command's field when the trailing command is a simple formatter.
		for i := len(pipe.Cmds) - 2; i >= 0; i-- {
			if resolved, ok := a.resolveCommand(pipe.Cmds[i], ctx); ok {
				return resolved, true
			}
		}
		return "", false
	}

	// For a pipeline ending in a formatting call, e.g. ".Name | markdown",
	// prefer the first resolved command as the parameter path.
	if len(pipe.Cmds) > 1 {
		if first, ok := a.resolveCommand(pipe.Cmds[0], ctx); ok {
			return first, true
		}
	}
	return path, true
}

func joinPath(base, field string) string {
	if base == "" {
		return field
	}
	return base + "." + field
}

func markArray(path string) string {
	if path == "" || strings.HasSuffix(path, "[]") {
		return path
	}
	return path + "[]"
}

type pathPart struct {
	name  string
	array bool
}

func splitTemplatePath(path string) []pathPart {
	rawParts := strings.Split(path, ".")
	parts := make([]pathPart, 0, len(rawParts))
	for _, raw := range rawParts {
		if raw == "" {
			continue
		}
		if strings.HasSuffix(raw, "[]") {
			parts = append(parts, pathPart{name: strings.TrimSuffix(raw, "[]"), array: true})
		} else {
			parts = append(parts, pathPart{name: raw})
		}
	}
	return parts
}

func (a *templateAnalyzer) register(path, hint string) {
	if path == "" {
		return
	}
	parts := splitTemplatePath(path)
	if len(parts) == 0 {
		return
	}

	current := a.root
	for index, part := range parts {
		field := current.child(part.name, "template")
		isLast := index == len(parts)-1

		if part.array {
			field.kind = "array"
			field.item = field.ensureItem()
			current = field.item
			continue
		}

		if isLast {
			if hint != "" {
				if hint == "array" {
					field.kind = "array"
					field.item = field.ensureItem()
				} else if hint == "object" {
					if field.kind == "" || field.kind == "object" {
						field.kind = "object"
					}
				} else if field.kind == "" {
					field.kind = hint
				}
			}
			continue
		}

		if field.kind == "" {
			field.kind = "object"
		}
		current = field
	}
}
