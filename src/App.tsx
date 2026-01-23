import { useState, type MouseEvent } from 'react'
import './App.scss'
import { DEFAULT_MJML, DEFAULT_PARAMS } from './defaults';

const SAVED_TYPE_KEY = 'savedType'
const SAVED_CODE_KEY = 'savedCode'
const SAVED_PARAMS_KEY = 'savedParams'

const go = new window.Go();
WebAssembly.instantiateStreaming(fetch("/mjml-go-template-editor/main.wasm"), go.importObject)
  .then((result) => {
    go.run(result.instance);
  })
  .catch((err) => {
    console.error("Failed to load WASM:", err);
    alert(`Failed to load WASM: ${err.message}`)
  });

function App() {
  const [type, setType] = useState(localStorage.getItem(SAVED_TYPE_KEY) ?? "mjml")
  const [code, setCode] = useState(localStorage.getItem(SAVED_CODE_KEY) ?? DEFAULT_MJML)
  const [params, setParams] = useState(localStorage.getItem(SAVED_PARAMS_KEY) ?? DEFAULT_PARAMS)
  const [html, setHtml] = useState("")

  function submit(e: MouseEvent<HTMLButtonElement>) {
    e.preventDefault()

    localStorage.setItem(SAVED_TYPE_KEY, type)
    localStorage.setItem(SAVED_CODE_KEY, code)
    localStorage.setItem(SAVED_PARAMS_KEY, params)

    if (type == "mjml") {
      if (!window.buildMJMLTemplate) {
        console.log("function buildMJMLTemplate is not loaded yet")
        return
      }

      window.buildMJMLTemplate(code, params, (res, err) => {
        if (err) {
          alert(err)
          return
        }

        setHtml(res)
      })
    } else {
      if (!window.buildHTMLTemplate) {
        console.log("function buildMJMLTemplate is not loaded yet")
        return
      }

      window.buildHTMLTemplate(code, params, (res, err) => {
        if (err) {
          alert(err)
          return
        }

        setHtml(res)
      })
    }
  }

  return (
    <div className="app__main-grid">
      <form className="app__form">
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="mjml">MJML</option>
          <option value="html">HTML</option>
        </select>
        <textarea name="input-code" value={code} onChange={(e) => setCode(e.target.value)} />
        <textarea name="input-params" value={params} onChange={(e) => setParams(e.target.value)} />
        <button onClick={submit}>Build!</button>
      </form>
      <iframe className="app__preview" srcDoc={html} />
    </div>
  )
}

export default App
