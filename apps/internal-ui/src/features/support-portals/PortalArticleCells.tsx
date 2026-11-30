import { t } from "../../i18n";
import { Icon } from "../../shared/icons";
import { StatusPill } from "../../shared/ui";
import { ARTICLE_STATUS_LABEL, type ArticleStatus, type PortalArticle } from "./model";
import { revisionSummary, updatedAt } from "./portalText";
import { PortalVisibilityIcon } from "./PortalVisibilityIcon";
import type { PortalVisibility } from "./visibility";

function pillStatus(status: ArticleStatus): "published" | "archived" | "draft" {
  if (status === "PUBLISHED") return "published";
  if (status === "ARCHIVED") return "archived";
  return "draft";
}

export function PortalArticleCells({ article, visibility }: { article: PortalArticle; visibility: PortalVisibility }) {
  const { revision, note } = revisionSummary(article);
  const helpful = article.feedback?.helpful ?? 0;
  const unhelpful = article.feedback?.unhelpful ?? 0;
  return (
    <>
      <td>
        <span className="portal-article-name">
          <i><Icon name="file" size={14} strokeWidth={1.8} /></i>
          <span>
            <strong>{article.latestRevision?.title || article.slug}</strong>
            <small>/{article.slug}</small>
          </span>
          {article.fileCount > 0 && (
            <small className="portal-article-files" data-tip={t("portals.files_article")}>
              <Icon name="attach" size={12} strokeWidth={1.9} />{article.fileCount}
            </small>
          )}
        </span>
      </td>
      <td className="portal-article-category">{article.category.name}</td>
      <td className="portal-article-locale">{article.locale.toLocaleUpperCase()}</td>
      <td className="portal-article-revision">
        <span>{revision}</span>
        {note && <small>{note}</small>}
      </td>
      <td className="portal-article-votes">
        {helpful + unhelpful === 0 ? (
          <span className="portal-votes-empty" data-tip={t("portals.no_reader_ratings_yet")}>—</span>
        ) : (
          <span className="portal-votes" data-tip={t("portals.votes_summary", { helpful, unhelpful })}>
            <b className="is-up"><Icon name="thumbUp" size={13} strokeWidth={1.9} />{helpful}</b>
            <b className="is-down"><Icon name="thumbDown" size={13} strokeWidth={1.9} />{unhelpful}</b>
          </span>
        )}
      </td>
      <td><StatusPill status={pillStatus(article.status)} label={ARTICLE_STATUS_LABEL[article.status]} /></td>
      <td className="portal-article-visibility"><PortalVisibilityIcon visibility={visibility} /></td>
      <td className="portal-article-updated">{updatedAt(article.updatedAt)}</td>
    </>
  );
}
