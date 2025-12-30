import { useState, type MouseEvent } from 'react'
import './App.scss'
import { DEFAULT_MJML, DEFAULT_PARAMS } from './defaults';

const SAVED_CODE_KEY = 'savedCode'
const SAVED_PARAMS_KEY = 'savedParams'

const go = new window.Go();
WebAssembly.instantiateStreaming(fetch("/mjml-go-template-editor/main.wasm"), go.importObject)
  .then((result) => {
    go.run(result.instance);
  })
  .catch((err) => {
    console.error("Failed to load WASM:", err);
  });

function App() {
  const [code, setCode] = useState(localStorage.getItem(SAVED_CODE_KEY) ?? DEFAULT_MJML)
  const [params, setParams] = useState(localStorage.getItem(SAVED_PARAMS_KEY) ?? DEFAULT_PARAMS)
  const [html, setHtml] = useState("")

  function submit(e: MouseEvent<HTMLButtonElement>) {
    e.preventDefault()

    localStorage.setItem(SAVED_CODE_KEY, code)
    localStorage.setItem(SAVED_PARAMS_KEY, params)

    if (!window.buildTemplate) {
      console.log("no build template")
      return
    }

    window.buildTemplate(code, params, (res, err) => {
      if (err) {
        alert(err)
        return
      }

      setHtml(res)
    })
  }

  return (
    <div className="app__main-grid">
      <form className="app__form">
        <textarea name="input-code" value={code} onChange={(e) => setCode(e.target.value)} />
        <textarea name="input-params" value={params} onChange={(e) => setParams(e.target.value)} />
        <button onClick={submit}>Build!</button>
      </form>
      <iframe className="app__preview" srcDoc={html} />
    </div>
  )
}

export default App
