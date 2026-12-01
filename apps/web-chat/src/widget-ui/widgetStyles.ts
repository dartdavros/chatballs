import voiceStyles from "./styles/voice-styles.css?raw";
import messageStyles from "./styles/message-styles.css?raw";
import headerStyles from "./styles/header-styles.css?raw";
import composerStyles from "./styles/composer-styles.css?raw";
import headerActions from "./header/header-actions.css?raw";
import composerActions from "./composer/composer-actions.css?raw";

/** Append after the existing base/theme sheets and before organization customCss. */
export const widgetChangesCss = [
  voiceStyles, messageStyles, headerStyles, composerStyles, headerActions, composerActions
].join("\n");
