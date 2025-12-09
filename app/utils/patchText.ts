import React, { type ReactNode } from "react";
import { Alert, Text as RNText } from "react-native";
import {
  getRuntimeLanguage,
  translateLiteral,
  type SupportedLanguage,
} from "../../constants/translations";

const originalCreateElement = React.createElement;

function translateNode(
  node: ReactNode,
  lang: SupportedLanguage
): ReactNode {
  if (typeof node === "string") {
    return translateLiteral(node, lang);
  }
  if (Array.isArray(node)) {
    return node.map((child) => translateNode(child, lang));
  }
  return node;
}

if (!(React as any).__NA_TEXT_PATCHED__) {
  (React as any).__NA_TEXT_PATCHED__ = true;

  const patchedCreateElement = (
    ...args: Parameters<typeof React.createElement>
  ): ReturnType<typeof React.createElement> => {
    const [component, props, ...children] = args;
    if (component === RNText && children.length) {
      const lang = getRuntimeLanguage();
      if (lang !== "en") {
        const nextChildren = children.map((child) =>
          translateNode(child, lang)
        );
        return originalCreateElement(component, props, ...nextChildren);
      }
    }
    return originalCreateElement(component, props, ...children);
  };

  React.createElement = patchedCreateElement as typeof React.createElement;
}

if (!(Alert as any).__NA_ALERT_PATCHED__) {
  (Alert as any).__NA_ALERT_PATCHED__ = true;
  const originalAlert = Alert.alert;
  const patchedAlert: typeof Alert.alert = (
    title,
    message?,
    buttons?,
    options?
  ) => {
    const lang = getRuntimeLanguage();
    const localizedTitle =
      typeof title === "string" ? translateLiteral(title, lang) : title;
    const localizedMessage =
      typeof message === "string" ? translateLiteral(message, lang) : message;
    const localizedButtons = Array.isArray(buttons)
      ? buttons.map((btn) =>
          typeof btn?.text === "string"
            ? { ...btn, text: translateLiteral(btn.text, lang) }
            : btn
        )
      : buttons;
    return originalAlert(
      localizedTitle,
      localizedMessage,
      localizedButtons,
      options
    );
  };
  Alert.alert = patchedAlert;
}
