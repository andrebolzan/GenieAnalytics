import {access} from './device-archive.mjs'
import {postgresClient} from './history.mjs'
import {
  randomBytes,
  scryptSync,
  timingSafeEqual
} from "node:crypto";

const COOKIE = "analytics_session";
const TTL = 8 * 60 * 60 * 1000;
const sessions = new Map();
const attempts = new Map();

import { getAppUser, updateAppUserPassword } from "./control.mjs";
import { getUserResourceAcl } from "./control.mjs";

export function revokeSessions(username) {
  for (const [id, session] of sessions) {
    if (session.username === username) sessions.delete(id);
  }
}

function cookieId(request) {
  const cookies = request.headers.cookie || "";
  const item = cookies.split(";").map(x => x.trim())
    .find(x => x.startsWith(COOKIE + "="));
  return item ? item.slice(COOKIE.length + 1) : "";
}

function getSession(request) {
  const id = cookieId(request);
  const session = sessions.get(id);

  if (!session) return null;

  if (session.expiresAt <= Date.now()) {
    sessions.delete(id);
    return null;
  }

  session.expiresAt = Date.now() + TTL;
  return session;
}

function setCookie(reply, id) {
  const secure = process.env.COOKIE_SECURE === "false" ? "" : "; Secure";
  reply.header(
    "Set-Cookie",
    `${COOKIE}=${id}; Path=/analytics/; HttpOnly${secure}; SameSite=Strict; Max-Age=28800`
  );
}

function clearCookie(reply) {
  const secure = process.env.COOKIE_SECURE === "false" ? "" : "; Secure";
  reply.header(
    "Set-Cookie",
    `${COOKIE}=; Path=/analytics/; HttpOnly${secure}; SameSite=Strict; Max-Age=0`
  );
}

function verifyPassword(password, user) {
  const calculated = scryptSync(password, user.salt, 64);
  const stored = Buffer.from(user.passwordHash, "hex");

  return stored.length === calculated.length &&
    timingSafeEqual(calculated, stored);
}

export function installAuth(app) {
  app.addHook("preHandler", async (request, reply) => {
    if (!request.url.startsWith("/analytics/api/")) return;

    const path = request.url.split("?")[0];

    if ([
      "/analytics/api/auth/login",
      "/analytics/api/auth/session",
      "/analytics/api/auth/logout",
      "/analytics/api/health"
    ].includes(path)) return;

    const session = getSession(request);

    if (!session) {
      return reply.code(401).send({ error: "Autenticação necessária" });
    }

    request.analyticsSession = session;

    if (
      session.mustChangePassword &&
      path !== "/analytics/api/auth/change-password"
    ) {
      return reply.code(403).send({
        error: "Troca de senha obrigatória",
        mustChangePassword: true
      });
    }
  });

  app.post("/analytics/api/auth/login", async (request, reply) => {
    const ip = request.ip;
    const attempt = attempts.get(ip) || { count: 0, until: 0 };

    if (attempt.until > Date.now()) {
      return reply.code(429).send({ error: "Muitas tentativas. Aguarde alguns minutos." });
    }

    const username = String(request.body?.username || "").trim().toLowerCase();
    const password = String(request.body?.password || "");

    if (!/^[a-z0-9_-]{3,40}$/.test(username) ||
        password.length < 1 || password.length > 256) {
      return reply.code(401).send({ error: "Usuário ou senha inválidos." });
    }

    const user = await getAppUser(username);

    if (!user || !verifyPassword(password, user)) {
      attempt.count++;
      if (attempt.count >= 5) {
        attempt.count = 0;
        attempt.until = Date.now() + 5 * 60 * 1000;
      }
      attempts.set(ip, attempt);
      return reply.code(401).send({ error: "Usuário ou senha inválidos." });
    }

    attempts.delete(ip);

    const id = randomBytes(32).toString("base64url");
    sessions.set(id, {
      username: user.username,
      role: user.role,
      mustChangePassword: Boolean(user.mustChangePassword),
      expiresAt: Date.now() + TTL
    });

    setCookie(reply, id);

    return {
      authenticated: true,
      mustChangePassword: Boolean(user.mustChangePassword),
      username: user.username
    };
  });

  app.get("/analytics/api/auth/session", async (request, reply) => {
    const session = getSession(request);

    if (!session || session.mustChangePassword) {
      return reply.code(401).send({ authenticated: false });
    }

    const [account]=await postgresClient()`SELECT device_profile FROM app_users WHERE username=${session.username} AND active`
    const mapAcl = session.role === "admin" ? { canRead: true, canWrite: true } : account?.device_profile === "atendimento"
      ? { canRead: false, canWrite: false } : await getUserResourceAcl(session.username, "map");
    return {
      authenticated: true,
      username: session.username,
      role: session.role,
      ...access(session.role === "admin" ? "gerencia" : account?.device_profile),
      mapCanRead: mapAcl.canRead,
      mapCanWrite: mapAcl.canWrite
    };
  });

  app.post("/analytics/api/auth/change-password", async (request, reply) => {
    const session = request.analyticsSession;
    const password = String(request.body?.password || "");

    if (!session) {
      return reply.code(401).send({ error: "Sessão inválida." });
    }

   if (!session.mustChangePassword) {
     const currentPassword = String(request.body?.currentPassword || "");
     const user = await getAppUser(session.username);
     if (!user || !currentPassword || !verifyPassword(currentPassword, user)) {
       return reply.code(400).send({ error: "A senha atual está incorreta." });
     }
   }


    if (password.length < 8 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password) || password.length > 256) {
      return reply.code(400).send({
        error: "A nova senha deve ter pelo menos 8 caracteres, incluindo maiúscula, minúscula, número e símbolo."
      });
    }

    const salt = randomBytes(16).toString("hex");
    const passwordHash = scryptSync(password, salt, 64).toString("hex");

    const updated = await updateAppUserPassword(session.username, { salt, passwordHash });
    if (!updated) {
      return reply.code(500).send({ error: "Não foi possível atualizar a senha." });
    }

    session.mustChangePassword = false;
    return { changed: true };
  });

  app.post("/analytics/api/auth/logout", async (request, reply) => {
    const id = cookieId(request);
    if (id) sessions.delete(id);
    clearCookie(reply);
    return { authenticated: false };
  });
}
