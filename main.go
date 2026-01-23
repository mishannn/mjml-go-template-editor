package main

import (
	"fmt"
	"html/template"
	"strings"
	"syscall/js"

	"github.com/preslavrachev/gomjml/mjml"
	"gopkg.in/yaml.v3"
)

func buildMJMLTemplate(this js.Value, args []js.Value) any {
	println("buildTemplate called")

	code := args[0].String()
	templateParams := args[1].String()
	callback := args[2] // (res, err)

	go func() {
		var paramsMap map[string]any
		err := yaml.Unmarshal([]byte(templateParams), &paramsMap)
		if err != nil {
			callback.Invoke(js.Undefined(), js.ValueOf("can't parse params: "+err.Error()))
			return
		}

		fmt.Printf("template params: %+v\n", paramsMap)

		htmlTmpl, err := mjml.Render(code)
		if err != nil {
			callback.Invoke(js.Undefined(), js.ValueOf("can't render MJML: "+err.Error()))
			return
		}

		tmpl, err := template.New("tmpl").Option("missingkey=error").Parse(htmlTmpl)
		if err != nil {
			callback.Invoke(js.Undefined(), js.ValueOf("can't parse template: "+err.Error()))
			return
		}

		var buf strings.Builder
		err = tmpl.Execute(&buf, paramsMap)
		if err != nil {
			callback.Invoke(js.Undefined(), js.ValueOf("can't execute template: "+err.Error()))
			return
		}

		callback.Invoke(js.ValueOf(buf.String()), js.Undefined())
	}()

	return js.Undefined()
}

func buildHTMLTemplate(this js.Value, args []js.Value) any {
	println("buildTemplate called")

	code := args[0].String()
	templateParams := args[1].String()
	callback := args[2] // (res, err)

	go func() {
		var paramsMap map[string]any
		err := yaml.Unmarshal([]byte(templateParams), &paramsMap)
		if err != nil {
			callback.Invoke(js.Undefined(), js.ValueOf("can't parse params: "+err.Error()))
			return
		}

		fmt.Printf("template params: %+v\n", paramsMap)

		tmpl, err := template.New("tmpl").Option("missingkey=error").Parse(code)
		if err != nil {
			callback.Invoke(js.Undefined(), js.ValueOf("can't parse template: "+err.Error()))
			return
		}

		var buf strings.Builder
		err = tmpl.Execute(&buf, paramsMap)
		if err != nil {
			callback.Invoke(js.Undefined(), js.ValueOf("can't execute template: "+err.Error()))
			return
		}

		callback.Invoke(js.ValueOf(buf.String()), js.Undefined())
	}()

	return js.Undefined()
}

func main() {
	println("WASM Go Initialized")

	js.Global().Set("buildMJMLTemplate", js.FuncOf(buildMJMLTemplate))
	js.Global().Set("buildHTMLTemplate", js.FuncOf(buildHTMLTemplate))

	select {} // prevent exititing
}
