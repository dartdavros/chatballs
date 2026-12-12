import { t } from "../../i18n";
import { EmptyState, LoadingState } from "../../shared/ui";
import { Button } from "../../shared/ui-controls";

export function EmployeeListState({ failed, reload }: { failed: boolean; reload: () => Promise<void> }) {
  return (
    <div className="employees-page">
      <header className="employees-header"><h2>{t("common.operators")}</h2></header>
      <div className="employee-service" aria-busy={!failed}>
        {failed ? (
          <>
            <EmptyState title={t("employees.load_error")} />
            <Button variant="secondary" onClick={() => void reload()}>{t("common.try_again")}</Button>
          </>
        ) : <LoadingState />}
      </div>
    </div>
  );
}
