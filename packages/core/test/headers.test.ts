import { describe, expect, test } from "bun:test";
import { securityHeaders } from "../src/headers.ts";

const directive = (headers: Record<string, string>, name: string) =>
  headers["content-security-policy"]
    ?.split("; ")
    .find((part) => part.startsWith(`${name} `))
    ?.slice(name.length + 1);

describe("security headers", () => {
  test("allows only itself without a backend", () => {
    const headers = securityHeaders({});
    expect(directive(headers, "connect-src")).toBe("'self'");
    expect(directive(headers, "frame-ancestors")).toBe("'none'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
  });

  test("adds exactly the configured origins", () => {
    const headers = securityHeaders({
      appwriteEndpoint: "https://fra.cloud.appwrite.io/v1",
      analyticsUrl: "https://betterlytics.io",
    });
    expect(directive(headers, "connect-src")).toBe(
      "'self' https://fra.cloud.appwrite.io https://betterlytics.io",
    );
    expect(directive(headers, "script-src")).toContain("https://betterlytics.io");
    expect(directive(headers, "script-src")).not.toContain("appwrite");
  });

  test("leaves out an address it cannot read", () => {
    const headers = securityHeaders({ appwriteEndpoint: "not an address; default-src *" });
    expect(directive(headers, "connect-src")).toBe("'self'");
  });
});
