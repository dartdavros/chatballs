import { useState } from "react";

import { t } from "../../i18n";
import { Button, FilterDropdown, SearchInput } from "../../shared/ui-controls";
import { ARTICLE_STATUS_LABEL } from "./model";
import { LOCALE_OPTIONS } from "./portalText";

const STATUS_FILTER = [
  { value: "PUBLISHED", label: ARTICLE_STATUS_LABEL.PUBLISHED },
  { value: "DRAFT", label: ARTICLE_STATUS_LABEL.DRAFT },
  { value: "ARCHIVED", label: ARTICLE_STATUS_LABEL.ARCHIVED },
];

function toggle(values: string[], value: string) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

export function PortalLibraryToolbar({
  canManage, language, status, query, onLanguageChange, onStatusChange, onQueryChange, onImport,
}: {
  canManage: boolean;
  language: string[];
  status: string[];
  query: string;
  onLanguageChange: (value: string[]) => void;
  onStatusChange: (value: string[]) => void;
  onQueryChange: (value: string) => void;
  onImport: () => void;
}) {
  const [languageOpen, setLanguageOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);

  return (
    <div className="portal-library-toolbar">
      <SearchInput
        className="portal-library-search"
        placeholder={t("portals.search_articles")}
        value={query}
        onChange={onQueryChange}
      />
      <FilterDropdown
        caption={t("portals.language_2")}
        label={language.length === 1 ? LOCALE_OPTIONS.find(([value]) => value === language[0])![1] : t("common.all")}
        multiple
        open={languageOpen}
        options={LOCALE_OPTIONS.map(([value, label]) => ({ value, label }))}
        selected={language}
        onOpenChange={setLanguageOpen}
        onSelect={(value) => {
          onLanguageChange(toggle(language, value));
        }}
      />
      <FilterDropdown
        caption={t("portals.status")}
        label={status.length === 1 ? STATUS_FILTER.find((item) => item.value === status[0])!.label : t("common.all")}
        multiple
        open={statusOpen}
        options={STATUS_FILTER}
        selected={status}
        onOpenChange={setStatusOpen}
        onSelect={(value) => {
          onStatusChange(toggle(status, value));
        }}
      />
      <span className="portal-library-toolbar-gap" />
      {canManage && (
        <Button variant="secondary" className="portal-import-button" icon="import" onClick={onImport}>{t("portals.article_import")}</Button>
      )}
    </div>
  );
}
