import { QRCode } from "antd";

import { t } from "../../i18n";
import { LogoSpinner } from "../../shared/icons";

export function TotpQr({ value }: { value: string }) {
  return (
    <div className="auth-qr-shell">
      {value ? <QRCode type="svg" value={value} size={200} bordered={false} style={{ padding: 0 }}
        color="#1f1f1f" bgColor="#ffffff" aria-label={t("admin.qr_code_setting_up_totp")} />
        : <LogoSpinner size={16} />}
    </div>
  );
}
