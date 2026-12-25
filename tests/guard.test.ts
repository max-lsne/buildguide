import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { parseHosts } from "../server/src/config";
import { isLoopbackHost, refusal } from "../server/src/guard";

describe("refusal", () => {
  const local = { peer: "127.0.0.1", host: "localhost:8787" };
  const lan = { peer: "192.168.1.50", host: "192.168.1.20:8787" };

  it("lets this machine in, under each of its names", () => {
    expect(refusal(local, [])).toBeNull();
    expect(refusal({ peer: "::1", host: "[::1]:8787" }, [])).toBeNull();
    expect(refusal({ peer: "::ffff:127.0.0.1", host: "127.0.0.1:8787" }, [])).toBeNull();
    expect(refusal({ ...local, origin: "http://localhost:8787" }, [])).toBeNull();
  });
  it("refuses another machine, even when it claims to be localhost", () => {
    expect(refusal(lan, [])).toMatch(/own machine/);
    expect(refusal({ ...lan, host: "localhost:8787" }, [])).toMatch(/own machine/);
  });
  it("refuses a public name that points at this machine (DNS rebinding)", () => {
    expect(refusal({ peer: "127.0.0.1", host: "evil.example:8787", origin: "http://evil.example:8787" }, [])).toMatch(/own machine/);
  });
  it("refuses a tunnel or proxy on this machine", () => {
    expect(refusal({ ...local, forwarded: true }, [])).toMatch(/own machine/);
  });
  it("opens to other machines only under the listed names", () => {
    expect(refusal(lan, ["192.168.1.20"])).toBeNull();
    expect(refusal({ ...lan, host: "other.example" }, ["192.168.1.20"])).toMatch(/own machine/);
  });
  it("refuses other web sites, also when the host is listed", () => {
    for (const origin of ["https://evil.example", "http://localhost:3000", "null", ""]) {
      expect(refusal({ ...local, origin }, []), origin).toMatch(/other web sites/);
    }
    expect(refusal({ ...lan, origin: "https://evil.example" }, ["192.168.1.20"])).toMatch(/other web sites/);
  });
});

describe("host parsing", () => {
  afterEach(() => vi.restoreAllMocks());

  it("does not take look-alike names for loopback", () => {
    for (const host of ["localhost.evil.example", "127.0.0.1.evil.example", "0.0.0.0", "", undefined]) expect(isLoopbackHost(host), host).toBe(false);
  });
  it("reads the allowed hosts and warns about junk", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(parseHosts(" My-Mac.local, 192.168.1.20:8787 ,, [FE80::1]")).toEqual(["my-mac.local", "192.168.1.20", "[fe80::1]"]);
    expect(parseHosts(undefined)).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
    expect(parseHosts("fe80::1")).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
  });
});

describe("the API", () => {
  let server: http.Server;
  let dataDir: string;
  /** Address the app sees as the caller; a test cannot open a socket from another machine. */
  let peer: string | undefined;

  beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "buildguide-"));
    // Read once, when config.ts loads: canned plans, so no test can reach the Claude API.
    vi.stubEnv("MOCK_CLAUDE", "1");
    vi.stubEnv("BUILDGUIDE_DATA_DIR", dataDir);
    vi.stubEnv("BUILDGUIDE_ALLOWED_HOSTS", "");
    vi.resetModules();
    const { app } = await import("../server/src/app");
    server = http.createServer((req, res) => {
      if (peer) Object.defineProperty(req.socket, "remoteAddress", { value: peer });
      app(req, res);
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  });
  afterEach(() => {
    peer = undefined;
  });
  afterAll(async () => {
    await new Promise((done) => server.close(done));
    vi.unstubAllEnvs();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  function call(method: string, url: string, headers: http.OutgoingHttpHeaders = {}, body?: unknown): Promise<{ status: number; body: string }> {
    const { port } = server.address() as AddressInfo;
    return new Promise((resolve, reject) => {
      const req = http.request({ port, host: "127.0.0.1", method, path: url, agent: false, headers: { "Content-Type": "application/json", ...headers } }, (res) => {
        let text = "";
        res.on("data", (d) => (text += d));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text }));
      });
      req.on("error", reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  }
  const createSample = async () => {
    const res = await call("POST", "/api/projects/sample", {}, { sampleId: "sample-bookcase" });
    expect(res.status).toBe(201);
    return (JSON.parse(res.body) as { id: string }).id;
  };

  it("works from this machine: create, list, chat, delete", async () => {
    const id = await createSample();
    expect((await call("GET", "/api/projects")).body).toContain(id);
    const chat = await call("POST", `/api/projects/${id}/chat`, {}, { messages: [{ role: "user", content: "stop" }] });
    expect(chat.body).toContain("Okay.");
    expect((await call("DELETE", `/api/projects/${id}`)).status).toBe(204);
  });

  const outsiders: [string, () => http.OutgoingHttpHeaders][] = [
    ["another machine", () => ((peer = "192.168.1.50"), {})],
    ["a rebound public name", () => ({ Host: "evil.example" })],
    ["a tunnel", () => ({ "X-Forwarded-For": "203.0.113.9" })],
    ["another web site", () => ({ Origin: "https://evil.example" })],
  ];
  for (const [who, pose] of outsiders) {
    it(`refuses every route to ${who}, and nothing changes`, async () => {
      const id = await createSample();
      const before = (await call("GET", "/api/projects")).body;
      const headers = pose();
      const attempts = [
        await call("GET", "/api/projects", headers),
        await call("POST", "/api/projects", headers, { url: "https://example.com/desk" }),
        await call("POST", "/api/projects/sample", headers, { sampleId: "sample-bookcase" }),
        await call("POST", `/api/projects/${id}/chat`, headers, { messages: [{ role: "user", content: "stop" }] }),
        await call("GET", `/api/projects/${id}`, headers),
        await call("DELETE", `/api/projects/${id}`, headers),
      ];
      expect(attempts.map((a) => a.status)).toEqual([403, 403, 403, 403, 403, 403]);
      peer = undefined;
      expect((await call("GET", "/api/projects")).body).toBe(before);
    });
  }
});
