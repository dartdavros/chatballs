import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";

const Dock = createContext<HTMLDivElement | null>(null);
const Register = createContext<((node: HTMLDivElement | null) => void) | undefined>(undefined);

export function QueueDockProvider({ children }: { children: ReactNode }) {
  const [dock, register] = useState<HTMLDivElement | null>(null);
  return <Register.Provider value={register}><Dock.Provider value={dock}>{children}</Dock.Provider></Register.Provider>;
}

export function QueueDock() {
  const register = useContext(Register);
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (!node || !register) return;
    register(node);
    const userbar = node.closest(".hub-shell")?.querySelector(".hub-sidebar .profile-link");
    const sync = () => {
      const height = userbar?.getBoundingClientRect().height;
      if (height) node.style.setProperty("--sidebar-userbar-height", `${height}px`);
      else node.style.removeProperty("--sidebar-userbar-height");
    };
    sync();
    const observer = new ResizeObserver(sync);
    if (userbar) observer.observe(userbar, { box: "border-box" });
    return () => { observer.disconnect(); register(null); };
  }, [node, register]);
  return <div ref={setNode} />;
}

export const useQueueDock = () => useContext(Dock);
