import { Dropdown } from "antd";

import { t } from "../../i18n";
import { Icon } from "../../shared/icons";
import { StatusPill } from "../../shared/ui";
import { CopyButton } from "../../shared/ui-controls";
import { PORTAL_STATUS_LABEL, type PortalStatus, type SupportPortal } from "./model";
import { contentSummary, hostedHost, portalSubtitle, updatedAt } from "./portalText";

function pillStatus(status: PortalStatus): "published" | "archived" | "draft" {
  if (status === "PUBLISHED") return "published";
  if (status === "ARCHIVED") return "archived";
  return "draft";
}

export function PortalsTable({ canManage, items, onOpenPortal, onOpenSettings, onArchive }: {
  canManage: boolean;
  items: SupportPortal[];
  onOpenPortal: (id: number) => void;
  onOpenSettings: (id: number) => void;
  onArchive: (portal: SupportPortal) => void;
}) {
  return (
    <table className="portals-table">
      <thead>
        <tr>
          <th>{t("portals.portal")}</th>
          <th>{t("portals.public_address")}</th>
          <th>{t("portals.custom_domain")}</th>
          <th>{t("common.status_2")}</th>
          <th>{t("portals.material_2")}</th>
          <th>{t("portals.updated")}</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {items.map((portal) => {
          const host = hostedHost(portal);
          const ownDomain = Boolean(portal.customDomain && portal.customDomainVerifiedAt);
          const archived = portal.status === "ARCHIVED";
          const menuItems = [
            { key: "content", label: <button type="button" onClick={() => onOpenPortal(portal.id)}><Icon name="folder" size={15} strokeWidth={1.9} />{t("portals.open_material")}</button> },
            { key: "settings", label: <button type="button" onClick={() => onOpenSettings(portal.id)}><Icon name="settings" size={15} strokeWidth={1.9} />{t("shared.portal_settings")}</button> },
            { key: "divider-1", type: "divider" as const },
            { key: "copy", label: <button type="button" onClick={() => void navigator.clipboard?.writeText(portal.publicUrl)}><Icon name="copy" size={15} strokeWidth={1.9} />{t("portals.copy_public_link")}</button> },
            { key: "open", label: <button type="button" onClick={() => window.open(portal.publicUrl, "_blank", "noreferrer")}><Icon name="external" size={15} strokeWidth={1.9} />{t("portals.open_portal")}</button> },
            ...(canManage && !archived ? [
              { key: "divider-2", type: "divider" as const },
              { key: "archive", label: <button className="danger" type="button" onClick={() => onArchive(portal)}><Icon name="trash" size={15} strokeWidth={1.9} />{t("common.move_archive")}</button> },
            ] : []),
          ];
          return (
            <tr className={`portals-row${archived ? " is-archived" : ""}`} key={portal.id} onClick={() => onOpenPortal(portal.id)}>
              <td>
                <span className="portals-name">
                  <i className={ownDomain || portal.status === "PUBLISHED" ? "is-live" : ""}><Icon name="globe" size={18} strokeWidth={1.8} /></i>
                  <span>
                    <strong>{portal.name}</strong>
                    <small>{portalSubtitle(portal)}</small>
                  </span>
                </span>
              </td>
              <td onClick={(event) => event.stopPropagation()}>
                <span className="portals-address">
                  <a className="link is-mono" href={portal.hostedUrl} target="_blank" rel="noopener noreferrer">{host}</a>
                  <CopyButton className="portals-copy" label="" value={portal.hostedUrl} />
                </span>
              </td>
              <td onClick={(event) => event.stopPropagation()}>
                {ownDomain ? (
                  <a className="link is-mono" href={portal.publicUrl} target="_blank" rel="noopener noreferrer">{portal.customDomain}</a>
                ) : <code>{portal.customDomain ?? "—"}</code>}
              </td>
              <td><StatusPill status={pillStatus(portal.status)} label={PORTAL_STATUS_LABEL[portal.status]} /></td>
              <td className="portals-content-cell">{contentSummary(portal)}</td>
              <td className="portals-updated-cell">{updatedAt(portal.updatedAt)}</td>
              <td className="row-actions" onClick={(event) => event.stopPropagation()}>
                <Dropdown menu={{ items: menuItems }} overlayClassName="app-dropdown is-portal-menu" placement="bottomRight" trigger={["click"]}>
                  <button aria-label={t("common.actions_for", { name: portal.name })} className="row-menu-button" type="button"><Icon name="more" size={16} strokeWidth={2} /></button>
                </Dropdown>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
