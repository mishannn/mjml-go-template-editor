export const DEFAULT_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{{ .Subject }}</title>
    <style>
      .content p { margin: 0 0 12px; }
      .content ul { margin: 0 0 12px; padding-left: 20px; }
      .content li { margin: 4px 0; }
      .content blockquote {
        margin: 0 0 12px;
        padding-left: 12px;
        border-left: 3px solid #e4e4e7;
        color: #71717a;
      }
      .content code {
        padding: 2px 5px;
        border-radius: 5px;
        background: #f4f4f5;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 0.9em;
      }
    </style>
  </head>
  <body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#ffffff;border:1px solid #e4e4e7;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:32px 32px 8px;">
                <p style="margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:#71717a;">{{ .Brand }}</p>
                <h1 style="margin:0 0 16px;font-size:28px;line-height:1.2;color:#09090b;">Welcome aboard, {{ .Name }}!</h1>
                <div class="content" style="font-size:16px;line-height:1.65;color:#3f3f46;">
                  {{ markdown .Body }}
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:8px 32px 32px;">
                <a href="{{ .CtaUrl }}" style="display:inline-block;padding:12px 20px;border-radius:10px;background:#18181b;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;">{{ .CtaLabel }}</a>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 32px;border-top:1px solid #f4f4f5;font-size:12px;color:#a1a1aa;">
                You are receiving this email because you signed up for {{ .Brand }}.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`

export const DEFAULT_MJML = `<mjml>
  <mj-body background-color="#f4f4f5" width="600px">
    <mj-section background-color="#ffffff" padding="32px 32px 24px" border-radius="16px">
      <mj-column>
        <mj-text font-size="12px" font-weight="600" letter-spacing="2px" color="#71717a" padding="0 0 12px 0">{{ .Brand }}</mj-text>
        <mj-text font-size="28px" line-height="1.2" font-weight="700" color="#09090b" padding="0 0 16px 0">Welcome aboard, {{ .Name }}!</mj-text>
        <mj-text font-size="16px" line-height="1.65" color="#3f3f46" padding="0">{{ markdown .Body }}</mj-text>
        <mj-button href="{{ .CtaUrl }}" background-color="#18181b" border-radius="10px" font-size="15px" font-weight="600" inner-padding="12px 20px" padding="24px 0 0 0" align="left">{{ .CtaLabel }}</mj-button>
      </mj-column>
    </mj-section>
  </mj-body>
</mjml>`

export const DEFAULT_PARAMS = `Brand: Acme Studio
Subject: Welcome to Acme Studio
Name: Alex
CtaLabel: Open your dashboard
CtaUrl: https://example.com/dashboard
Body: |
  Thanks for joining **Acme Studio**. Here is what happens next:

  - Build your first template
  - Preview it on mobile, tablet, and desktop
  - Ship emails with confidence

  > Tip: edit this Markdown and press **Build** to see it rendered.
`
