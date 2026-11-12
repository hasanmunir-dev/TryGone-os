import type { ReactNode } from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "react-email";

// Brand palette (matches the website and app). Email clients need inline
// hex values, not CSS variables.
export const brand = {
  forest: "#315b45",
  forestDeep: "#22412f",
  sage: "#9bae91",
  sageSoft: "#e3e9dc",
  ivory: "#f7f5ef",
  paper: "#fffefa",
  clay: "#c47759",
  clayInk: "#9e5539",
  ink: "#252923",
  muted: "#5f645a",
  line: "#dedcd4",
};

const fontStack = "'DM Sans', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const serifStack = "'DM Serif Display', Georgia, 'Times New Roman', serif";

export function EmailLayout({
  preview,
  children,
  footer,
}: {
  preview: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: brand.ivory, margin: 0, padding: "32px 0", fontFamily: fontStack }}>
        <Container style={{ maxWidth: 560, margin: "0 auto", padding: "0 16px" }}>
          <Text
            style={{
              fontFamily: serifStack,
              fontSize: 24,
              color: brand.forest,
              margin: "0 0 20px",
              letterSpacing: "-0.01em",
            }}
          >
            TryGone
          </Text>
          <Section
            style={{
              backgroundColor: brand.paper,
              border: `1px solid ${brand.line}`,
              borderRadius: 8,
              padding: "32px 32px 28px",
            }}
          >
            {children}
          </Section>
          <Section style={{ padding: "20px 4px 0" }}>
            {footer}
            <Text style={{ fontSize: 12, lineHeight: "18px", color: brand.muted, margin: 0 }}>
              TryGone · Sent by TryGone OS
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

export function EmailHeading({ children }: { children: ReactNode }) {
  return (
    <Heading
      as="h1"
      style={{
        fontFamily: serifStack,
        fontWeight: 400,
        fontSize: 26,
        lineHeight: "32px",
        color: brand.ink,
        margin: "0 0 16px",
      }}
    >
      {children}
    </Heading>
  );
}

export function EmailText({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return (
    <Text style={{ fontSize: 15, lineHeight: "24px", color: muted ? brand.muted : brand.ink, margin: "0 0 16px" }}>
      {children}
    </Text>
  );
}

export function EmailButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Section style={{ margin: "8px 0 20px" }}>
      <Button
        href={href}
        style={{
          backgroundColor: brand.forest,
          color: brand.paper,
          borderRadius: 6,
          fontSize: 15,
          fontWeight: 600,
          padding: "12px 20px",
          textDecoration: "none",
        }}
      >
        {children}
      </Button>
    </Section>
  );
}

export function EmailDivider() {
  return <Hr style={{ borderColor: brand.line, margin: "20px 0" }} />;
}

/** Footer for optional (non-essential) email: links to notification preferences. */
export function PreferencesFooter({ appUrl }: { appUrl: string }) {
  return (
    <Text style={{ fontSize: 12, lineHeight: "18px", color: brand.muted, margin: "0 0 6px" }}>
      You can change which emails you receive in your{" "}
      <Link href={`${appUrl}/account/notifications`} style={{ color: brand.clayInk }}>
        notification settings
      </Link>
      .
    </Text>
  );
}
