import type { RequestHandler } from "express";
import net from "node:net";

/** Host name of a `Host` header value, lower-cased and without the port ("" when it is not a valid host). */
export function hostName(host: string | undefined): string {
  try {
    return host?.trim() ? new URL(`http://${host.trim()}`).hostname : "";
  } catch {
    return "";
  }
}

const loopback = new net.BlockList();
loopback.addSubnet("127.0.0.0", 8, "ipv4");
loopback.addAddress("::1", "ipv6");

function isLoopbackAddress(ip: string | undefined): boolean {
  const family = net.isIP(ip ?? "");
  // A BlockList also matches IPv4-mapped IPv6 (::ffff:127.0.0.1), which dual-stack sockets report.
  return family !== 0 && loopback.check(ip!, family === 6 ? "ipv6" : "ipv4");
}

/** True for `localhost`, 127.x.x.x and [::1], with or without a port. */
export function isLoopbackHost(host: string | undefined): boolean {
  const name = hostName(host);
  return name === "localhost" || isLoopbackAddress(name.replace(/^\[|\]$/g, ""));
}

export interface Caller {
  /** Address at the other end of the socket. */
  peer: string | undefined;
  /** `Host` header: the name the caller used to reach the server. */
  host: string | undefined;
  /** `Origin` header: browsers send it on cross-origin fetches and on every POST or DELETE. */
  origin?: string;
  /** The request carries a proxy header, so the peer is a proxy or tunnel, not the caller. */
  forwarded?: boolean;
}

/** Why a request must be refused, or null when it may pass. */
export function refusal(caller: Caller, allowedHosts: readonly string[]): string | null {
  const local = isLoopbackAddress(caller.peer) && isLoopbackHost(caller.host) && !caller.forwarded;
  // Checking the name as well as the address also stops DNS rebinding, where a
  // web page points its own domain at 127.0.0.1 to look same-origin.
  if (!local && !allowedHosts.includes(hostName(caller.host))) {
    return "This server only answers requests from its own machine. To open it to others, set BUILDGUIDE_ALLOWED_HOSTS.";
  }
  if (caller.origin !== undefined) {
    let originHost = "";
    try {
      originHost = new URL(caller.origin).host;
    } catch {
      /* "null" or junk: refused below */
    }
    if (!originHost || originHost !== caller.host?.trim().toLowerCase()) return "Requests from other web sites are not allowed.";
  }
  return null;
}

/** Refuse API calls from other machines (unless their host name is allowed) and from other web sites. */
export function accessGuard(allowedHosts: readonly string[]): RequestHandler {
  return (req, res, next) => {
    const reason = refusal(
      {
        peer: req.socket.remoteAddress,
        host: req.headers.host,
        origin: req.headers.origin,
        forwarded: Boolean(req.headers["x-forwarded-for"] ?? req.headers.forwarded),
      },
      allowedHosts,
    );
    if (reason) return void res.status(403).json({ error: reason });
    next();
  };
}
