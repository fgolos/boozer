import { PRICE_TIERS } from './purchase-card-format.ts'

// Shared by Next.js and the MCP resource, which does not load the app's Tailwind theme.
export const PURCHASE_CARD_CSS = `
.bpc{position:relative;isolation:isolate;box-sizing:border-box;background:#fff;color:#111827;border:1px solid #e5e7eb;border-radius:12px;padding:12px 16px;font-family:ui-sans-serif,system-ui,sans-serif;font-size:16px;line-height:1.375}
.bpc *{box-sizing:border-box}
.bpc-top{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:0 8px}
.bpc-name{flex:1 1 auto;min-width:0;overflow-wrap:anywhere;font-weight:600;color:inherit;text-decoration:none}
.bpc-name::after{position:absolute;inset:0;border-radius:12px;content:''}
.bpc-name:hover{text-decoration:underline}
.bpc-name:focus-visible{outline:none}
.bpc-name:focus-visible::after,.bpc-link:focus-visible{outline:2px solid #4f46e5;outline-offset:2px}
.bpc-ppl{display:inline-flex;align-items:center;gap:6px;margin-left:auto;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap;flex-shrink:0;color:#111827}
${PRICE_TIERS.map(({ key, color }) => `.bpc-${key}{color:${color}}`).join('')}
.bpc-marker{display:inline-flex;align-items:flex-end;gap:2px;height:12px;vertical-align:middle}
.bpc-segment{width:6px;height:6px;border-radius:1px;background:#d1d5db;forced-color-adjust:none}
.bpc-segment-active{height:12px;background:currentColor}
@media(forced-colors:active){.bpc-segment{background:GrayText}.bpc-segment-active{background:CanvasText}}
.bpc-line{margin-top:2px;font-size:14px;line-height:1.4;color:#4b5563;overflow-wrap:anywhere}
.bpc-meta{line-height:1.6}
.bpc-link{position:relative;z-index:1;color:#4338ca;text-decoration:underline;text-underline-offset:2px}
.bpc-meta .bpc-link{padding-block:4px}
.bpc-nowrap{white-space:nowrap}
.bpc-external::after{content:'↗︎';margin-left:4px;font-size:12px}
.bpc-notes{margin-top:2px;font-size:14px;line-height:1.4;font-style:italic;color:#4b5563;white-space:pre-wrap;overflow-wrap:anywhere}
`;
