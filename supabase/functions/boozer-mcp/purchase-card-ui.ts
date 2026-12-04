import { PURCHASE_APP_ORIGINS, type PurchaseEnvironment } from "./purchase-links.ts";
import { PURCHASE_CARD_CSS } from "./shared/purchase-card-style.ts";

export const purchaseCardUri = (environment: PurchaseEnvironment) => "ui://boozer/purchase-card/" + environment + "/v5.html";
export const PURCHASE_CARD_MIME = "text/html;profile=mcp-app";
export const PURCHASE_CARD_META = { ui: { prefersBorder: false, csp: {
  connectDomains: [], resourceDomains: [], frameDomains: [], baseUriDomains: []
} } };
// No duplicated card markup. React renders the shared view on the server;
// the iframe only inserts a restricted DOM tree and handles host navigation.
export const purchaseCardHtml = (environment: PurchaseEnvironment) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Boozer purchase card</title><style>
html{margin:0;padding:0}body{display:flow-root;margin:0;padding:4px;font:14px/1.375 system-ui,sans-serif;background:transparent;color:#111827}
#status{font-size:12px;color:#6b7280;overflow-wrap:anywhere;margin:4px 0}
#status:empty,[hidden]{display:none!important}
${PURCHASE_CARD_CSS}
</style></head><body>
<div id="status" role="status">Waiting for Boozer purchase…</div>
<main id="card" aria-label="Boozer purchase" hidden></main>
<script>
(() => {
  const origin = ${JSON.stringify(PURCHASE_APP_ORIGINS[environment])};
  const environment = ${JSON.stringify(environment)};
  const card = document.getElementById("card"), status = document.getElementById("status");
  const host = window.parent;
  const uuid = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
  let nextId=0, initId=0, openId=0, ready=false, pendingUrl=null, lastHeight=0, allowed=new Set();
  const send=(method,params,id)=>{const m={jsonrpc:"2.0",method,params};if(id!==undefined)m.id=id;host.postMessage(m,"*");};
  function reportSize(){
    if(!ready)return;
    const measured=document.body.getBoundingClientRect().height;
    if(!Number.isFinite(measured)||measured<=0)return;
    const height=Math.ceil(measured)+2;
    if(height===lastHeight)return;
    lastHeight=height;send("ui/notifications/size-changed",{height});
  }
  function reset(message){
    pendingUrl=null;openId=0;allowed=new Set();card.replaceChildren();card.hidden=true;status.textContent=message;reportSize();
  }
  function externalUrl(value){
    if(typeof value!=="string")return null;
    try{const u=new URL(value);return (u.protocol==="https:"||u.protocol==="http:")&&!u.username&&!u.password?u.href:null;}catch{return null;}
  }
  const classes=new Set("bpc bpc-top bpc-title bpc-name bpc-name-plain bpc-category bpc-ppl bpc-green bpc-lime bpc-amber bpc-red bpc-line bpc-meta bpc-link bpc-notes".split(" "));
  // Never attach raw HTML to the document. Template contents are inert.
  // Reconstruct only text, div, span and anchors with known CSS classes.
  function safeTree(html){
    const t=document.createElement("template");t.innerHTML=html;
    const out=document.createDocumentFragment();
    function copy(node,parent,depth){
      if(depth>32)throw Error("Unexpected card nesting");
      if(node.nodeType===3){parent.appendChild(document.createTextNode(node.textContent||""));return;}
      if(node.nodeType!==1||!["DIV","SPAN","A"].includes(node.tagName))return;
      const child=document.createElement(node.tagName.toLowerCase());
      const c=(node.getAttribute("class")||"").split(/\\s+/).filter(x=>classes.has(x));
      if(c.length)child.className=c.join(" ");
      if(node.tagName==="A"){
        const href=node.getAttribute("href");
        if(allowed.has(href)){child.setAttribute("href",href);child.setAttribute("target","_blank");child.setAttribute("rel","noopener noreferrer");}
      }
      for(const n of node.childNodes)copy(n,child,depth+1);
      parent.appendChild(child);
    }
    for(const n of t.content.childNodes)copy(n,out,0);
    return out;
  }
  function render(result){
    const envelope=result&&!result.isError&&result.structuredContent;
    const p=envelope&&envelope.environment===environment&&envelope.result;
    if(!p||p.environment!==environment||!uuid(p.id)||!uuid(p.item_id)||!uuid(p.store_id)||p.purchase_url!==origin+"/purchases/"+p.id+"/edit"||
       typeof envelope.card_html!=="string"||envelope.card_html.length>262144){reset("Invalid or unavailable purchase.");return;}
    allowed=new Set([origin+"/items/"+p.item_id,origin+"/stores/"+p.store_id,p.purchase_url]);
    const merchant=externalUrl(p.product_url);if(merchant)allowed.add(merchant);
    if(typeof p.notes==="string")for(const part of p.notes.match(/https?:\\/\\/[^\\s]+/g)||[]){const url=externalUrl(part);if(url)allowed.add(url);}
    try{card.replaceChildren(safeTree(envelope.card_html));}
    catch{reset("Could not display purchase.");return;}
    card.hidden=false;status.textContent="";reportSize();
  }
  window.addEventListener("message",event=>{
    if(event.source!==host)return;
    const m=event.data;if(!m||m.jsonrpc!=="2.0")return;
    if(m.id===initId&&initId!==0){initId=0;if(m.error||!m.result){reset("MCP Apps bridge unavailable.");return;}ready=true;send("ui/notifications/initialized",{});reportSize();}
    else if(m.id===openId&&openId!==0){openId=0;if(m.error){status.textContent="Could not open link: "+(pendingUrl||"");reportSize();}pendingUrl=null;}
    else if(m.method==="ui/notifications/tool-result"&&ready)render(m.params);
  });
  card.addEventListener("click",event=>{
    const a=event.target.closest("a[href]");if(!a)return;event.preventDefault();
    const url=a.getAttribute("href");if(!ready||card.hidden||!allowed.has(url)||openId)return;
    pendingUrl=url;openId=++nextId;send("ui/open-link",{url},openId);
  });
  initId=++nextId;send("ui/initialize",{appInfo:{name:"Boozer purchase card",version:"0.2.1"},appCapabilities:{},protocolVersion:"2026-01-26"},initId);
  if(typeof ResizeObserver!=="undefined")new ResizeObserver(reportSize).observe(document.body);
})();
</script></body></html>`;
