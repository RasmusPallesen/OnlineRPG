import express, { type NextFunction, type Request, type Response } from "express";
import { clientContent, type ApiErrorBody, type MeResponse, type ServerInfo, type ServersResponse } from "@onlinerpg/shared";
import { ApiError, type AccountService, type Session } from "./AccountService";

/** Max login-/oprettelsesforsøg pr. IP-adresse pr. minut. */
const AUTH_ATTEMPTS_PER_MINUTE = 10;

/** Simpel fast-vindue-begrænsning i hukommelsen (nok til én serverproces). */
export class RateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  allow(key: string, now = Date.now()): boolean {
    const w = this.windows.get(key);
    if (!w || now - w.start >= this.windowMs) {
      this.windows.set(key, { start: now, count: 1 });
      if (this.windows.size > 10_000) this.prune(now);
      return true;
    }
    w.count++;
    return w.count <= this.limit;
  }

  private prune(now: number) {
    for (const [key, w] of this.windows) if (now - w.start >= this.windowMs) this.windows.delete(key);
  }
}

function bearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  return header?.startsWith("Bearer ") ? header.slice(7) : null;
}

type Handler = (req: Request, res: Response) => Promise<void>;

/**
 * REST-API til konti og figurer under /api. Selve spillet foregår over
 * WebSocket; her logger man ind og vælger figur først.
 */
export function createApiRouter(accounts: AccountService, servers: () => ServerInfo[]): express.Router {
  const router = express.Router();
  const limiter = new RateLimiter(AUTH_ATTEMPTS_PER_MINUTE, 60_000);
  router.use(express.json({ limit: "4kb" }));
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  const wrap =
    (fn: Handler) =>
    (req: Request, res: Response, next: NextFunction): void => {
      fn(req, res).catch(next);
    };

  const limited =
    (fn: Handler): Handler =>
    async (req, res) => {
      if (!limiter.allow(req.ip ?? "unknown")) throw new ApiError(429, "For mange forsøg. Vent et minut.");
      await fn(req, res);
    };

  /** Kræver et gyldigt token og giver handleren sessionen. */
  const authed =
    (fn: (req: Request, res: Response, session: Session) => Promise<void>): Handler =>
    async (req, res) => {
      const session = await accounts.authenticate(bearerToken(req));
      if (!session) throw new ApiError(401, "Du er ikke logget ind.");
      await fn(req, res, session);
    };

  router.post(
    "/auth/register",
    wrap(
      limited(async (req, res) => {
        res.status(201).json(await accounts.register(req.body?.username, req.body?.password));
      }),
    ),
  );

  router.post(
    "/auth/login",
    wrap(
      limited(async (req, res) => {
        res.json(await accounts.login(req.body?.username, req.body?.password));
      }),
    ),
  );

  router.post(
    "/auth/logout",
    wrap(async (req, res) => {
      const token = bearerToken(req);
      if (token) await accounts.logout(token);
      res.status(204).end();
    }),
  );

  /** NPC'er og quests (bytte er kun på serveren). Kun for indloggede, og hentes af klienten, hver gang den går ind. */
  router.get(
    "/content",
    wrap(
      authed(async (_req, res) => {
        res.json(clientContent());
      }),
    ),
  );

  router.get(
    "/me",
    wrap(
      authed(async (_req, res, session) => {
        const body: MeResponse = {
          account: { id: session.accountId, username: session.username },
          characters: await accounts.listCharacters(session),
        };
        res.json(body);
      }),
    ),
  );

  /** Serverne med antal spillere til karaktervælgeren. */
  router.get(
    "/servers",
    wrap(
      authed(async (_req, res) => {
        res.json({ servers: servers() } satisfies ServersResponse);
      }),
    ),
  );

  router.post(
    "/characters",
    wrap(
      authed(async (req, res, session) => {
        res.status(201).json(await accounts.createCharacter(session, req.body?.name, req.body?.model, req.body?.appearance));
      }),
    ),
  );

  router.delete(
    "/characters/:id",
    wrap(
      authed(async (req, res, session) => {
        await accounts.deleteCharacter(session, req.params.id);
        res.status(204).end();
      }),
    ),
  );

  router.use((_req, _res, next) => next(new ApiError(404, "Ukendt adresse.")));

  // Fejlhåndtering: kendte fejl vises for spilleren, alt andet logges.
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ApiError) {
      res.status(err.status).json({ error: err.message } satisfies ApiErrorBody);
      return;
    }
    const status = (err as { status?: number; type?: string }).type === "entity.parse.failed" ? 400 : 500;
    if (status === 500) console.error("[api]", err);
    res.status(status).json({ error: status === 400 ? "Ugyldig forespørgsel." : "Serverfejl." } satisfies ApiErrorBody);
  });

  return router;
}
