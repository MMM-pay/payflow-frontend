export interface EmbedSnippetOptions {
  appOrigin: string;
  basePath: string;
  planId: number;
  merchant: string;
  name: string;
  amount: string;
  period: string;
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export interface ButtonPreviewOptions {
  name: string;
  amount: string;
  period: string;
}

/**
 * Returns a minimal HTML string that shows how the subscribe button will look
 * when the embed script renders it. Intended for in-app snippet previews only;
 * it uses inline styles so it renders correctly without the embed script.
 */
export function buildButtonPreviewHtml({ name, amount, period }: ButtonPreviewOptions): string {
  const esc = escapeAttribute;
  return (
    `<button style="display:inline-flex;align-items:center;gap:0.5rem;` +
    `padding:0.5rem 1.25rem;border-radius:0.375rem;border:none;` +
    `background:#6366f1;color:#fff;font-size:0.875rem;font-weight:600;cursor:pointer">` +
    `Subscribe to ${esc(name)} · ${esc(amount)} / ${esc(period)}` +
    `</button>`
  );
}

export function buildEmbedSnippet({
  appOrigin,
  basePath,
  planId,
  merchant,
  name,
  amount,
  period,
}: EmbedSnippetOptions): string {
  const path = basePath.replace(/^\/+|\/+$/g, "");
  const appPath = path ? `/${path}` : "";
  const scriptUrl = new URL(`${appPath}/embed/payflow-embed.js`, appOrigin).href;

  return `<script src="${escapeAttribute(scriptUrl)}" defer></script>
<payflow-button
  plan-id="${escapeAttribute(String(planId))}"
  merchant="${escapeAttribute(merchant)}"
  name="${escapeAttribute(name)}"
  amount="${escapeAttribute(amount)}"
  period="${escapeAttribute(period)}">
</payflow-button>`;
}
