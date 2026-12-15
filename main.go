//go:build js && wasm

package main

import (
	"encoding/json"
	"fmt"
	"syscall/js"
)

func buildMJMLTemplate(this js.Value, args []js.Value) any {
	code := args[0].String()
	templateParams := args[1].String()
	callback := args[2] // (res, err)

	go func() {
		defer recoverToCallback(callback)

		res, err := buildMJMLFromTemplate(code, templateParams)
		if err != nil {
			callback.Invoke(js.Undefined(), js.ValueOf(err.Error()))
			return
		}
		callback.Invoke(js.ValueOf(res), js.Undefined())
	}()

	return js.Undefined()
}

func buildHTMLTemplate(this js.Value, args []js.Value) any {
	code := args[0].String()
	templateParams := args[1].String()
	callback := args[2] // (res, err)

	go func() {
		defer recoverToCallback(callback)

		res, err := buildHTMLFromTemplate(code, templateParams)
		if err != nil {
			callback.Invoke(js.Undefined(), js.ValueOf(err.Error()))
			return
		}
		callback.Invoke(js.ValueOf(res), js.Undefined())
	}()

	return js.Undefined()
}

func recoverToCallback(callback js.Value) {
	if recovered := recover(); recovered != nil {
		callback.Invoke(js.Undefined(), js.ValueOf(fmt.Sprint("render panic: ", recovered)))
	}
}

func analyzeTemplateJS(this js.Value, args []js.Value) any {
	kind := args[0].String()
	code := args[1].String()
	templateParams := args[2].String()

	result := analyzeTemplate(kind, code, templateParams)
	data, err := json.Marshal(result)
	if err != nil {
		fallback, _ := json.Marshal(AnalyzeResult{
			Fields:        []*ParamField{},
			Values:        map[string]any{},
			TemplateError: err.Error(),
		})
		return string(fallback)
	}
	return string(data)
}

type yamlConvertResponse struct {
	YAML  string `json:"yaml"`
	Error string `json:"error,omitempty"`
}

func paramsJSONToYAMLJS(this js.Value, args []js.Value) any {
	valuesJSON := args[0].String()
	yamlText, err := paramsJSONToYAML(valuesJSON)
	response := yamlConvertResponse{YAML: yamlText}
	if err != nil {
		response.Error = err.Error()
	}
	data, _ := json.Marshal(response)
	return string(data)
}

func main() {
	js.Global().Set("buildMJMLTemplate", js.FuncOf(buildMJMLTemplate))
	js.Global().Set("buildHTMLTemplate", js.FuncOf(buildHTMLTemplate))
	js.Global().Set("analyzeTemplate", js.FuncOf(analyzeTemplateJS))
	js.Global().Set("paramsJSONToYAML", js.FuncOf(paramsJSONToYAMLJS))

	select {} // prevent exiting
}
