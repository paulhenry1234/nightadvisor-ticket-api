import { Link } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import React from "react";
import { Platform } from "react-native";

type ExternalLinkProps = Omit<React.ComponentProps<typeof Link>, "href"> & {
  href: string;
};

export function ExternalLink({ href, ...rest }: ExternalLinkProps) {
  const sanitizedHref = href as any;
  return (
    <Link
      target="_blank"
      {...rest}
      href={sanitizedHref}
      onPress={(e) => {
        if (Platform.OS !== "web") {
          e.preventDefault();
          WebBrowser.openBrowserAsync(href);
        }
      }}
    />
  );
}
