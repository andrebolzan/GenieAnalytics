import {access} from './device-archive.mjs'
import {postgresClient} from './history.mjs'
import {
  randomBytes,
  scryptSync,
  pbkdf2Sync,
  timingSafeEqual
} from "node:crypto";

const COOKIE = "analytics_session";
const TTL = 8 * 60 * 60 * 1000;
const sessions = new Map();
const attempts = new Map();

import { getAppUser, updateAppUserPassword } from "./control.mjs";
import { accountGroup, mapPermissions, getAppSetting } from "./control.mjs";

export function revokeSessions(username) {
  for (const [id, session] of sessions) {
    if (session.authSource==='analytics' && session.username === username) sessions.delete(id);
  }
}

export function revokeGroupSessions() {
  for (const [id,s] of sessions) {
    if (s.authSource==="genieacs" && s.role!=="admin") sessions.delete(id);
  }
}

export async function loggedUsers() {
  const now=Date.now();
  const accounts=await postgresClient()`SELECT username,device_profile FROM app_users WHERE active`;
  const profiles=new Map(accounts.map(x=>[x.username,x.device_profile]));
  const users=new Map();
  for (const [id,s] of sessions) {
    if (s.expiresAt<=now) { sessions.delete(id); continue; }
    if (s.mustChangePassword) continue;
    const profile=s.authSource==="analytics" ? profiles.get(s.username) : s.deviceProfile;
    if (!profile && s.role!=="admin") continue;
    const key=s.authSource+":"+s.username;
    const user=users.get(key) || {username:s.username,source:s.authSource,profile:s.role==="admin"?"admin":profile,
      since:s.createdAt,lastSeen:s.lastSeen,connections:0};
    user.connections++;
    user.since=Math.min(user.since,s.createdAt);
    user.lastSeen=Math.max(user.lastSeen,s.lastSeen);
    users.set(key,user);
  }
  return {users:[...users.values()].sort((a,b)=>b.lastSeen-a.lastSeen)};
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

  session.lastSeen = Date.now();
  session.expiresAt = session.lastSeen + TTL;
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

function verifyGenieacsPassword(password, user) {
  if (typeof user?.salt !== "string" || typeof user?.password !== "string") return false;
  const stored = Buffer.from(user.password, "hex");
  if (stored.length !== 128) return false;
  const calculated = pbkdf2Sync(password, user.salt, 10000, 128, "sha512");
  return timingSafeEqual(calculated, stored);
}

export function installAuth(app, { findGenieacsUser } = {}) {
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

    const requestedSource = request.body?.source;
    const source = requestedSource === undefined || requestedSource === "analytics"
      ? "analytics"
      : requestedSource === "genieacs" ? "genieacs" : null;
    const rawUsername = String(request.body?.username || "").trim();
    const username = source === "analytics" ? rawUsername.toLowerCase() : rawUsername;
    const password = String(request.body?.password || "");
    const validUsername = source === "genieacs"
      ? /^[A-Za-z0-9_.@-]{1,80}$/.test(username)
      : /^[a-z0-9_-]{3,40}$/.test(username);

    if (!source || !validUsername || password.length < 1 || password.length > 256) {
      return reply.code(401).send({ error: "Usuário ou senha inválidos." });
    }

    let role = "viewer";
    let deviceProfile = "atendimento";
    let mustChangePassword = false;
    let authenticatedUser = false;

    if (source === "analytics") {
      const user = await getAppUser(username);
      authenticatedUser = Boolean(user && verifyPassword(password, user));
      if (authenticatedUser) {
        role = user.role;
        deviceProfile=user.deviceProfile || "atendimento";
        mustChangePassword = Boolean(user.mustChangePassword);
      }
    } else {
      if (typeof findGenieacsUser !== "function") {
        return reply.code(503).send({ error: "Login GenieACS não está disponível neste ambiente." });
      }
      let user;
      try {
        user = await findGenieacsUser(username);
      } catch (error) {
        request.log.error({ err: error }, "Falha ao consultar usuário GenieACS");
        return reply.code(503).send({ error: "Não foi possível validar o login no GenieACS." });
      }
      authenticatedUser = Boolean(user && verifyGenieacsPassword(password, user));
      if (authenticatedUser) {
        const groups = Array.isArray(user.roles)
          ? user.roles.map(value => String(value).trim())
          : String(user.roles || "").split(",").map(value => value.trim());
        if (groups.includes("admin")) {
          role = "admin";
          deviceProfile = "gerencia";
        } else {
          const allowed=await getAppSetting("genieacs_groups") || [];
          const matches=[...new Set(groups.filter(g=>["gerente","redes","atendimento"].includes(g)))];
          if (matches.length===1 && allowed.includes(matches[0]))
            deviceProfile=matches[0]==="gerente"?"gerencia":matches[0];
        }
      }
    }

    if (!authenticatedUser) {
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
      username,
      role,
      deviceProfile,
      authSource: source,
      mustChangePassword,
      createdAt: Date.now(), lastSeen: Date.now(), expiresAt: Date.now() + TTL
    });
    setCookie(reply, id);
    return {
      authenticated: true,
      username,
      authSource: source,
      mustChangePassword
    };
  });

  app.get("/analytics/api/auth/session", async (request, reply) => {
    const session = getSession(request);
    if (!session || session.mustChangePassword) {
      return reply.code(401).send({ authenticated: false });
    }

    const deviceProfile=session.authSource==="genieacs" ? session.deviceProfile :
      (await getAppUser(session.username))?.deviceProfile || "atendimento";
    const mapAcl=await mapPermissions(session);

    return {
      authenticated: true,
      username: session.username,
      role: session.role,
      group:accountGroup(session.role,deviceProfile),
      authSource: session.authSource || "analytics",
      ...access(session.role === "admin" ? "gerencia" : deviceProfile),
      mapCanRead: mapAcl.canRead,
      mapCanWrite: mapAcl.canWrite
    };
  });

  app.post("/analytics/api/auth/change-password", async (request, reply) => {
    const session = request.analyticsSession;
    if (session?.authSource === "genieacs") {
      return reply.code(403).send({ error: "Altere esta senha pela interface do GenieACS." });
    }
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
