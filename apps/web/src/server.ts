import { randomUUID, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { runAgent, type Turn } from "@platform/agent-core";
import { PROVIDER_NAMES, createProvider as defaultCreateProvider, isProviderName } from "@platform/llm";
import type { LLMProvider, ProviderName } from "@platform/llm";
import type { Event } from "@platform/protocol";
import { CheckpointJournal, SessionStore } from "@platform/storage";
import { z } from "zod";
import { listChangedFiles, readOriginalText } from "./changes.js";
import { FileError, MAX_EDITABLE_BYTES, listDirectory, readTextFile, saveTextFile } from "./files.js";
import { renderPage } from "./page.js";
import { findMonacoRoot, readStaticFile } from "./static.js";

const MAX_BODY_BYTES = 100_000;
const MAX_SAVE_BODY_BYTES = 12 * MAX_EDITABLE_BYTES + 8000;

const SECURITY_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

// The editor loads its own scripts, styles, fonts and workers from this server only.
const PAGE_CSP = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data:",
  "worker-src blob:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

/** Editor files are served from /s/<token>/monaco/..., so the token travels in the path. */
const EDITOR_ROUTE = /^\/s\/([^/]+)\/monaco\/(.*)$/;

const Id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const RunBody = z.object({
  task: z.string().trim().min(1).max(4000),
  provider: z.string().optional(),
  parentId: Id.optional(),
});
const ApproveBody = z.object({ requestId: z.string().min(1), allow: z.boolean() });
const UndoBody = z.object({ sessionId: Id });
const SaveBody = z.object({
  path: z.string().min(1).max(1000),
  content: z.string(),
  expected: z.string().nullable().optional(),
});
const RevertBody = z.object({ sessionId: Id.optional(), path: z.string().min(1).max(1000) });

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

interface PendingApproval {
  requestId: string;
  resolve: (allow: boolean) => void;
}

interface ActiveSession {
  id: string;
  events: Event[];
  listeners: Set<ServerResponse>;
  controller: AbortController;
  finished: boolean;
  pending?: PendingApproval;
  done?: Promise<void>;
}

export interface WebServerOptions {
  token: string;
  workspace: string;
  dataDir: string;
  defaultProvider?: ProviderName;
  shell?: "off" | "ask" | "docker";
  createProvider?: (name: ProviderName) => LLMProvider;
  /** Folder holding the editor's browser build. Found automatically when left out. */
  monacoRoot?: string;
}

export interface WebServer {
  /** Start listening on 127.0.0.1. Use port 0 to pick a free port. Returns the port. */
  start(port: number): Promise<number>;
  close(): Promise<void>;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function firstHeader(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function tokenMatches(given: string | null | undefined, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Only accept requests addressed to the loopback host, which blocks DNS rebinding. */
function hostAllowed(req: IncomingMessage): boolean {
  const hostname = (req.headers.host ?? "").split(":")[0];
  return hostname === "127.0.0.1" || hostname === "localhost";
}

/** Browsers add an Origin header to cross-site requests. Refuse any that is not this server. */
function checkOrigin(req: IncomingMessage): void {
  const origin = firstHeader(req.headers.origin);
  if (origin !== undefined && origin !== `http://${req.headers.host}`) {
    throw new HttpError(403, "Forbidden origin");
  }
}

async function readJson(req: IncomingMessage, limit: number = MAX_BODY_BYTES): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = chunk as Buffer;
    size += buffer.length;
    if (size > limit) throw new HttpError(413, "Request body too large");
    chunks.push(buffer);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Body must be valid JSON");
  }
}

function parseBody<S extends z.ZodTypeAny>(schema: S, value: unknown): z.infer<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new HttpError(400, `Invalid request: ${parsed.error.issues.map((i) => i.message).join("; ")}`);
  }
  return parsed.data;
}

export function createWebServer(options: WebServerOptions): WebServer {
  const store = new SessionStore(options.dataDir);
  const journal = new CheckpointJournal(options.dataDir);
  const createProvider = options.createProvider ?? defaultCreateProvider;
  const defaultProvider = options.defaultProvider ?? "demo";
  let monacoRoot = options.monacoRoot;
  let current: ActiveSession | undefined;

  let changing = false;
  async function saved(id: string) {
    if (current?.id === id) return current.events;
    try {
      return await store.scopedEvents(id, options.workspace);
    } catch {
      throw new HttpError(404, "Unknown session in this workspace");
    }
  }
  async function selected(url: URL) {
    const id = url.searchParams.get("sessionId");
    if (!id) return current?.id;
    await saved(id);
    return id;
  }

  async function runSession(
    session: ActiveSession,
    task: string,
    provider: LLMProvider,
    providerName: ProviderName,
    history: Turn[],
    parentId?: string,
  ): Promise<void> {
    try {
      await runAgent(task, {
        provider,
        providerName,
        history,
        parentId,
        shell: options.shell ?? "off",
        workspace: options.workspace,
        sessionId: session.id,
        signal: session.controller.signal,
        requestApproval: (request) =>
          new Promise<boolean>((resolve) => {
            const signal = session.controller.signal;
            if (signal.aborted) {
              resolve(false);
              return;
            }
            const cancel = () => settle(false);
            const settle = (allow: boolean): void => {
              signal.removeEventListener("abort", cancel);
              if (session.pending?.requestId === request.requestId) session.pending = undefined;
              resolve(allow);
            };
            session.pending = { requestId: request.requestId, resolve: settle };
            signal.addEventListener("abort", cancel, { once: true });
          }),
        onBeforeWrite: (file, next) => journal.recordFile(session.id, file, next),
        onEvent: (event) => {
          session.events.push(event);
          const line = `data: ${JSON.stringify(event)}\n\n`;
          for (const listener of session.listeners) listener.write(line);
          store.append(event).catch(() => console.error("Could not save session", session.id));
        },
      });
    } catch {
      // The failure was already reported to the browser as a session.failed event.
    } finally {
      session.finished = true;
      session.pending = undefined;
      await store.flush().catch(() => undefined);
      for (const listener of session.listeners) listener.end();
      session.listeners.clear();
    }
  }

  async function startRun(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (current && !current.finished) throw new HttpError(409, "A run is already in progress");
    const body = parseBody(RunBody, await readJson(req));

    const providerName = body.provider ?? defaultProvider;
    if (!isProviderName(providerName)) throw new HttpError(400, `Unknown provider: ${providerName}`);
    let history: Turn[] = [];
    if (body.parentId) {
      await store.flush();
      try {
        history = await store.history(body.parentId, options.workspace, providerName);
      } catch {
        throw new HttpError(
          400,
          "Continue a completed session from this workspace with its original provider.",
        );
      }
    }
    let provider: LLMProvider;
    try {
      provider = createProvider(providerName);
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : String(error));
    }

    for (const listener of current?.listeners ?? []) listener.end();
    current?.listeners.clear();

    const session: ActiveSession = {
      id: randomUUID(),
      events: [],
      listeners: new Set(),
      controller: new AbortController(),
      finished: false,
    };
    current = session;
    session.done = runSession(session, body.task, provider, providerName, history, body.parentId);
    sendJson(res, 202, { sessionId: session.id });
  }

  function openEventStream(req: IncomingMessage, res: ServerResponse): void {
    const session = current;
    if (!session) throw new HttpError(404, "No session yet");
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      "Content-Type": "text/event-stream; charset=utf-8",
      Connection: "keep-alive",
    });
    res.write(": connected\n\n");
    for (const event of session.events) res.write(`data: ${JSON.stringify(event)}\n\n`);
    if (session.finished) {
      res.end();
      return;
    }
    session.listeners.add(res);
    req.on("close", () => session.listeners.delete(res));
  }

  async function answerApproval(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = parseBody(ApproveBody, await readJson(req));
    const pending = current?.pending;
    if (!pending || pending.requestId !== body.requestId) {
      throw new HttpError(409, "No matching approval is pending");
    }
    pending.resolve(body.allow);
    sendJson(res, 200, { ok: true });
  }

  async function undo(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = parseBody(UndoBody, await readJson(req));
    if (current && !current.finished) {
      throw new HttpError(409, "Wait for the run to finish before undoing");
    }
    await saved(body.sessionId);
    let restored: string[];
    try {
      restored = await journal.undoSession(body.sessionId, options.workspace);
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : String(error));
    }
    sendJson(res, 200, { restored });
  }

  async function saveFile(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = parseBody(SaveBody, await readJson(req, MAX_SAVE_BODY_BYTES));
    if (current && !current.finished) {
      throw new HttpError(409, "Wait for the agent to finish before saving");
    }
    sendJson(res, 200, await saveTextFile(options.workspace, body.path, body.content, body.expected));
  }

  async function revertChange(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = parseBody(RevertBody, await readJson(req));
    const id = body.sessionId ?? current?.id;
    if (!id) throw new HttpError(404, "No session yet");
    await saved(id);
    if (current && !current.finished)
      throw new HttpError(409, "Wait for the agent to finish before reverting");
    try {
      await journal.revertFile(id, options.workspace, body.path);
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : String(error));
    }
    sendJson(res, 200, { ok: true });
  }

  async function serveEditorFile(
    req: IncomingMessage,
    res: ServerResponse,
    givenToken: string,
    relative: string,
  ): Promise<void> {
    if (!tokenMatches(givenToken, options.token)) throw new HttpError(401, "Missing or wrong token.");
    if ((req.method ?? "GET") !== "GET") throw new HttpError(405, "Method not allowed");

    let root = monacoRoot;
    if (!root) {
      try {
        root = await findMonacoRoot();
      } catch (error) {
        throw new HttpError(500, error instanceof Error ? error.message : String(error));
      }
      monacoRoot = root;
    }

    const file = await readStaticFile(root, relative);
    if (!file) throw new HttpError(404, "Not found");
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      "Cache-Control": "private, max-age=3600",
      "Content-Type": file.contentType,
      "Content-Length": file.body.length,
    });
    res.end(file.body);
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!hostAllowed(req)) throw new HttpError(403, "Forbidden host");

    const url = new URL(req.url ?? "/", "http://localhost");

    const editorMatch = EDITOR_ROUTE.exec(url.pathname);
    if (editorMatch) {
      await serveEditorFile(req, res, editorMatch[1] ?? "", editorMatch[2] ?? "");
      return;
    }

    const given = url.searchParams.get("token") ?? firstHeader(req.headers["x-agent-token"]);
    if (!tokenMatches(given, options.token)) {
      throw new HttpError(401, "Missing or wrong token. Open the URL printed in the terminal.");
    }

    const method = req.method ?? "GET";
    if (method === "POST") checkOrigin(req);

    const mutex =
      method === "POST" && ["/api/run", "/api/undo", "/api/revert", "/api/save"].includes(url.pathname);
    if (mutex && changing) throw new HttpError(409, "Another workspace operation is in progress");
    if (mutex) changing = true;
    try {
      await route(req, res, method, url);
    } finally {
      if (mutex) changing = false;
    }
  }

  async function route(req: IncomingMessage, res: ServerResponse, method: string, url: URL) {
    switch (`${method} ${url.pathname}`) {
      case "GET /":
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": PAGE_CSP,
        });
        res.end(renderPage());
        return;
      case "GET /api/state":
        sendJson(res, 200, {
          workspace: options.workspace,
          providers: PROVIDER_NAMES,
          shell: options.shell ?? "off",
          defaultProvider,
          sessionId: current?.id,
          running: current ? !current.finished : false,
        });
        return;
      case "GET /api/sessions":
        sendJson(res, 200, { sessions: await store.listSessions(options.workspace) });
        return;
      case "GET /api/session": {
        const id = url.searchParams.get("sessionId") ?? current?.id;
        if (!id) throw new HttpError(404, "No session yet");
        sendJson(res, 200, { events: await saved(id), running: current?.id === id && !current.finished });
        return;
      }
      case "GET /api/tree":
        sendJson(res, 200, {
          entries: await listDirectory(options.workspace, url.searchParams.get("path") ?? ""),
        });
        return;
      case "GET /api/file":
        sendJson(res, 200, await readTextFile(options.workspace, url.searchParams.get("path") ?? ""));
        return;
      case "GET /api/changes": {
        const id = await selected(url);
        sendJson(res, 200, { files: id ? await listChangedFiles(journal, id, options.workspace) : [] });
        return;
      }
      case "GET /api/original": {
        const id = await selected(url);
        if (!id) throw new HttpError(404, "No session yet");
        sendJson(
          res,
          200,
          await readOriginalText(journal, id, options.workspace, url.searchParams.get("path") ?? ""),
        );
        return;
      }
      case "GET /api/events":
        if (url.searchParams.has("sessionId") && url.searchParams.get("sessionId") !== current?.id) {
          throw new HttpError(409, "A different session is active");
        }
        openEventStream(req, res);
        return;
      case "POST /api/run":
        await startRun(req, res);
        return;
      case "POST /api/approve":
        await answerApproval(req, res);
        return;
      case "POST /api/cancel":
        if (url.searchParams.has("sessionId") && url.searchParams.get("sessionId") !== current?.id) {
          throw new HttpError(409, "A different session is active");
        }
        current?.controller.abort();
        sendJson(res, 200, { ok: true });
        return;
      case "POST /api/undo":
        await undo(req, res);
        return;
      case "POST /api/save":
        await saveFile(req, res);
        return;
      case "POST /api/revert":
        await revertChange(req, res);
        return;
      default:
        throw new HttpError(404, "Not found");
    }
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      if (res.headersSent) {
        res.end();
        return;
      }
      if (error instanceof HttpError || error instanceof FileError) {
        sendJson(res, error.status, { error: error.message });
      } else {
        console.error(error);
        sendJson(res, 500, { error: "Internal server error" });
      }
    });
  });

  return {
    start(port: number): Promise<number> {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
      });
    },
    async close(): Promise<void> {
      current?.controller.abort();
      for (const listener of current?.listeners ?? []) listener.end();
      await Promise.all([
        new Promise<void>((resolve) => {
          server.close(() => resolve());
          server.closeAllConnections();
        }),
        current?.done,
      ]);
    },
  };
}
