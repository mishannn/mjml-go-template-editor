# MJML Go Template Previewer

![App Screenshot](screenshot.png)

A lightweight, client-side web application for previewing MJML templates with embedded Go template syntax. This tool allows you to instantly visualize how your MJML email templates will render with dynamic content from Go templates.

## Key Features

- **Real-time Preview**: See changes instantly as you edit your MJML and template parameters
- **Client-Side Processing**: All rendering happens in your browser (no server required)
- **Go Template Support**: Full compatibility with Go's `text/template` syntax
- **YAML Parameter Input**: Clean parameter configuration using YAML format
- **WASM-Powered**: Uses Go compiled to WebAssembly for reliable MJML rendering

## How It Works

1. **Write MJML**: Enter your MJML code in the top editor (with Go template placeholders like `{{ .WelcomeText }}`)
2. **Define Parameters**: Provide template values in YAML format in the bottom editor
3. **Build Preview**: Click "Build!" to render the final HTML output
4. **See Result**: View the fully rendered email template in the preview pane

## Example Workflow

### 1. MJML Template
```mjml
<mjml>
  <mj-body>
    <mj-section>
      <mj-column>
        <mj-image width="100px" src="/assets/img/logo-small.png"></mj-image>
        <mj-divider border-color="#F45E43"></mj-divider>
        <mj-text font-size="20px" color="#F45E43" font-family="helvetica">{{ .WelcomeText }}</mj-text>
      </mj-column>
    </mj-section>
  </mj-body>
</mjml>
```

### 2. YAML Parameters
```yaml
WelcomeText: Hello, world!
```

### 3. Result
The preview pane shows:
- Your logo image
- A red divider line
- "Hello, world!" text in red (F45E43) with Helvetica font

## Technical Implementation

The application uses WebAssembly to run Go code directly in the browser:

```go
// Core processing flow:
1. Parse YAML parameters into map[string]any
2. Convert MJML to HTML using gomjml library
3. Parse resulting HTML as Go template
4. Execute template with provided parameters
5. Return final HTML to browser
```

Key libraries used:
- [`gomjml`](https://github.com/preslavrachev/gomjml) - MJML to HTML converter
- Go's standard `html/template` - For template execution

## Usage Notes

- **All processing happens client-side** - Your MJML code and parameters never leave your browser
- **No external dependencies** - Works completely offline once loaded
- **Template errors** will be shown in the alert

## Limitations

- Only supports standard MJML components (no custom MJML extensions)
- Complex Go template logic may have performance implications
- Preview doesn't simulate email client rendering quirks (use for content verification only)

---

*This tool is designed for email template developers working with MJML and Go templates. All processing occurs in your browser for maximum security and privacy.*