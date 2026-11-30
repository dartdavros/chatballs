import { Dropdown } from "antd";
import { useRef } from "react";
import { createPortal } from "react-dom";

import { t } from "../../i18n";
import { Icon } from "../../shared/icons";
import type { PortalArticle } from "./model";
import { PortalArticleCells } from "./PortalArticleCells";
import { materialVisibility } from "./visibility";
import { useArticleRowMotion } from "./useArticleRowMotion";
import { useArticleOrder } from "./useArticleOrder";
import "./styles-order.css";

function ArticleColumns({ widths }: { widths: number[] }) {
  return <colgroup>{widths.map((width, index) => <col key={index} style={{ width }} />)}</colgroup>;
}

export function PortalArticlesTable({
  articles, canLinkAgents, canManage, portalId, published, linkOnlySections, reload, onEdit, onArchive, onLink,
}: {
  articles: PortalArticle[];
  canLinkAgents: boolean;
  canManage: boolean;
  portalId: number;
  published: boolean;
  linkOnlySections: ReadonlySet<number>;
  reload: () => Promise<unknown>;
  onEdit: (article: PortalArticle) => void;
  onArchive: (article: PortalArticle) => void;
  onLink: (article: PortalArticle) => void;
}) {
  const order = useArticleOrder(portalId, articles, reload);
  const active = order.drag && (!order.drag.pointer || order.dragging) ? order.drag : null;
  const pointer = active?.pointer;
  const table = useRef<HTMLTableElement>(null);
  useArticleRowMotion(table, articles, active?.source.id, active?.target?.id, active?.target?.placement);

  function visibilityOf(article: PortalArticle) {
    const articlePublished = article.status === "PUBLISHED" && Boolean(article.publishedRevision);
    return materialVisibility(published && articlePublished, article.linkOnly || linkOnlySections.has(article.category.id));
  }

  const slotKey = active?.target
    ? [active.target.id, active.target.placement].join("-")
    : "origin";
  const slot = active && (
    <tr aria-hidden="true" data-portal-order-slot="" key={slotKey}>
      <td colSpan={active.layout.columns.length}>
        <div className="portal-order-slot" style={{ height: active.layout.height }}><i /></div>
      </td>
    </tr>
  );

  return (
    <>
      {order.error && <div className="portal-form-error" role="alert">{order.error}</div>}
      <span className="portal-order-announcement" role="status">{order.announcement}</span>
      <table ref={table} className="portal-articles-table" data-reordering={Boolean(active) || undefined} aria-busy={order.busy}
        onPointerMove={order.pointerMove}
        onPointerUp={(event) => order.pointerEnd(event, true)}
        onPointerCancel={(event) => order.pointerEnd(event, false)}
        onLostPointerCapture={(event) => {
          if (event.target === event.currentTarget) order.pointerEnd(event, false);
        }}
      >
        {active && <ArticleColumns widths={active.layout.columns} />}
        <thead>
          <tr>
            {canManage && <th className="portal-article-grip-cell" />}
            <th>{t("portals.article")}</th>
            <th>{t("portals.section")}</th>
            <th>{t("portals.language_3")}</th>
            <th>{t("portals.revision")}</th>
            <th className="portal-article-votes">{t("portals.ratings")}</th>
            <th>{t("common.status_2")}</th>
            <th className="portal-article-visibility" scope="col">{t("portals.visibility")}</th>
            <th>{t("ai.updated_2")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {articles.flatMap((article) => {
            const title = article.latestRevision?.title || article.slug;
            const archived = article.status === "ARCHIVED";
            const source = active?.source.id === article.id;
            const placement = active?.target?.id === article.id ? active.target.placement : undefined;
            const dropped = order.dropped === article.id;
            const menuItems = [
              { key: "edit", label: <button type="button" onClick={() => onEdit(article)}><Icon name="edit" size={15} />{t("common.edit")}</button> },
              ...(canLinkAgents ? [{ key: "agent", label: <button type="button" onClick={() => onLink(article)}><Icon name="robot" size={15} />{t("ai.attach_agent")}</button> }] : []),
              ...(canManage && !archived ? [
                { key: "divider", type: "divider" as const },
                { key: "archive", label: <button className="danger" type="button" onClick={() => onArchive(article)}><Icon name="trash" size={15} />{t("common.archive")}</button> },
              ] : []),
            ];
            const row = (
              <tr
                className={archived ? "portal-article-row is-archived" : "portal-article-row"}
                data-portal-order-row={article.id}
                data-drag-source={source || undefined}
                data-dropped={dropped || undefined}
                key={article.id}
                onAnimationEnd={dropped ? order.clearDropped : undefined}
                onClick={() => onEdit(article)}
              >
                {canManage && <td className="portal-article-grip-cell" onClick={(event) => event.stopPropagation()}>
                  {!archived && <button
                    aria-label={t("portals.reorder_article", { name: title })}
                    aria-pressed={source}
                    className="portal-article-grip"
                    type="button"
                    onKeyDown={(event) => order.keydown(article, event)}
                    onBlur={() => { if (active && !active.pointer) order.cancel(); }}
                    onPointerDown={(event) => order.pointerDown(article, event)}
                  ><Icon name="grip" size={14} strokeWidth={2} /></button>}
                </td>}
                <PortalArticleCells article={article} visibility={visibilityOf(article)} />
                <td className="row-actions" onClick={(event) => event.stopPropagation()}>
                  <Dropdown menu={{ items: menuItems }} overlayClassName="app-dropdown is-portal-menu" placement="bottomRight" trigger={["click"]}>
                    <button aria-label={t("common.actions_for", { name: title })} className="row-menu-button" type="button"><Icon name="more" size={16} strokeWidth={2} /></button>
                  </Dropdown>
                </td>
              </tr>
            );
            if (placement === "before" || (source && !active?.target)) return [slot, row];
            if (placement === "after") return [row, slot];
            return [row];
          })}
        </tbody>
      </table>
      {active && pointer && createPortal(
        <div className="portal-order-overlay" aria-hidden="true" style={{
          width: pointer.width, height: pointer.height, transform: `translate3d(${pointer.x}px, ${pointer.y}px, 0)`,
        }}>
          <table className="portal-articles-table" data-reordering>
            <ArticleColumns widths={active.layout.columns} />
            <tbody><tr>
            <td className="portal-article-grip-cell"><Icon name="grip" size={14} strokeWidth={2} /></td>
            <PortalArticleCells article={active.source} visibility={visibilityOf(active.source)} />
            <td className="row-actions"><Icon name="more" size={16} strokeWidth={2} /></td>
          </tr></tbody></table>
        </div>,
        document.body,
      )}
    </>
  );
}
