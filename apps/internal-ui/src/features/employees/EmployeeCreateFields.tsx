import type { ReactNode } from "react";

export function CreateStep({ children, number, title }: { children: ReactNode; number: string; title: string }) {
  return <section className="employee-create-step"><h3><i>{number}</i>{title}</h3>{children}</section>;
}

export function CreateField({ className = "", label, mono = false, type, required, onChange, placeholder, value }: {
  className?: string;
  label: string;
  mono?: boolean;
  type?: "email" | "tel";
  required?: boolean;
  onChange: (value: string) => void;
  placeholder: string;
  value: string;
}) {
  return (
    <label className={`employee-create-field ${className}`}>
      <span>{label}</span>
      <input type={type} required={required} className={mono ? "mono" : ""} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}
