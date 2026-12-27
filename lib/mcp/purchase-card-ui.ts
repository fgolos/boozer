import { PURCHASE_APP_ORIGINS, type PurchaseEnvironment } from "./purchase-links";
import { MAX_PURCHASE_CARDS } from "./purchase-card-model.ts";
import { PURCHASE_CARD_CSS } from "./shared/purchase-card-style.ts";

export const purchaseCardUri = (environment: PurchaseEnvironment) => "ui://boozer/purchase-card/" + environment + "/v7.html";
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
#card{display:grid;gap:6px;min-width:0}#summary{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:12px;padding:2px 4px;color:#6b7280}#summary strong{color:#111827}
#status:empty,[hidden]{display:none!important}
${PURCHASE_CARD_CSS}
</style></head><body>
<div id="status" role="status">Waiting for Boozer purchase…</div>
<main id="card" aria-label="Boozer purchases" hidden></main>
<div id="summary" hidden></div>
<script>
(() => {
  const origin = ${JSON.stringify(PURCHASE_APP_ORIGINS[environment])};
  const environment = ${JSON.stringify(environment)};
  const card = document.getElementById("card"), status = document.getElementById("status"), summary = document.getElementById("summary");
  const maxCards = ${MAX_PURCHASE_CARDS};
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
    pendingUrl=null;openId=0;allowed=new Set();card.replaceChildren();card.hidden=true;summary.replaceChildren();summary.hidden=true;status.textContent=message;reportSize();
  }
  function externalUrl(value){
    if(typeof value!=="string")return null;
    try{const u=new URL(value);return (u.protocol==="https:"||u.protocol==="http:")&&!u.username&&!u.password?u.href:null;}catch{return null;}
  }
  const classes=new Set("bpc bpc-top bpc-name bpc-ppl bpc-green bpc-lime bpc-amber bpc-red bpc-marker bpc-segment bpc-segment-active bpc-line bpc-meta bpc-link bpc-external bpc-nowrap bpc-notes".split(" "));
  // Never attach raw HTML to the document. Template contents are inert.
  // Reconstruct only text, div, span and anchors with known CSS classes.
  function safeTree(html, links){
    const t=document.createElement("template");t.innerHTML=html;
    const out=document.createDocumentFragment();
    function copy(node,parent,depth){
      if(depth>32)throw Error("Unexpected card nesting");
      if(node.nodeType===3){parent.appendChild(document.createTextNode(node.textContent||""));return;}
      if(node.nodeType!==1||!["DIV","SPAN","A"].includes(node.tagName))return;
      const child=document.createElement(node.tagName.toLowerCase());
      const c=(node.getAttribute("class")||"").split(/\\s+/).filter(x=>classes.has(x));
      if(c.length)child.className=c.join(" ");
      const label=node.getAttribute("aria-label");
      if(node.tagName==="SPAN"&&c.includes("bpc-marker")&&label){
        child.setAttribute("role","img");child.setAttribute("aria-label",label);
      }
      if(node.tagName==="A"){
        const href=node.getAttribute("href");
        if(links.has(href)){
          child.setAttribute("href",href);child.setAttribute("target","_blank");child.setAttribute("rel","noopener noreferrer");
          if(label&&c.includes("bpc-link"))child.setAttribute("aria-label",label);
        }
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
    const batch=p&&Array.isArray(p.cards);
    const purchases=batch?p.cards:[p], parts=batch?envelope.card_html:[envelope&&envelope.card_html];
    if(!p||purchases.length<1||purchases.length>maxCards||!Array.isArray(parts)||parts.length!==purchases.length||
       parts.some(x=>typeof x!=="string")||parts.reduce((n,x)=>n+x.length,0)>262144||
       (batch&&(purchases.length<2||p.count!==purchases.length))){reset("Invalid or unavailable purchases.");return;}
    const seen=new Set(), links=new Set(), out=document.createDocumentFragment();let total=0;
    try{
      for(let index=0;index<purchases.length;index++){
        const row=purchases[index];
        if(!row||row.environment!==environment||!uuid(row.id)||seen.has(row.id)||!uuid(row.item_id)||!uuid(row.store_id)||
           row.purchase_url!==origin+"/purchases/"+row.id+"/edit"||!Number.isSafeInteger(row.quantity)||row.quantity<=0||
           typeof row.unit_price_eur!=="number"||!Number.isFinite(row.unit_price_eur)||row.unit_price_eur<0)throw Error("Invalid purchase");
        seen.add(row.id);
        const cents=Math.round(row.unit_price_eur*100);
        if(!Number.isSafeInteger(cents)||Math.abs(row.unit_price_eur*100-cents)>1e-6||!Number.isSafeInteger(total+cents*row.quantity))throw Error("Invalid total");
        total+=cents*row.quantity;
        const local=new Set([origin+"/items/"+row.item_id,origin+"/stores/"+row.store_id,row.purchase_url]);
        const merchant=externalUrl(row.product_url);if(merchant)local.add(merchant);
        if(typeof row.notes==="string")for(const part of row.notes.match(/https?:\\/\\/[^\\s]+/g)||[]){const url=externalUrl(part);if(url)local.add(url);}
        const tree=safeTree(parts[index],local);
        if(tree.childElementCount!==1||!tree.firstElementChild.classList.contains("bpc"))throw Error("Invalid card markup");
        for(const link of local)links.add(link);
        out.appendChild(tree);
      }
      if(batch&&p.total_eur!==total/100)throw Error("Invalid batch total");
    }catch{reset("Could not display purchases.");return;}
    pendingUrl=null;openId=0;allowed=links;card.replaceChildren(out);card.hidden=false;status.textContent="";
    summary.replaceChildren();summary.hidden=!batch;
    if(batch){
      const count=document.createElement("span");count.textContent=purchases.length+" purchases";
      const price=document.createElement("strong");price.textContent=new Intl.NumberFormat("en",{style:"currency",currency:"EUR"}).format(total/100);
      summary.append(count,price);
    }
    reportSize();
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
  initId=++nextId;send("ui/initialize",{appInfo:{name:"Boozer purchase card",version:"0.3.0"},appCapabilities:{},protocolVersion:"2026-01-26"},initId);
  if(typeof ResizeObserver!=="undefined")new ResizeObserver(reportSize).observe(document.body);
})();
</script></body></html>`;
