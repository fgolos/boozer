import { PURCHASE_APP_ORIGINS } from "./purchase-links.ts";

export const PURCHASE_CARD_URI = "ui://boozer/purchase-card/v3.html";
export const PURCHASE_CARD_MIME = "text/html;profile=mcp-app";
export const PURCHASE_CARD_META = { ui: { prefersBorder: false, csp: {
  connectDomains: [], resourceDomains: [], frameDomains: [], baseUriDomains: []
} } };

// Static UI only. Private purchase fields arrive in the authenticated tool result,
// never in this cacheable resource. No external fetches, tools/call or write actions.
export const PURCHASE_CARD_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Boozer purchase card</title>
<style>
*{box-sizing:border-box}html{margin:0;padding:0}body{display:flow-root;margin:0;padding:4px;font:14px/1.35 system-ui,sans-serif;background:transparent;color:#111827}
.card{background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:6px 12px;box-shadow:0 1px 2px #0000000a}
.top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}.top>div{min-width:0;overflow-wrap:anywhere}
.name{font-weight:600;color:#4f46e5;overflow-wrap:anywhere}.muted{color:#6b7280}.ppl{font:600 14px/1.35 ui-monospace,monospace;white-space:nowrap}
.line{font-size:12px;margin-top:2px;overflow-wrap:anywhere}.store,.date{color:#6366f1}.notes{font-style:italic;white-space:pre-wrap}
a{text-decoration:none;cursor:pointer}a:hover{text-decoration:underline}a:focus-visible{outline:2px solid #4f46e5;outline-offset:2px;border-radius:2px}
#status{font-size:12px;color:#6b7280;overflow-wrap:anywhere;margin:4px 0}
#status:empty,[hidden]{display:none!important}
</style></head><body>
<div id="status" role="status">Waiting for Boozer DEV purchase…</div>
<article id="card" class="card" aria-label="Boozer purchase" hidden>
<div class="top"><div><a id="name" class="name" target="_blank" rel="noopener noreferrer"></a><span id="category" class="muted"></span></div><span id="ppl" class="ppl"></span></div>
<div class="line muted"><a id="store" class="store" target="_blank" rel="noopener noreferrer"></a> · <a id="date" class="date" target="_blank" rel="noopener noreferrer"></a></div>
<div class="line muted" id="details"></div>
<div class="line muted notes" id="notes" hidden></div>
</article>
<script>
(() => {
  const origin = ${JSON.stringify(PURCHASE_APP_ORIGINS.dev)};
  const el = id => document.getElementById(id);
  const card = el("card"), status = el("status");
  const linkIds = ["name","store","date"];
  const uuid = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
  const host = window.parent;
  let nextId = 0, initId = 0, openId = 0, ready = false, pendingUrl = null, lastHeight = 0;
  const send = (method, params, id) => {
    const message = {jsonrpc:"2.0",method,params};
    if (id !== undefined) message.id = id;
    host.postMessage(message,"*");
  };
  // Measure intrinsic content, not the host viewport. Round up and leave
  // two CSS pixels for fractional layout/border rounding. Never clip content.
  function reportSize() {
    if (!ready) return;
    const measured = document.body.getBoundingClientRect().height;
    if (!Number.isFinite(measured) || measured <= 0) return;
    const height = Math.ceil(measured) + 2;
    if (height === lastHeight) return;
    lastHeight = height;
    send("ui/notifications/size-changed",{height});
  }
  function reset(message) {
    pendingUrl = null; openId = 0; card.hidden = true;
    for (const id of linkIds) el(id).removeAttribute("href");
    for (const id of ["name","category","ppl","store","date","details","notes"]) el(id).textContent = "";
    status.textContent = message;
    reportSize();
  }
  function render(result) {
    if (!result || result.isError) { reset("Purchase unavailable."); return; }
    const envelope = result.structuredContent;
    const p = envelope && envelope.environment === "dev" && envelope.result;
    if (!p || !uuid(p.id) || !uuid(p.item_id) || !uuid(p.store_id) ||
      p.purchase_url !== origin + "/purchases/" + p.id + "/edit" ||
      typeof p.item_name !== "string" || typeof p.category !== "string" ||
      typeof p.store_name !== "string" || typeof p.purchased_at !== "string" ||
      typeof p.quantity !== "number" || typeof p.unit_price_eur !== "number") {
      reset("Invalid or unavailable DEV purchase."); return;
    }
    const price = new Intl.NumberFormat("en-IE",{style:"currency",currency:"EUR"});
    el("name").textContent = p.item_name;
    el("category").textContent = p.category ? " · " + p.category : "";
    el("ppl").textContent = p.price_per_liter_eur == null ? "—" : "€" + p.price_per_liter_eur.toFixed(2) + "/L";
    el("store").textContent = p.store_name;
    el("date").textContent = new Date(p.purchased_at + "T00:00:00").toLocaleDateString("en-IE",{day:"numeric",month:"short",year:"numeric"});
    el("details").textContent = [p.unit_volume_ml == null ? null : p.unit_volume_ml + " mL",price.format(p.unit_price_eur),"qty " + p.quantity].filter(Boolean).join(" · ");
    el("notes").textContent = typeof p.notes === "string" ? p.notes : "";
    el("notes").hidden = !el("notes").textContent;
    el("name").href = origin + "/items/" + p.item_id;
    el("store").href = origin + "/stores/" + p.store_id;
    el("date").href = p.purchase_url;
    card.hidden = false; status.textContent = "";
    reportSize();
  }
  window.addEventListener("message", event => {
    if (event.source !== host) return;
    const m = event.data;
    if (!m || m.jsonrpc !== "2.0") return;
    if (m.id === initId && initId !== 0) {
      initId = 0;
      if (m.error || !m.result) { reset("MCP Apps bridge unavailable."); return; }
      ready = true;
      send("ui/notifications/initialized",{});
      reportSize();
    } else if (m.id === openId && openId !== 0) {
      openId = 0;
      if (m.error) {
        status.textContent = "Could not open link: " + (pendingUrl || "");
        reportSize();
      }
      pendingUrl = null;
    } else if (m.method === "ui/notifications/tool-result" && ready) {
      render(m.params);
    }
  });
  for (const id of linkIds) el(id).addEventListener("click", event => {
    event.preventDefault();
    const url = el(id).getAttribute("href");
    if (!ready || card.hidden || !url || openId) return;
    // Every href is created from validated UUIDs and the pinned DEV origin.
    pendingUrl = url; openId = ++nextId; send("ui/open-link",{url},openId);
  });
  initId = ++nextId;
  send("ui/initialize",{appInfo:{name:"Boozer purchase card",version:"0.1.2"},appCapabilities:{},protocolVersion:"2026-01-26"},initId);
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(reportSize).observe(document.body);
})();
</script></body></html>`;
