import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Icon } from "./icons";
import "./panel-icon-button.css";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: Parameters<typeof Icon>[0]["name"];
  label: string;
  tip?: string;
};

export const PanelIconButton = forwardRef<HTMLButtonElement, Props>(function PanelIconButton(
  { icon, label, tip = label, className = "", ...props }, ref,
) {
  return <button ref={ref} type="button" className={`row-menu-button panel-icon-button ${className}`}
    aria-label={label} data-tip={tip} {...props}><Icon name={icon} size={15} /></button>;
});
