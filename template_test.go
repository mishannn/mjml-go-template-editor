package main

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestRenderMarkdown(t *testing.T) {
	got, err := renderMarkdownHTML(markdownEngine, "**hello** <script>alert(1)</script>")
	if err != nil {
		t.Fatalf("renderMarkdownHTML error: %v", err)
	}
	html := string(got)
	if !strings.Contains(html, "<strong>hello</strong>") {
		t.Fatalf("expected bold text, got %q", html)
	}
	if strings.Contains(html, "<script>") {
		t.Fatalf("raw HTML must not be rendered, got %q", html)
	}
}

func TestBuildHTMLWithMarkdown(t *testing.T) {
	html, err := buildHTMLFromTemplate(
		`<h1>{{ .Title }}</h1>{{ markdown .Body }}`,
		"Title: Hi\nBody: |\n  Hello **world**\n",
	)
	if err != nil {
		t.Fatalf("buildHTMLFromTemplate error: %v", err)
	}
	if !strings.Contains(html, "<strong>world</strong>") {
		t.Fatalf("expected markdown output, got %q", html)
	}
	if !strings.Contains(html, "<h1>Hi</h1>") {
		t.Fatalf("expected title, got %q", html)
	}
}

func TestBuildMJMLWithMarkdown(t *testing.T) {
	code := `<mjml><mj-body><mj-section><mj-column><mj-text>{{ markdown .Body }}</mj-text></mj-column></mj-section></mj-body></mjml>`
	html, err := buildMJMLFromTemplate(code, "Body: \"Hello *MJML*\"")
	if err != nil {
		t.Fatalf("buildMJMLFromTemplate error: %v", err)
	}
	if !strings.Contains(html, "<em>MJML</em>") {
		t.Fatalf("expected markdown output in MJML, got %q", html)
	}
}

func decodeAnalysis(t *testing.T, kind, code, params string) AnalyzeResult {
	t.Helper()
	res := analyzeTemplate(kind, code, params)
	// Round-trip through JSON to verify the data is serializable for the frontend.
	data, err := json.Marshal(res)
	if err != nil {
		t.Fatalf("marshal analysis: %v", err)
	}
	var decoded AnalyzeResult
	if err := json.Unmarshal(data, &decoded); err != nil {
		t.Fatalf("unmarshal analysis: %v", err)
	}
	return decoded
}

func findField(fields []*ParamField, name string) *ParamField {
	for _, field := range fields {
		if field.Name == name {
			return field
		}
	}
	return nil
}

func TestAnalyzeTemplateFields(t *testing.T) {
	code := `{{ .Brand }}
{{ if .ShowBanner }}{{ .User.Name }}{{ end }}
{{ range $i, $item := .Items }}{{ $item.Title }}{{ end }}
{{ with .Author }}{{ .Email }}{{ end }}
{{ markdown .Body }}`
	params := `Brand: ACME
ShowBanner: true
Body: |
  Hello
User:
  Name: Alex
  Role: admin
Items:
  - Title: First
`
	res := decodeAnalysis(t, "html", code, params)
	if res.TemplateError != "" {
		t.Fatalf("unexpected template error: %s", res.TemplateError)
	}
	if res.YAMLError != "" {
		t.Fatalf("unexpected yaml error: %s", res.YAMLError)
	}

	brand := findField(res.Fields, "Brand")
	if brand == nil || brand.Kind != "string" {
		t.Fatalf("expected Brand string, got %#v", brand)
	}
	show := findField(res.Fields, "ShowBanner")
	if show == nil || show.Kind != "boolean" {
		t.Fatalf("expected ShowBanner boolean, got %#v", show)
	}
	user := findField(res.Fields, "User")
	if user == nil || user.Kind != "object" {
		t.Fatalf("expected User object, got %#v", user)
	}
	if name := findField(user.Fields, "Name"); name == nil || name.Kind != "string" {
		t.Fatalf("expected User.Name, got %#v", user.Fields)
	}
	if role := findField(user.Fields, "Role"); role == nil || role.Origin != "yaml" {
		t.Fatalf("expected extra YAML field User.Role, got %#v", user.Fields)
	}
	items := findField(res.Fields, "Items")
	if items == nil || items.Kind != "array" || items.Item == nil || items.Item.Kind != "object" {
		t.Fatalf("expected Items array of objects, got %#v", items)
	}
	if title := findField(items.Item.Fields, "Title"); title == nil {
		t.Fatalf("expected Items[].Title, got %#v", items.Item.Fields)
	}
	author := findField(res.Fields, "Author")
	if author == nil || author.Kind != "object" || findField(author.Fields, "Email") == nil {
		t.Fatalf("expected Author.Email, got %#v", author)
	}
	body := findField(res.Fields, "Body")
	if body == nil || body.Kind != "string" {
		t.Fatalf("expected Body string, got %#v", body)
	}
}

func TestAnalyzeTemplateSyntaxErrorKeepsYAMLFields(t *testing.T) {
	res := decodeAnalysis(t, "html", `{{ .Broken`, "Name: Test\n")
	if res.TemplateError == "" {
		t.Fatal("expected template error")
	}
	name := findField(res.Fields, "Name")
	if name == nil {
		t.Fatalf("expected YAML field to survive syntax error, got %#v", res.Fields)
	}
}

func TestAnalyzeTemplateVariablesAndPipelines(t *testing.T) {
	code := `{{ $user := .User }}{{ $user.Name }}{{ if $x := .Profile }}{{ $x.Bio }}{{ end }}{{ .Body | markdown }}`
	params := "User:\n  Name: Alex\nProfile:\n  Bio: Hello\nBody: Text\n"
	res := decodeAnalysis(t, "html", code, params)
	if res.TemplateError != "" {
		t.Fatalf("unexpected template error: %s", res.TemplateError)
	}
	user := findField(res.Fields, "User")
	if user == nil || findField(user.Fields, "Name") == nil {
		t.Fatalf("expected $user.Name to resolve to User.Name, got %#v", res.Fields)
	}
	profile := findField(res.Fields, "Profile")
	if profile == nil || findField(profile.Fields, "Bio") == nil {
		t.Fatalf("expected if variable Bio to resolve, got %#v", res.Fields)
	}
	if findField(res.Fields, "Body") == nil {
		t.Fatalf("expected pipeline markdown Body to be found, got %#v", res.Fields)
	}
}

func TestAnalyzeWithScalarFields(t *testing.T) {
	code := `<title>{{ with .Title }}{{ . }}{{ else }}Default{{ end }}</title>
{{- with .Title }}<h1>{{ . }}</h1>{{ end }}
<div>{{ .Body }}</div>
{{- with .ActionURL }}<a href="{{ . }}">{{ with $.ActionText }}{{ . }}{{ else }}More{{ end }}</a>{{ end }}`
	res := decodeAnalysis(t, "html", code, "Title: Hello\nBody: World\nActionURL: https://example.com\nActionText: Open\n")
	if res.TemplateError != "" {
		t.Fatalf("unexpected template error: %s", res.TemplateError)
	}
	for _, name := range []string{"Title", "Body", "ActionURL", "ActionText"} {
		field := findField(res.Fields, name)
		if field == nil {
			t.Fatalf("expected field %s, got %#v", name, res.Fields)
		}
		if field.Kind != "string" {
			t.Fatalf("expected %s to be string, got %#v", name, field)
		}
	}
}

func TestAnalyzeWithObjectField(t *testing.T) {
	res := decodeAnalysis(t, "html", `{{ with .User }}{{ .Name }}{{ end }}`, "User:\n  Name: Alex\n")
	user := findField(res.Fields, "User")
	if user == nil || user.Kind != "object" || findField(user.Fields, "Name") == nil {
		t.Fatalf("expected object User.Name, got %#v", res.Fields)
	}
}

func TestParamsJSONToYAML(t *testing.T) {
	yamlText, err := paramsJSONToYAML(`{"Name":"Alex","Age":30,"Active":true,"Tags":["a","b"],"User":{"Email":"a@b.c"}}`)
	if err != nil {
		t.Fatalf("paramsJSONToYAML error: %v", err)
	}
	parsed, err := parseParamsYAML(yamlText)
	if err != nil {
		t.Fatalf("generated YAML is invalid: %v\n%s", err, yamlText)
	}
	if parsed["Name"] != "Alex" || parsed["Age"] != 30 || parsed["Active"] != true {
		t.Fatalf("unexpected parsed values: %#v", parsed)
	}
}
