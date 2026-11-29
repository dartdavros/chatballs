import { useEffect } from "react";

export const PRODUCT_TITLE = "Chatballs";

export function documentTitle(section: string, organizationName?: string): string {
  const workspace = organizationName?.trim() || PRODUCT_TITLE;
  return section ? `${section} · ${workspace}` : workspace;
}

/** Shell владеет заголовком рабочего места; после выхода остаётся название продукта. */
export function useDocumentTitle(section: string, organizationName: string): void {
  useEffect(() => {
    document.title = documentTitle(section, organizationName);
    return () => { document.title = PRODUCT_TITLE; };
  }, [section, organizationName]);
}
