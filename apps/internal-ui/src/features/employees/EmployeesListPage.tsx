import { useCallback, useEffect, useMemo, useState } from "react";

import { hasCapability } from "../../auth/access";
import { Icon } from "../../shared/icons";
import { Pagination } from "../../shared/Pagination";
import { Button } from "../../shared/ui-controls";
import { useDebounced } from "../../shared/useDebounced";
import { usePagedResource } from "../../shared/usePagedResource";
import type { Employee, EmployeeGroup, RouteKey, SessionUser } from "../../types";
import { CloudInviteDrawer } from "./CloudInviteDrawer";
import { EmployeeListState } from "./EmployeeListState";
import { SeatAvailability } from "./SeatAvailability";
import { EmployeeCreateDrawer } from "./EmployeeCreateDrawer";
import { EmployeePasswordDialog } from "./EmployeePasswordDialog";
import { EmployeeTable } from "./EmployeeTable";
import { EmployeesFilters } from "./EmployeesFilters";
import { blockEmployee, fetchEmployees, resendInvitation, resetEmployeePassword, revokeInvitation, terminateEmployeeSessions, type IssuedPassword } from "./api";
import type { EmployeeRoleFilter, EmployeeStatusFilter } from "./model";
import { t } from "../../i18n";
import type { WorkStatusCode } from "../work-status/model";
import { useAvailabilityRefresh } from "../work-status/useAvailabilityRefresh";

// Список сотрудников (дизайн-базлайн v2, «Сотрудники Baseline», кадры E1/E2).
// Страницу, фильтры и поиск считает сервер: список растёт вместе с компанией.

export function EmployeesPage({ groups, openEmployee, user }: {
  groups: EmployeeGroup[];
  openEmployee: (employee: Employee) => void;
  setRoute: (route: RouteKey) => void;
  user: SessionUser;
}) {
  const [role, setRole] = useState<EmployeeRoleFilter>("all");
  const [status, setStatus] = useState<EmployeeStatusFilter>("all");
  const [workStatus, setWorkStatus] = useState<WorkStatusCode | "all">("all");
  const [groupId, setGroupId] = useState<number | "all">("all");
  const [query, setQuery] = useState("");
  const [menuId, setMenuId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [issued, setIssued] = useState<IssuedPassword | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const canManage = hasCapability(user, "employees.manage");
  // Поиск придерживается: запрос уходит, когда человек перестал печатать.
  const settledQuery = useDebounced(query);
  const filters = useMemo(
    () => ({ role, status, groupId, query: settledQuery, workStatus }),
    [groupId, role, status, settledQuery, workStatus],
  );
  const load = useCallback((page: number) => fetchEmployees(filters, page), [filters]);
  const employees = usePagedResource(load, filters, t("admin.could_not_load_operators"));
  useAvailabilityRefresh(employees.reload);
  const cloud = user.deliveryMode === "CLOUD" && canManage;
  const seats = { free: employees.errorText ? null : employees.payload?.seats?.free ?? null, organizationId: user.organizationPublicId };
  const reload = employees.reload;
  useEffect(() => {
    if (!cloud) return;
    const sync = () => { if (!document.hidden) void reload(); };
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [cloud, reload]);

  if (cloud && !employees.payload) return <EmployeeListState failed={Boolean(employees.errorText)} reload={reload} />;

  function resetFilters() {
    setQuery(""); setRole("all"); setStatus("all"); setGroupId("all"); setMenuId(null); setWorkStatus("all");
  }

  async function run(action: () => Promise<void>, success = "") {
    setNotice("");
    setError("");
    try {
      await action();
      if (cloud) setNotice(success);
      await employees.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("common.could_not_complete_action"));
    }
  }

  return (
    <div className="employees-page">
      <header className="employees-header">
        <div>
          <h2>{t("common.operators")}</h2>
          {cloud ? (
            <>
              <p>{t("employees.organization", { name: user.organizationName })}</p>
              <SeatAvailability {...seats} />
            </>
          ) : <p>{t("admin.roles_groups_shown", { shown: employees.items.length, total: employees.total })}</p>}
        </div>
        {canManage && (
          <Button className="employees-create" variant="primary" icon="team" iconSize={16} onClick={() => setCreateOpen(true)}>{t("admin.add_operator")}</Button>
        )}
      </header>

      <EmployeesFilters
        status={status}
        setStatus={(value) => { setStatus(value); setMenuId(null); }}
        workStatus={workStatus}
        setWorkStatus={setWorkStatus}
        groupId={groupId}
        groups={groups}
        query={query}
        role={role}
        resetFilters={resetFilters}
        setGroupId={(value) => { setGroupId(value); setMenuId(null); }}
        setQuery={(value) => { setQuery(value); setMenuId(null); }}
        setRole={(value) => { setRole(value); setMenuId(null); }}
      />

      {(error || employees.errorText) && <div className="employees-error"><Icon name="alert" size={16} strokeWidth={1.8} />{error || employees.errorText}</div>}

      {notice && !employees.errorText && <p className="directory-notice" role="status">{notice}</p>}
      <EmployeeTable
        employees={employees.items}
        invitations={employees.page === 1 ? employees.payload?.invitations ?? [] : []}
        canManageInvitations={canManage}
        onResendInvitation={(invitation) => void run(() => resendInvitation(invitation.id), t("employees.resent"))}
        onRevokeInvitation={(invitation) => void run(() => revokeInvitation(invitation.id),
          t(invitation.role === "ADMIN" ? "employees.revoked" : "employees.released"))}
        groups={groups}
        menuId={menuId}
        onBlock={(employee) => void run(() => blockEmployee(employee.id, !employee.isBlocked))}
        onResetPassword={(employee) => void run(async () => { setIssued(await resetEmployeePassword(employee.id, "show")); })}
        onTerminateSessions={(employee) => void run(() => terminateEmployeeSessions(employee.id))}
        openEmployee={openEmployee}
        setMenuId={setMenuId}
        total={employees.total}
      />
      {employees.pageCount > 1 && (
        <Pagination
          className="employees-pagination"
          page={employees.page}
          pageCount={employees.pageCount}
          onPage={employees.setPage}
        />
      )}

      {createOpen && cloud && (
        <CloudInviteDrawer groups={groups} organization={user.organizationName} seats={seats}
          refresh={reload} onClose={() => setCreateOpen(false)}
          onInvite={role => {
            setCreateOpen(false);
            setError("");
            setNotice(t(role === "ADMIN" ? "employees.admin_sent" : "employees.sent"));
            resetFilters();
            employees.setPage(1);
            void reload();
          }}
        />
      )}
      {createOpen && !cloud && canManage && (
        <EmployeeCreateDrawer
          groups={groups}
          onClose={() => setCreateOpen(false)}
          onCreated={(password) => { setCreateOpen(false); void employees.reload(); if (password) setIssued(password); }}
        />
      )}
      {issued && <EmployeePasswordDialog issued={issued} onClose={() => setIssued(null)} />}
    </div>
  );
}
