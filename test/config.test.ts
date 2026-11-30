import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hushscript } from "../src/client";
import { resolveConfig, resolveTokenlessConfig } from "../src/config";
import { ConfigurationError } from "../src/errors";
import { TOKEN, fakeClock, stubFetch } from "./helpers";

const NO_ENV: Record<string, string | undefined> = {};

function failure(run: () => unknown): ConfigurationError {
  try {
    run();
  } catch (error) {
    if (error instanceof ConfigurationError) return error;
    throw error;
  }
  throw new Error("expected a ConfigurationError");
}

describe("construction", () => {
  const saved = process.env["HUSHSCRIPT_TOKEN"];
  beforeEach(() => {
    delete process.env["HUSHSCRIPT_TOKEN"];
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    if (saved !== undefined) process.env["HUSHSCRIPT_TOKEN"] = saved;
    vi.unstubAllGlobals();
  });

  it("refuses construction without a token and says where to get one", () => {
    expect(() => new Hushscript()).toThrow(/HUSHSCRIPT_TOKEN/);
    const error = failure(() => new Hushscript());
    expect(error.code).toBe("config_invalid");
    expect(error.numericCode).toBeNull();
    expect(error.status).toBeNull();
    expect(error.hint).toBe(
      "Set HUSHSCRIPT_TOKEN or pass a token. Create one in the Hushscript app: Account → MCP (app.hushscript.com/account/mcp).",
    );
  });

  it("reads the token from HUSHSCRIPT_TOKEN", () => {
    process.env["HUSHSCRIPT_TOKEN"] = TOKEN;
    expect(() => new Hushscript()).not.toThrow();
  });

  it.each([undefined, null, "", "   ", "\t\n", "\u00a0\u2003"])(
    "refuses a not-set token %j with no environment token, before any request",
    (token) => {
      const f = stubFetch([]);
      const error = failure(() => new Hushscript({ token }));
      expect(error).toMatchObject({ code: "config_invalid", status: null });
      expect(error.hint).toBe(
        "Set HUSHSCRIPT_TOKEN or pass a token. Create one in the Hushscript app: Account → MCP (app.hushscript.com/account/mcp).",
      );
      expect(f.requests).toHaveLength(0);
    },
  );

  it("reads the environment token when the option is undefined", () => {
    expect(
      resolveConfig({ token: undefined }, { env: { HUSHSCRIPT_TOKEN: TOKEN } }).authorization(),
    ).toBe(`Bearer ${TOKEN}`);
  });

  it("trims a pasted token", () => {
    expect(resolveConfig({ token: `  ${TOKEN}\n` }, { env: NO_ENV }).authorization()).toBe(
      `Bearer ${TOKEN}`,
    );
  });

  it.each([42, {}, false])("refuses a non-string token %j before any request", (token) => {
    vi.stubEnv("HUSHSCRIPT_TOKEN", TOKEN);
    const f = stubFetch([]);
    const error = failure(() => new Hushscript({ token: token as unknown as string }));
    expect(error).toBeInstanceOf(ConfigurationError);
    expect(error).toMatchObject({ code: "config_invalid", status: null, hint: null });
    expect(error.message).toBe("token must be a string.");
    expect(f.requests).toHaveLength(0);
  });

  it("prefers the option over the environment", () => {
    const cfg = resolveConfig({ token: TOKEN }, { env: { HUSHSCRIPT_TOKEN: "hsr1:eu:pat.aa.bb" } });
    expect(cfg.authorization()).toBe(`Bearer ${TOKEN}`);
  });

  it("rejects a token that does not start with hsr, without echoing it", () => {
    const f = stubFetch([]);
    const secret = "sk_live_0123456789abcdefghij";
    const error = failure(() => resolveConfig({ token: secret }, { env: NO_ENV }));
    expect(error).toMatchObject({ code: "config_invalid", status: null, hint: null });
    expect(f.requests).toHaveLength(0);
    expect(error.message).toContain("doesn't look like a Hushscript token");
    expect(error.message).not.toContain(secret);
    expect(String(error.hint)).not.toContain(secret);
  });

  it.each([
    ["a line feed", "\n"],
    ["a carriage return", "\r"],
    ["a NUL", "\u0000"],
    ["a space", " "],
    ["a tab", "\t"],
    ["DEL", "\u007f"],
    ["a non-ASCII letter", "é"],
  ])("rejects a token with %s inside, without echoing it", (_label, char) => {
    const secret = `hsr1:eu:pat.00.00${char}zz-secretpart-abcdef`;
    const error = failure(() => resolveConfig({ token: secret }, { env: NO_ENV }));
    expect(error).toBeInstanceOf(ConfigurationError);
    expect(error.code).toBe("config_invalid");
    expect(error.message).not.toContain("secretpart");
    expect(String(error.hint)).not.toContain("secretpart");
    expect(JSON.stringify(error.details)).not.toContain("secretpart");
    expect(() => new Hushscript({ token: secret })).toThrow(ConfigurationError);
  });

  it("checks only the prefix of the token", () => {
    expect(() => resolveConfig({ token: "hsr9:moon:whatever" }, { env: NO_ENV })).not.toThrow();
  });

  it("never prints the token", () => {
    const hs = new Hushscript({ token: TOKEN });
    const everything = String(hs) + JSON.stringify(hs) + inspect(hs, { depth: 10 });
    expect(everything).not.toContain(TOKEN.slice(12));
    expect(everything).toContain("hsr…[redacted]");
    const cfg = resolveConfig({ token: TOKEN }, { env: NO_ENV });
    const printed = String(cfg) + JSON.stringify(cfg) + inspect(cfg, { depth: 10 });
    expect(printed).not.toContain(TOKEN.slice(12));
    expect(Object.values(cfg).join()).not.toContain(TOKEN.slice(12));
  });
});

describe("baseUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("defaults to the production host and strips a trailing slash", () => {
    expect(resolveConfig({ token: TOKEN }, { env: NO_ENV }).baseUrl).toBe(
      "https://api.hushscript.com",
    );
    expect(
      resolveConfig({ token: TOKEN, baseUrl: "https://example.org/" }, { env: NO_ENV }).baseUrl,
    ).toBe("https://example.org");
  });

  it("refuses a very long run of trailing slashes quickly, and strips none past the first", () => {
    const run = "/".repeat(200_000);
    const started = performance.now();
    const error = failure(() =>
      resolveConfig({ token: TOKEN, baseUrl: `https://example.org${run}` }, { env: NO_ENV }),
    );
    expect(error.message).toBe("baseUrl must not have a path, query or fragment.");
    expect(
      resolveConfig({ token: TOKEN, baseUrl: `http://127.0.0.1:4010/` }, { env: NO_ENV }).baseUrl,
    ).toBe("http://127.0.0.1:4010");
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("reads HUSHSCRIPT_BASE_URL and lets the option win", () => {
    const env = { HUSHSCRIPT_BASE_URL: "https://env.example.org" };
    expect(resolveConfig({ token: TOKEN }, { env }).baseUrl).toBe("https://env.example.org");
    expect(
      resolveConfig({ token: TOKEN, baseUrl: "https://opt.example.org" }, { env }).baseUrl,
    ).toBe("https://opt.example.org");
  });

  it.each(["http://localhost:4010", "http://127.0.0.1:4010", "http://[::1]:4010"])(
    "allows plain http to the loopback host %s",
    (baseUrl) => {
      expect(resolveConfig({ token: TOKEN, baseUrl }, { env: NO_ENV }).baseUrl).toBe(baseUrl);
    },
  );

  it.each([
    "http://api.hushscript.com",
    "http://localhost.evil.example",
    "ftp://example.org",
    "not a url",
    "api.hushscript.com",
    "https://api.hushscript.com/v1",
    "https://api.hushscript.com/?region=us",
    "https://api.hushscript.com/#top",
  ])("rejects %s", (baseUrl) => {
    const f = stubFetch([]);
    for (const run of [
      () => new Hushscript({ token: TOKEN, baseUrl }),
      () => resolveConfig({ token: TOKEN }, { env: { HUSHSCRIPT_BASE_URL: baseUrl } }),
      () => {
        vi.stubEnv("HUSHSCRIPT_BASE_URL", baseUrl);
        return new Hushscript({ token: TOKEN });
      },
    ]) {
      const error = failure(run);
      expect(error).toMatchObject({ code: "config_invalid", status: null, hint: null });
      expect(error.message).toMatch(/baseUrl/);
    }
    expect(f.requests).toHaveLength(0);
  });
});

const BLANKS: [string, string | null | undefined][] = [
  ["undefined", undefined],
  ["null", null],
  ["an empty string", ""],
  ["spaces", "   "],
  ["a tab and a line feed", "\t\n"],
  ["Unicode whitespace", "\u00a0\u2003\u3000"],
];
const ENV_TOKEN = "hsr1:eu:pat.env.env";
const MISSING_TOKEN_HINT =
  "Set HUSHSCRIPT_TOKEN or pass a token. Create one in the Hushscript app: Account → MCP (app.hushscript.com/account/mcp).";

describe("a blank option or environment value means not set", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe.each(BLANKS)("token option %s", (_label, blank) => {
    it("falls back to the environment token", () => {
      const cfg = resolveConfig({ token: blank }, { env: { HUSHSCRIPT_TOKEN: ENV_TOKEN } });
      expect(cfg.authorization()).toBe(`Bearer ${ENV_TOKEN}`);
    });

    it.each(BLANKS)("with the environment token %s raises the missing-token error", (_l, env) => {
      const error = failure(() =>
        resolveConfig({ token: blank }, { env: { HUSHSCRIPT_TOKEN: env ?? undefined } }),
      );
      expect(error).toMatchObject({ code: "config_invalid", status: null, numericCode: null });
      expect(error.message).toBe("No Hushscript token: set HUSHSCRIPT_TOKEN or pass a token.");
      expect(error.hint).toBe(MISSING_TOKEN_HINT);
    });
  });

  it.each(BLANKS)("a set token option beats an environment token that is %s", (_label, env) => {
    const cfg = resolveConfig({ token: TOKEN }, { env: { HUSHSCRIPT_TOKEN: env ?? undefined } });
    expect(cfg.authorization()).toBe(`Bearer ${TOKEN}`);
  });

  it("a blank option does not hide a bad environment token", () => {
    const error = failure(() =>
      resolveConfig({ token: "" }, { env: { HUSHSCRIPT_TOKEN: "sk_live_notahushscripttoken" } }),
    );
    expect(error.message).toBe("This doesn't look like a Hushscript token.");
  });

  describe.each(BLANKS)("baseUrl option %s", (_label, blank) => {
    it("falls back to the environment base URL", () => {
      const env = { HUSHSCRIPT_BASE_URL: "https://env.example.org/" };
      expect(resolveConfig({ token: TOKEN, baseUrl: blank }, { env }).baseUrl).toBe(
        "https://env.example.org",
      );
    });

    it.each(BLANKS)("with the environment base URL %s uses the default host", (_l, env) => {
      const cfg = resolveConfig(
        { token: TOKEN, baseUrl: blank },
        { env: { HUSHSCRIPT_BASE_URL: env ?? undefined } },
      );
      expect(cfg.baseUrl).toBe("https://api.hushscript.com");
    });
  });

  it.each(BLANKS)("a set baseUrl option beats an environment base URL that is %s", (_l, env) => {
    const cfg = resolveConfig(
      { token: TOKEN, baseUrl: "https://opt.example.org" },
      { env: { HUSHSCRIPT_BASE_URL: env ?? undefined } },
    );
    expect(cfg.baseUrl).toBe("https://opt.example.org");
  });

  it("a blank baseUrl does not hide a bad environment base URL", () => {
    const error = failure(() =>
      resolveConfig(
        { token: TOKEN, baseUrl: "" },
        { env: { HUSHSCRIPT_BASE_URL: "ftp://x.example" } },
      ),
    );
    expect(error.message).toBe(
      "baseUrl must be https://, or http:// to localhost, 127.0.0.1 or [::1].",
    );
  });

  describe.each(BLANKS)("logLevel option %s", (_label, blank) => {
    it("falls back to the environment log level", () => {
      const cfg = resolveConfig(
        { token: TOKEN, logLevel: blank as never },
        { env: { HUSHSCRIPT_LOG: "debug" } },
      );
      expect(cfg.logLevel).toBe("debug");
      expect(cfg.logger.enabled).toBe(true);
    });

    it.each(BLANKS)("with the environment log level %s is off", (_l, env) => {
      const cfg = resolveConfig(
        { token: TOKEN, logLevel: blank as never },
        { env: { HUSHSCRIPT_LOG: env ?? undefined } },
      );
      expect(cfg.logLevel).toBe("off");
      expect(cfg.logger.enabled).toBe(false);
    });
  });

  it.each(BLANKS)("an explicit logLevel beats an environment log level that is %s", (_l, env) => {
    const cfg = resolveConfig(
      { token: TOKEN, logLevel: "debug" },
      { env: { HUSHSCRIPT_LOG: env ?? undefined } },
    );
    expect(cfg.logLevel).toBe("debug");
  });

  it("a blank logLevel does not hide a bad environment log level", () => {
    const error = failure(() =>
      resolveConfig({ token: TOKEN, logLevel: "" as never }, { env: { HUSHSCRIPT_LOG: "trace" } }),
    );
    expect(error.message).toBe('The log level must be "off" or "debug".');
  });

  it("keeps rejecting a non-blank invalid value", () => {
    expect(
      failure(() => resolveConfig({ token: TOKEN, baseUrl: " x " }, { env: NO_ENV })).message,
    ).toBe("baseUrl is not a valid URL.");
    expect(
      failure(() => resolveConfig({ token: TOKEN, logLevel: "x" as never }, { env: NO_ENV }))
        .message,
    ).toBe('The log level must be "off" or "debug".');
  });

  it("the tokenless config follows the same rule for baseUrl", () => {
    expect(
      resolveTokenlessConfig({ baseUrl: "  " }, { env: { HUSHSCRIPT_BASE_URL: "" } }).baseUrl,
    ).toBe("https://api.hushscript.com");
    expect(
      resolveTokenlessConfig(
        { baseUrl: null },
        { env: { HUSHSCRIPT_BASE_URL: "https://e.example.org" } },
      ).baseUrl,
    ).toBe("https://e.example.org");
  });

  it("the client reads blank process.env values as not set", () => {
    vi.stubEnv("HUSHSCRIPT_TOKEN", TOKEN);
    vi.stubEnv("HUSHSCRIPT_BASE_URL", "   ");
    vi.stubEnv("HUSHSCRIPT_LOG", "");
    const hs = new Hushscript({ token: "", baseUrl: "" });
    expect(hs.toJSON()).toEqual({ token: "hsr…[redacted]", baseUrl: "https://api.hushscript.com" });
  });
});

describe("limits", () => {
  it("defaults to 60 s per request and 3 retries", () => {
    const cfg = resolveConfig({ token: TOKEN }, { env: NO_ENV });
    expect(cfg.timeoutMs).toBe(60_000);
    expect(cfg.maxRetries).toBe(3);
  });

  it("takes timeout in seconds and maxRetries as given", () => {
    const cfg = resolveConfig({ token: TOKEN, timeout: 2.5, maxRetries: 0 }, { env: NO_ENV });
    expect(cfg.timeoutMs).toBe(2500);
    expect(cfg.maxRetries).toBe(0);
  });

  it("accepts a timeout of up to 3600 s and rejects more", () => {
    expect(resolveConfig({ token: TOKEN, timeout: 3600 }, { env: NO_ENV }).timeoutMs).toBe(
      3_600_000,
    );
    expect(() => resolveConfig({ token: TOKEN, timeout: 3600.5 }, { env: NO_ENV })).toThrow(
      /at most 3600/,
    );
    // setTimeout overflows above 2^31 ms and would fire at once.
    expect(() => resolveConfig({ token: TOKEN, timeout: 2_200_000 }, { env: NO_ENV })).toThrow(
      ConfigurationError,
    );
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("rejects timeout %s", (timeout) => {
    expect(() => resolveConfig({ token: TOKEN, timeout }, { env: NO_ENV })).toThrow(/timeout/);
  });

  it.each([-1, 1.5, Number.NaN])("rejects maxRetries %s", (maxRetries) => {
    expect(() => resolveConfig({ token: TOKEN, maxRetries }, { env: NO_ENV })).toThrow(
      /maxRetries/,
    );
  });
});

describe("logging and clock", () => {
  it("is off by default, switched on by HUSHSCRIPT_LOG or logLevel", () => {
    expect(resolveConfig({ token: TOKEN }, { env: NO_ENV }).logLevel).toBe("off");
    expect(resolveConfig({ token: TOKEN }, { env: { HUSHSCRIPT_LOG: "debug" } }).logLevel).toBe(
      "debug",
    );
    expect(
      resolveConfig({ token: TOKEN, logLevel: "off" }, { env: { HUSHSCRIPT_LOG: "debug" } })
        .logLevel,
    ).toBe("off");
  });

  it("checks a replacement token like the first one, and keeps the old one when it is refused", () => {
    const cfg = resolveConfig({ token: TOKEN }, { env: NO_ENV });
    for (const bad of ["", "   ", "not-a-token", "hsr1:eu:has space"]) {
      expect(() => {
        cfg.setToken(bad);
      }).toThrow(ConfigurationError);
    }
    expect(cfg.authorization()).toBe(`Bearer ${TOKEN}`);
    cfg.setToken(`  ${TOKEN}x\n`);
    expect(cfg.authorization()).toBe(`Bearer ${TOKEN}x`);
  });

  it("lets every explicitly passed option beat its environment variable", () => {
    const env = {
      HUSHSCRIPT_TOKEN: "hsr1:eu:pat.env.env",
      HUSHSCRIPT_BASE_URL: "https://env.example.com",
      HUSHSCRIPT_LOG: "debug",
    };
    const cfg = resolveConfig(
      { token: TOKEN, baseUrl: "http://127.0.0.1:4010", logLevel: "off" },
      { env },
    );
    expect(cfg.authorization()).toBe(`Bearer ${TOKEN}`);
    expect(cfg.baseUrl).toBe("http://127.0.0.1:4010");
    expect(cfg.logLevel).toBe("off");
    expect(cfg.logger.enabled).toBe(false);
  });

  it("rejects an unknown log level", () => {
    expect(() => resolveConfig({ token: TOKEN }, { env: { HUSHSCRIPT_LOG: "trace" } })).toThrow(
      /log level/i,
    );
  });

  it("uses the injected clock", () => {
    const clock = fakeClock();
    expect(resolveConfig({ token: TOKEN, clock }, { env: NO_ENV }).clock).toBe(clock);
  });
});

describe("browser guard", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("refuses to run where window and document both exist", () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("document", {});
    const error = failure(() => new Hushscript({ token: TOKEN }));
    expect(error.message).toMatch(/browser/i);
  });

  it("allows it with dangerouslyAllowBrowser", () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("document", {});
    expect(() => new Hushscript({ token: TOKEN, dangerouslyAllowBrowser: true })).not.toThrow();
  });

  it("does not mistake a lone window for a browser", () => {
    vi.stubGlobal("window", {});
    expect(() => new Hushscript({ token: TOKEN })).not.toThrow();
  });
});

describe("identification", () => {
  it("sends hushscript-typescript/<version> <runtime>/<version>", () => {
    const cfg = resolveConfig({ token: TOKEN }, { env: NO_ENV });
    expect(cfg.userAgent).toMatch(/^hushscript-typescript\/\d+\.\d+\.\d+ (node|bun|deno)\/\d/);
  });
});
