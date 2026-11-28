function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function markdownToSimpleHtml(markdown: string): string {
  const escaped = escapeHtml(markdown);
  const lines = escaped.split("\n");
  const htmlLines: string[] = [];
  let inList = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (/^[-*•]\s+/.test(line)) {
      if (!inList) {
        htmlLines.push("<ul>");
        inList = true;
      }
      const item = line
        .replace(/^[-*•]\s+/, "")
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/`(.+?)`/g, "<code>$1</code>");
      htmlLines.push(`<li>${item}</li>`);
      continue;
    }

    if (inList) {
      htmlLines.push("</ul>");
      inList = false;
    }

    if (!line) {
      htmlLines.push("<br />");
      continue;
    }

    const formatted = line
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`(.+?)`/g, "<code>$1</code>");

    if (line.startsWith("### ")) {
      htmlLines.push(`<h3>${formatted.slice(4)}</h3>`);
    } else if (line.startsWith("## ")) {
      htmlLines.push(`<h2>${formatted.slice(3)}</h2>`);
    } else if (line.startsWith("# ")) {
      htmlLines.push(`<h1>${formatted.slice(2)}</h1>`);
    } else {
      htmlLines.push(`<p>${formatted}</p>`);
    }
  }

  if (inList) {
    htmlLines.push("</ul>");
  }

  return htmlLines.join("\n");
}

/**
 * Exports an AI response as a clean, Arabic/Darija/French/English-ready PDF
 * using the browser's native print-to-PDF engine (preserves RTL Arabic ligatures).
 */
export function exportResponseToPdf(
  content: string,
  title = "Family AI Document",
  generatedImage?: { data: string; mimeType: string }
): void {
  const isRtl = /[\u0600-\u06FF]/.test(content);
  const bodyHtml = markdownToSimpleHtml(content);
  const imageHtml = generatedImage
    ? `<div style="margin:18px 0;text-align:center;"><img src="data:${generatedImage.mimeType};base64,${generatedImage.data}" style="max-width:100%;max-height:480px;border-radius:12px;" /></div>`
    : "";

  const printWindow = window.open("", "_blank", "width=820,height=960");
  if (!printWindow) {
    window.print();
    return;
  }

  printWindow.document.open();
  printWindow.document.write(`<!doctype html>
<html lang="${isRtl ? "ar" : "en"}" dir="${isRtl ? "rtl" : "ltr"}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { margin: 18mm; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Arabic", Arial, sans-serif;
      color: #18181b;
      line-height: 1.7;
      font-size: 14.5px;
      max-width: 720px;
      margin: 0 auto;
      padding: 12px;
    }
    header {
      border-bottom: 1px solid #e4e4e7;
      padding-bottom: 10px;
      margin-bottom: 18px;
      display: flex;
      justify-content: space-between;
      align-items: baseline;
    }
    .brand { font-weight: 700; color: #d97757; font-size: 15px; }
    .date { color: #71717a; font-size: 12px; }
    h1, h2, h3 { color: #09090b; margin-top: 16px; margin-bottom: 6px; }
    p { margin: 0 0 10px; }
    ul { margin: 6px 0 12px; padding-inline-start: 22px; }
    li { margin-bottom: 5px; }
    code {
      background: #f4f4f5;
      padding: 2px 5px;
      border-radius: 4px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12.5px;
    }
  </style>
</head>
<body>
  <header>
    <span class="brand">Family AI</span>
    <span class="date">${new Date().toLocaleDateString()}</span>
  </header>
  ${imageHtml}
  <main>${bodyHtml}</main>
  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 200);
    };
  </script>
</body>
</html>`);
  printWindow.document.close();
}

