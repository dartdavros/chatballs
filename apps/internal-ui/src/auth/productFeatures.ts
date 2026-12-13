import { createContext, useContext } from "react";
import type { SessionUser } from "../types";

type ProductAccess = Pick<SessionUser, "deliveryMode" | "productFeatures">;
type Feature = "quality_reviews" | "escalations" | "group_queues" | "supervisors";

export const ProductAccessContext = createContext<ProductAccess>({ deliveryMode: "CLOUD" });

export function hasProductFeature(user: ProductAccess, feature: Feature): boolean {
  return user.deliveryMode === "SELF_HOSTED" || user.productFeatures?.includes(feature) === true;
}

export function useCloud() {
  return useContext(ProductAccessContext).deliveryMode === "CLOUD";
}

export function useProductFeature(feature: Feature) {
  return hasProductFeature(useContext(ProductAccessContext), feature);
}
