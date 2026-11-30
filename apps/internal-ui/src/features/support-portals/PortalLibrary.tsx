import { useCallback, useMemo, useState } from "react";

import {
  AgentLinkDialog,
  type AgentLinkAction,
  type AgentLinkOutcome,
} from "../../shared/content-library/AgentLinkDialog";
import { DecisionDialog } from "../../shared/DecisionDialog";
import { Icon } from "../../shared/icons";
import { Button } from "../../shared/ui-controls";
import { agentLinkOptions } from "../ai/agentOptions";
import { linkPortalArticlesToAgent } from "../ai/knowledge/model";
import { Pagination } from "../../shared/Pagination";
import { useDebounced } from "../../shared/useDebounced";
import { usePagedResource } from "../../shared/usePagedResource";
import { useAiAgents } from "../ai/useAiAgents";
import {
  archivePortalArticle,
  listPortalArticles,
  portalErrorMessage,
  type PortalArticle,
  type PortalCategory,
} from "./model";
import { PortalArticleImportModal } from "./PortalArticleImportModal";
import { PortalSections } from "./PortalSections";
import { PortalArticlesTable } from "./PortalArticlesTable";
import { PortalCategoryManagement } from "./PortalCategoryManagement";
import { linkOnlySectionIds } from "./visibility";
import { PortalLibraryToolbar } from "./PortalLibraryToolbar";
import { t, tn } from "../../i18n";

// Библиотека материалов портала (дизайн-базлайн v2, кадр PT3): дерево разделов
// 340px с вложенностью и счётчиками, тулбар и таблица статей — без вкладок.


export function PortalLibrary({
  canLinkAgents,
  canManage,
  categories,
  portalId,
  published,
  reload,
  onEditArticle,
}: {
  canLinkAgents: boolean;
  canManage: boolean;
  categories: PortalCategory[];
  portalId: number;
  published: boolean;
  reload: () => Promise<void>;
  onEditArticle: (article: PortalArticle) => void;
}) {
  const [selectedCategory, setSelectedCategory] = useState<number | undefined>();
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState<string[]>([]);
  const [status, setStatus] = useState<string[]>([]);
  const [managingCategories, setManagingCategories] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [linking, setLinking] = useState<PortalArticle | null>(null);
  const [linkOutcome, setLinkOutcome] = useState<AgentLinkOutcome | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [archiving, setArchiving] = useState<PortalArticle | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { agents } = useAiAgents();
  const linkOnlySections = useMemo(() => linkOnlySectionIds(categories), [categories]);

  // Категория (вместе с вложенными), язык, статус, поиск и страница — запрос к
  // серверу: статей в библиотеке может быть сколько угодно.
  const settledQuery = useDebounced(query);
  const request = useMemo(
    () => ({ category: selectedCategory, locale: language, status, search: settledQuery }),
    [language, selectedCategory, settledQuery, status],
  );
  const loadArticles = useCallback(
    (page: number) => listPortalArticles(portalId, request, page),
    [portalId, request],
  );
  const articles = usePagedResource(loadArticles, request, t("portals.could_not_load_articles"));
  const reloadAll = useCallback(async () => {
    await Promise.all([reload(), articles.reload()]);
  }, [articles, reload]);

  async function submitAgentLink(agentId: number, action: AgentLinkAction) {
    if (!linking) return;
    setBusy(true);
    setLinkError(null);
    try {
      const result = await linkPortalArticlesToAgent({ agentId, action, articleIds: [linking.id] });
      setLinkOutcome({ action, changed: result.changed, skipped: result.skippedIds.length });
    } catch (caught) {
      setLinkError(portalErrorMessage(caught, t("portals.could_not_change_agent_s")));
    } finally {
      setBusy(false);
    }
  }

  async function archive() {
    if (!archiving) return;
    setBusy(true);
    setError("");
    try {
      await archivePortalArticle(portalId, archiving.id);
      setArchiving(null);
      await reloadAll();
    } catch (caught) {
      setError(portalErrorMessage(caught, t("portals.could_not_change_article")));
      setArchiving(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="portal-library">
      <PortalSections categories={categories} canManage={canManage} selectedCategory={selectedCategory}
        published={published} linkOnlySections={linkOnlySections}
        onSelect={setSelectedCategory} onManage={() => setManagingCategories(true)} />

      <div className="portal-library-main">
        <div className="portal-library-inner">
          <PortalLibraryToolbar
            canManage={canManage}
            language={language}
            status={status}
            query={query}
            onLanguageChange={setLanguage}
            onStatusChange={setStatus}
            onQueryChange={setQuery}
            onImport={() => setImportOpen(true)}
          />

          {error && <div className="portal-form-error">{error}</div>}

          <PortalArticlesTable
            articles={articles.items}
            canLinkAgents={canLinkAgents}
            canManage={canManage}
            portalId={portalId}
            published={published}
            linkOnlySections={linkOnlySections}
            reload={articles.reload}
            onEdit={onEditArticle}
            onArchive={setArchiving}
            onLink={(article) => { setLinking(article); setLinkOutcome(null); setLinkError(null); }}
          />

          <Pagination
            note={t("portals.library_note", { count: tn("plural.articles", articles.total), shown: articles.items.length })}
            page={articles.page}
            pageCount={articles.pageCount}
            onPage={articles.setPage}
          />
        </div>
      </div>

      {linking && (
        <AgentLinkDialog
          agents={agentLinkOptions(agents)}
          busy={busy}
          error={linkError}
          countKey="plural.articles"
          outcome={linkOutcome}
          title={t("portals.support_agent_articles")}
          onCancel={() => setLinking(null)}
          onSubmit={(agentId, action) => void submitAgentLink(agentId, action)}
        />
      )}
      {managingCategories && (
        <PortalCategoryManagement
          categories={categories}
          portalId={portalId}
          published={published}
          linkOnlySections={linkOnlySections}
          onChanged={reloadAll}
          onClose={() => setManagingCategories(false)}
        />
      )}
      {importOpen && (
        <PortalArticleImportModal
          portalId={portalId}
          onClose={() => setImportOpen(false)}
          onImported={() => void reloadAll()}
        />
      )}
      <DecisionDialog
        open={archiving !== null}
        onClose={() => setArchiving(null)}
        tone="danger"
        icon="trash"
        title={t("portals.move_article_archive")}
        description={t("portals.article_will_disappear_from_public")}
        actions={<>
          <Button variant="secondary" onClick={() => setArchiving(null)}>{t("common.cancel")}</Button>
          <Button variant="danger-outline" disabled={busy} onClick={() => void archive()}>{t("common.archive")}</Button>
        </>}
      />
    </div>
  );
}
