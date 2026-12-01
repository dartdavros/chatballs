import { BotIcon } from "./BotIcon";
import { t } from "./i18n";
import { widgetClasses as classes } from "./widgetClasses";
import { HeaderActions } from "./widget-ui/header/HeaderActions";
import type { CallKind, WidgetFeatures } from "./api";

export function ChatHeader({ accent, icon, title, expanded, canExpand, onToggleExpand, onClose, onCall, callDisabled, callFeatures }: { accent: string; icon?: string | null; title: string; expanded: boolean; canExpand: boolean; onToggleExpand: () => void; onClose: () => void; onCall?: (kind: CallKind) => void; callDisabled?: boolean; callFeatures?: WidgetFeatures }) {
  return (
    <div className={classes.header} style={{ "--cb-accent": accent } as React.CSSProperties}>
      {icon !== null && (icon ? <img className={classes.headerIcon} src={icon} alt="" /> : <span className={classes.headerIcon}><BotIcon size={34} /></span>)}
      <div className={classes.headerTitle}>{title}</div>
      <HeaderActions
        expanded={expanded}
        canExpand={canExpand}
        audioDisabled={callDisabled || !onCall || callFeatures?.audioCalls === false}
        videoDisabled={callDisabled || !onCall || callFeatures?.videoCalls === false}
        onAudioCall={() => onCall?.("AUDIO")}
        onVideoCall={() => onCall?.("VIDEO")}
        onToggleExpanded={onToggleExpand}
        onCollapse={onClose}
        labels={{ audioCall: t("call.audio_call"), videoCall: t("chat.video_call"), expand: t("chat.expand_panel"), shrink: t("chat.shrink_panel"), collapse: t("chat.collapse") }}
      />
    </div>
  );
}

