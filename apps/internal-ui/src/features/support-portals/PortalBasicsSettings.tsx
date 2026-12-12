import { resolveApiUrl } from "../../api/client";
import { useEffect, useState } from "react";

import { SelectField } from "../../shared/form-controls";
import { Icon } from "../../shared/icons";
import { Button, CopyButton } from "../../shared/ui-controls";
import {
  portalErrorMessage,
  portalFieldErrors,
  removePortalLogo,
  updateSupportPortal,
  uploadPortalLogo,
  type PortalAddressConfig,
  type SupportPortal,
} from "./model";
import { LOCALE_OPTIONS } from "./portalText";
import { LogoField } from "../../shared/branding/LogoField";
import { t } from "../../i18n";
import { usePortalGuidance } from "./guidance";

// Кадр PT4: имя, ключ портала на этой установке и язык. Базовый домен —
// из ответа API (`address.baseDomain`), в UI он никогда не зашивается.

export function PortalBasicsSettings({
  address,
  canManage,
  portal,
  onChanged,
}: {
  address: PortalAddressConfig;
  canManage: boolean;
  portal: SupportPortal;
  onChanged: (portal: SupportPortal) => void;
}) {
  const guidance = usePortalGuidance();
  const [name, setName] = useState(portal.name);
  const [slug, setSlug] = useState(portal.slug);
  const [locale, setLocale] = useState(portal.defaultLocale);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setName(portal.name);
    setSlug(portal.slug);
    setLocale(portal.defaultLocale);
  }, [portal.id, portal.name, portal.slug, portal.defaultLocale]);

  const port = address.port ? `:${address.port}` : "";
  // Если установка сейчас не знает своего домена (её открыли по IP), суффикс
  // всё равно есть — он записан в hosted-адресе портала при создании.
  const baseDomain = address.baseDomain || portal.hostedDomain.split(".").slice(1).join(".");
  const finalUrl = `${address.scheme}://${slug || portal.slug}.${baseDomain}${port}/`;

  async function save() {
    setBusy(true);
    setFeedback("");
    setFieldErrors({});
    try {
      const payload = await updateSupportPortal(portal.id, { name, slug, defaultLocale: locale });
      onChanged(payload.portal);
      setFeedback(t("portals.settings_saved"));
    } catch (caught) {
      setFieldErrors(portalFieldErrors(caught));
      setFeedback(portalErrorMessage(caught, t("portals.could_not_save_settings")));
    } finally {
      setBusy(false);
    }
  }

  async function changeLogo(file?: File) {
    setBusy(true);
    setFeedback("");
    try {
      const payload = await (file ? uploadPortalLogo(portal.id, file) : removePortalLogo(portal.id));
      onChanged(payload.portal);
      setFeedback(t("portals.settings_saved"));
    } catch (caught) {
      setFeedback(portalErrorMessage(caught, t("portals.logo_change_failed")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="portal-settings-card">
      <label className="portal-field">
        <span className="portal-field-label">{t("portals.portal_name")}</span>
        <input
          disabled={!canManage}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <small>{t("portals.shown_header_public_pages_browser")}</small>
        {fieldErrors.name && <small className="portal-field-error">{fieldErrors.name}</small>}
      </label>

      <LogoField
        variant="portal"
        logoUrl={portal.logoUrl ? resolveApiUrl(portal.logoUrl) : null}
        name={portal.name}
        disabled={!canManage}
        saving={busy}
        onUpload={(file) => void changeLogo(file)}
        onRemove={() => void changeLogo()}
      />

      <div className="portal-field">
        <span className="portal-field-label">{guidance.address}</span>
        <span className="portal-key-input">
          <input
            disabled={!canManage}
            maxLength={63}
            value={slug}
            onChange={(event) => setSlug(event.target.value.toLocaleLowerCase())}
          />
          <b>.{baseDomain}</b>
        </span>
        <small>{t("portals.lowercase_latin_letters_digits_hyphens")} <b>{baseDomain}</b> {guidance.baseHint}
        </small>
        {fieldErrors.slug && <small className="portal-field-error">{fieldErrors.slug}</small>}
      </div>

      <div className="portal-field is-narrow">
        <SelectField
          label={t("portals.primary_language")}
          disabled={!canManage}
          value={locale}
          onChange={setLocale}
          options={LOCALE_OPTIONS.map(([value, label]) => [value, label])}
        />
        <small>{t("portals.language_filled_new_articles_articles")}</small>
      </div>

      <div className="portal-final-link">
        <span>
          <small>{t("portals.resulting_link")}</small>
          <code>{finalUrl}</code>
        </span>
        <CopyButton className="portal-inline-button" label={t("common.copy")} value={finalUrl} />
        <a className="portal-inline-button is-accent" href={finalUrl} rel="noreferrer" target="_blank">
          <Icon name="external" size={13} strokeWidth={2} />{t("portals.open")}</a>
      </div>

      {canManage && (
        <div className="portal-settings-actions">
          <Button variant="primary" disabled={busy} onClick={() => void save()}>{t("portals.save_settings")}</Button>
          {feedback && <span className="portal-settings-note">{feedback}</span>}
        </div>
      )}
    </div>
  );
}
