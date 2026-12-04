// @ts-types="npm:@types/react@19.2.14"
import React from "react";
// @ts-types="npm:@types/react-dom@19.2.3/server"
import { renderToStaticMarkup } from "react-dom/server";
import PurchaseCardView from "./shared/purchase-card-view.tsx";
import { PURCHASE_APP_ORIGINS } from "./purchase-links.ts";
import type { PurchaseCardData } from "./purchase-card-model.ts";
export function renderPurchaseCard(card: PurchaseCardData): string {
  const origin = PURCHASE_APP_ORIGINS[card.environment];
  return renderToStaticMarkup(<PurchaseCardView name={card.item_name} category={card.category}
    storeName={card.store_name} itemHref={origin+"/items/"+card.item_id} storeHref={origin+"/stores/"+card.store_id}
    purchaseHref={card.purchase_url} purchasedAt={card.purchased_at} quantity={card.quantity}
    volumeMl={card.unit_volume_ml} unitPrice={card.unit_price_eur} productUrl={card.product_url} notes={card.notes}
    pplColor={card.ppl_color}/>);
}
