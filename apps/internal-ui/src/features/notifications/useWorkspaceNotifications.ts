import { useCallback, useMemo, useState } from "react";

import type { RouteKey } from "../../types";
import { fetchNotifications, markAllRead, markRead, type AppNotification, type NotificationFeed } from "./model";
import { useNotificationAlerts } from "./useNotificationAlerts";

export function useWorkspaceNotifications({ openConversation, setRoute }: {
  openConversation: (id: number) => void;
  setRoute: (route: RouteKey) => void;
}) {
  const [feed, setFeed] = useState<NotificationFeed>({ items: [], unreadCount: 0 });
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setFeed(await fetchNotifications());
    } catch {
      /* Keep the last feed when a refresh fails. */
    }
  }, []);

  async function onItemClick(notification: AppNotification) {
    setOpen(false);
    if (notification.unread) {
      await markRead([notification.id]).catch(() => undefined);
      void load();
    }
    const targetRoute = notification.targetRoute === "salesDialogs" || notification.targetRoute === "conversations"
      ? "chat"
      : notification.targetRoute;
    if (targetRoute === "chat" && notification.targetId) {
      openConversation(Number(notification.targetId));
    } else if (targetRoute) {
      setRoute(targetRoute as RouteKey);
    }
  }

  async function onMarkAll() {
    await markAllRead().catch(() => undefined);
    void load();
  }

  const alertItems = useMemo(() => feed.items.filter((item) => item.type !== "MONTHLY_INCOMING_LIMIT"), [feed.items]);
  const alerts = useNotificationAlerts({ items: alertItems, onOpen: (item) => void onItemClick(item) });

  return {
    ...feed,
    open,
    load,
    onItemClick,
    onMarkAll,
    alertHolder: alerts.holder,
    showDrawer: () => { setOpen(true); void load(); },
    closeDrawer: () => setOpen(false),
  };
}
