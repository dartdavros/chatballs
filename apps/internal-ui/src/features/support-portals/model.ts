import { ApiError } from "../../api/client";
import type { PagedPayload } from "../../shared/usePagedResource";
import type { PortalThemeSchemeSetting } from "../help-center/themes/types";
import { t } from "../../i18n";

export type PortalStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type ArticleStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type PortalWidgetOption = {
  id: number;
  code: string;
  publicKey: string;
  name: string;
  status: "DRAFT" | "PUBLISHED" | "DISABLED";
  channel: { id: number; code: string; name: string } | null;
};

export type SupportPortal = {
  id: number;
  publicId: string;
  slug: string;
  hostedDomain: string;
  hostedUrl: string;
  logoUrl: string | null;
  customDomain: string | null;
  customDomainAddress: {
    name: string;
    type: "A";
    value: string;
  } | null;
  customDomainVerifiedAt: string | null;
  publicUrl: string;
  name: string;
  defaultLocale: string;
  theme: string;
  themeScheme: PortalThemeSchemeSetting;
  themeSettings: Record<string, string>;
  status: PortalStatus;
  publishedAt: string | null;
  widgetId: number | null;
  widgetKey: string | null;
  widgetChannelId: number | null;
  widgetChannelCode: string | null;
  createdAt: string;
  updatedAt: string;
  // Колонка «Материалы» списка порталов и подзаголовок карточки (кадры PT1/PT3).
  categoryCount: number;
  articleCount: number;
};

export type PortalCategory = {
  id: number;
  slug: string;
  name: string;
  description: string;
  parentId: number | null;
  sortOrder: number;
  articleCount: number;
  isSystem?: boolean;
  linkOnly: boolean;
};

export type ArticleRevision = {
  id: number;
  revision: number;
  title: string;
  summary: string;
  content: string;
  createdAt: string;
  publishedAt: string | null;
  authorName: string;
};

export type PortalArticleFile = {
  id: number;
  name: string;
  contentType: string;
  size: number;
  // Относительный путь — для вставки в Markdown: страница портала отдаётся
  // с CSP img-src 'self', и абсолютная ссылка была бы чужим origin.
  path: string;
  url: string;
  createdAt: string;
};

export type PortalArticle = {
  id: number;
  slug: string;
  locale: string;
  status: ArticleStatus;
  linkOnly: boolean;
  category: PortalCategory;
  publishedRevision: ArticleRevision | null;
  latestRevision: Omit<ArticleRevision, "content"> | null;
  revisions?: ArticleRevision[];
  files?: PortalArticleFile[];
  fileCount: number;
  // Оценки посетителей: две кнопки под статьёй на публичном портале.
  feedback: { helpful: number; unhelpful: number };
  createdAt: string;
  updatedAt: string;
};

export type PortalInput = {
  slug: string;
  name: string;
  defaultLocale: string;
  widgetId?: number | null;
  theme?: string;
  themeScheme?: PortalThemeSchemeSetting;
  themeSettings?: Record<string, string>;
};

export type PortalAddressConfig = {
  scheme: string;
  baseDomain: string;
  port: string | null;
};

// Ответ списка порталов: страница плюс блоки, общие для всего раздела.
export type SupportPortalList = PagedPayload<SupportPortal> & {
  address: PortalAddressConfig;
  creation: { available: boolean; canCreate: boolean; limit: number | null; used: number };
};

export {
  addArticleRevision,
  archivePortalArticle,
  changePortalStatus,
  createPortalArticle,
  createPortalCategory,
  createSupportPortal,
  deleteArticleFile,
  deletePortalCategory,
  importPortalArticles,
  listArticleFiles,
  listPortalArticles,
  listPortalCategories,
  listPortalWidgets,
  listSupportPortals,
  loadPortalArticle,
  loadSupportPortal,
  movePortalArticle,
  publishArticleRevision,
  removePortalLogo,
  setPortalCustomDomain,
  updatePortalArticle,
  updatePortalCategory,
  updateSupportPortal,
  uploadArticleFile,
  uploadPortalLogo,
  verifyPortalCustomDomain,
} from "./api";

export const PORTAL_STATUS_LABEL: Record<PortalStatus, string> = {
  DRAFT: t("common.draft"),
  PUBLISHED: t("shared.published"),
  ARCHIVED: t("portals.archived"),
};

export const ARTICLE_STATUS_LABEL: Record<ArticleStatus, string> = {
  DRAFT: t("common.draft"),
  PUBLISHED: t("portals.published"),
  ARCHIVED: t("portals.archived"),
};

type ValidationPayload = {
  detail?: string;
  errors?: Record<string, string[]>;
};

/** Сообщение написано для человека, а не для кода.
 *
 *  DRF отдаёт в ошибках и машинные коды («invalid», «unique»), и готовые
 *  фразы. Раньше человеческие отличались по наличию кириллицы — на английском
 *  этот признак отбросил бы как раз то, что нужно показать. Признак теперь
 *  языконезависимый: во фразе есть пробел, в коде — нет.
 */
function isReadable(message: string): boolean {
  return message.trim().includes(" ");
}

export function portalErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback;
  const payload = error.payload as ValidationPayload;
  const first = payload.errors
    ? Object.values(payload.errors).flat().find(Boolean)
    : undefined;
  if (first && isReadable(first)) return first;
  if (error.status === 403) return t("portals.not_enough_rights_action");
  if (error.status === 404) return t("portals.record_not_found");
  if (error.status === 409) return t("portals.change_conflicts_with_current_data");
  if (error.status === 429) return t("portals.too_many_requests_try_again");
  return fallback;
}

export function portalFieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError)) return {};
  const payload = error.payload as ValidationPayload;
  return Object.fromEntries(
    Object.entries(payload.errors ?? {}).map(([field, messages]) => [
      field,
      messages.find(isReadable) ?? t("portals.check_value"),
    ]),
  );
}
