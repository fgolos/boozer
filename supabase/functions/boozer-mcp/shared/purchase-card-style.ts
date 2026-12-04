// The single stylesheet used by Next.js and the MCP resource.
export const PURCHASE_CARD_CSS = `
.bpc{box-sizing:border-box;background:#fff;color:#111827;border:1px solid #e5e7eb;border-radius:12px;padding:8px 12px;box-shadow:0 1px 2px #0000000d;font-family:ui-sans-serif,system-ui,sans-serif;font-size:14px;line-height:1.375}
.bpc *{box-sizing:border-box}
.bpc-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.bpc-title{min-width:0;overflow-wrap:anywhere}
.bpc-name{font-weight:600;color:#4f46e5}
.bpc-name-plain{font-weight:600;color:#111827}
.bpc-category{color:#6b7280}
.bpc-ppl{font:600 14px/1.375 ui-monospace,SFMono-Regular,Consolas,monospace;white-space:nowrap;flex-shrink:0;color:#111827}
.bpc-green{color:#16a34a}.bpc-lime{color:#65a30d}.bpc-amber{color:#f59e0b}.bpc-red{color:#dc2626}
.bpc-line{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:4px;font-size:12px;line-height:1.333;color:#6b7280;overflow-wrap:anywhere}
.bpc-meta{color:#9ca3af}
.bpc-link{color:#6366f1}
.bpc-notes{margin-top:4px;font-size:12px;line-height:1.333;font-style:italic;color:#9ca3af;white-space:pre-wrap;overflow-wrap:anywhere}
.bpc a{text-decoration:none;cursor:pointer}.bpc a:hover{text-decoration:underline}.bpc a:focus-visible{outline:2px solid #4f46e5;outline-offset:2px;border-radius:2px}
`;
