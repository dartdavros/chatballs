import { useState } from "react";
import { onAccentSwatch } from "@chatballs/ui";

import { api } from "../../api/client";
import { ACCENT_PRESETS, DEFAULT_ACCENT, type UiTheme } from "../../shared/appearance";
import { Icon } from "../../shared/icons";
import type { AuthenticatedUser, SessionUser } from "../../types";
import { t } from "../../i18n";
import "./appearance-accent-layout.css";

// «Внешний вид» (дизайн-базлайн v2, кадр P1; SPEC-CHATBALLS-0031 §7): тема сегментом
// со значками, акцент — пресеты и произвольный HEX. Настройка личная и
// хранится в учётной записи (ADR-0029).

const THEME_OPTIONS: Array<[UiTheme, string, Parameters<typeof Icon>[0]["name"]]> = [
  ["LIGHT", t("profile.light"), "sunny"],
  ["DARK", t("profile.dark"), "moon"],
  ["SYSTEM", t("profile.match_system"), "monitor"],
];

export function ProfileAppearanceCard({ user, onUserUpdated }: { user: SessionUser; onUserUpdated: (user: SessionUser) => void }) {
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState("");
  const accent = user.uiAccent || DEFAULT_ACCENT;
  const [customAccent, setCustomAccent] = useState(
    ACCENT_PRESETS.some(([value]) => value === accent) ? "" : accent,
  );

  async function save(theme: UiTheme, nextAccent: string) {
    setSaving(true);
    setErrorText("");
    try {
      const payload = await api<{ user: AuthenticatedUser }>("/api/v1/auth/profile/appearance/", {
        method: "POST",
        body: JSON.stringify({ theme, accent: nextAccent }),
      });
      onUserUpdated({ ...user, ...payload.user });
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : t("common.could_not_save"));
    } finally {
      setSaving(false);
    }
  }

  function submitCustomAccent() {
    const value = customAccent.trim().toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(value)) {
      setErrorText(t("profile.custom_colour_hex_value_like"));
      return;
    }
    void save(user.uiTheme, value);
  }

  return (
    <section className="profile-card appearance-card">
      <h3>{t("profile.appearance")}</h3>
      <p className="profile-card-lead">{t("profile.personal_setting_stored_account_applies")}</p>
      {errorText && <div className="profile-message error">{errorText}</div>}
      <div className="appearance-row">
        <span>{t("profile.theme")}</span>
        <div className="appearance-theme-options">
          {THEME_OPTIONS.map(([value, label, icon]) => (
            <button
              className={user.uiTheme === value ? "active" : ""}
              disabled={saving}
              key={value}
              type="button"
              onClick={() => void save(value, user.uiAccent)}
            >
              <Icon name={icon} size={13} strokeWidth={2} />
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="appearance-row appearance-accent-row">
        <span className="appearance-accent-label">{t("profile.accent_colour")}</span>
        <div className="appearance-accent-column">
          <div className="appearance-accent-controls">
            <div className="appearance-accents">
              {ACCENT_PRESETS.map(([value, label]) => (
                <button
                  aria-label={label}
                  aria-pressed={accent === value}
                  className={accent === value ? "active" : ""}
                  disabled={saving}
                  key={value}
                  style={{ background: value, color: onAccentSwatch(value), "--accent-ring": value } as Record<string, string>}
                  data-tip={label}
                  type="button"
                  onClick={() => void save(user.uiTheme, value)}
                >
                  {accent === value && <Icon name="check" size={13} strokeWidth={3} />}
                </button>
              ))}
            </div>
            <i className="appearance-separator" aria-hidden="true" />
            <div className="appearance-custom">
              <i className="appearance-custom-swatch" style={{ background: /^#[0-9a-f]{6}$/i.test(customAccent.trim()) ? customAccent.trim() : undefined }} />
              <input
                className="appearance-custom-value"
                disabled={saving}
                maxLength={7}
                placeholder={DEFAULT_ACCENT}
                value={customAccent}
                onChange={(event) => setCustomAccent(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") submitCustomAccent();
                }}
              />
              <button disabled={saving || !customAccent.trim()} type="button" onClick={submitCustomAccent}>{t("profile.apply")}</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
