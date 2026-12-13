require("dotenv").config();

const crypto = require("node:crypto");
const path = require("node:path");
const express = require("express");
const session = require("express-session");

const requiredEnvironment = ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "SESSION_SECRET", "APP_URL"];
const missingEnvironment = requiredEnvironment.filter((name) => !process.env[name]);

if (missingEnvironment.length > 0) {
  throw new Error(`Faltan variables de entorno requeridas: ${missingEnvironment.join(", ")}`);
}

const appUrl = new URL(process.env.APP_URL);
if (!["http:", "https:"].includes(appUrl.protocol) ||
    (process.env.NODE_ENV === "production" && appUrl.protocol !== "https:") ||
    appUrl.pathname !== "/" ||
    appUrl.search ||
    appUrl.hash) {
  throw new Error("APP_URL debe ser el origen HTTP(S) de la aplicación; en producción debe usar HTTPS.");
}

if (process.env.SESSION_SECRET.length < 32) {
  throw new Error("SESSION_SECRET debe tener al menos 32 caracteres.");
}

const app = express();
const port = Number(process.env.PORT) || 3000;
const sessionCookieName = "stars.sid";
const callbackUrl = new URL("/auth/github/callback", appUrl).href;

app.disable("x-powered-by");
app.set("trust proxy", process.env.TRUST_PROXY === "true");
app.use((request, response, next) => {
  response.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer"
  });
  next();
});
app.use(session({
  name: sessionCookieName,
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: appUrl.protocol === "https:",
    sameSite: "lax",
    maxAge: 30 * 24 * 60 * 60 * 1000
  }
}));

const asyncRoute = (handler) => (request, response, next) => {
  Promise.resolve(handler(request, response, next)).catch(next);
};

class GitHubError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function setSessionToken(request, tokenData) {
  request.session.accessToken = tokenData.access_token;
  request.session.refreshToken = tokenData.refresh_token || null;
  request.session.expiresAt = Number.isFinite(Number(tokenData.expires_in))
    ? Date.now() + Number(tokenData.expires_in) * 1000
    : null;
}

async function exchangeAuthorizationCode(code) {
  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: callbackUrl
    }),
    signal: AbortSignal.timeout(15000)
  });

  const data = await response.json();
  if (!response.ok || data.error || typeof data.access_token !== "string") {
    throw new Error(data.error_description || "GitHub rechazó el intercambio del código OAuth.");
  }

  return data;
}

async function refreshAccessToken(request) {
  if (!request.session.refreshToken) {
    throw new GitHubError(401, "La sesión de GitHub ha caducado.");
  }

  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      grant_type: "refresh_token",
      refresh_token: request.session.refreshToken
    }),
    signal: AbortSignal.timeout(15000)
  });

  const data = await response.json();
  if (!response.ok || data.error || typeof data.access_token !== "string") {
    throw new GitHubError(401, "No se pudo renovar la sesión de GitHub.");
  }

  setSessionToken(request, data);
  return request.session.accessToken;
}

async function getValidAccessToken(request) {
  if (!request.session.accessToken) {
    throw new GitHubError(401, "Inicia sesión con GitHub para continuar.");
  }

  if (request.session.expiresAt && request.session.expiresAt <= Date.now() + 60000) {
    return refreshAccessToken(request);
  }

  return request.session.accessToken;
}

async function githubGet(request, url, mayRefresh = true) {
  const accessToken = await getValidAccessToken(request);
  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github.star+json",
      Authorization: `Bearer ${accessToken}`,
      "User-Agent": "stargazers-log",
      "X-GitHub-Api-Version": "2026-03-10"
    },
    signal: AbortSignal.timeout(15000)
  });

  if (response.status === 401 && mayRefresh && request.session.refreshToken) {
    await refreshAccessToken(request);
    return githubGet(request, url, false);
  }

  if (!response.ok) {
    throw new GitHubError(response.status, `GitHub respondió con el estado ${response.status}.`);
  }

  return response;
}

function nextPageUrl(linkHeader) {
  if (!linkHeader) {
    return null;
  }

  for (const part of linkHeader.split(",")) {
    const match = part.match(/<([^>]+)>;\s*rel="([^"]+)"/);
    if (match && match[2] === "next") {
      const url = new URL(match[1]);
      if (url.origin !== "https://api.github.com") {
        throw new Error("GitHub devolvió un enlace de paginación no válido.");
      }
      return url.href;
    }
  }

  return null;
}

app.get("/", (request, response) => {
  response.sendFile(path.join(__dirname, "index.html"));
});

app.get("/style.css", (request, response) => {
  response.sendFile(path.join(__dirname, "style.css"));
});

app.get("/script.js", (request, response) => {
  response.sendFile(path.join(__dirname, "script.js"));
});

app.get("/api/session", (request, response) => {
  const user = request.session.user;
  response.set("Cache-Control", "no-store");
  response.json({
    authenticated: Boolean(request.session.accessToken && user),
    user: user || null
  });
});

app.get("/auth/github", (request, response) => {
  const state = crypto.randomBytes(32).toString("hex");
  request.session.oauthState = state;

  const authorizationUrl = new URL("https://github.com/login/oauth/authorize");
  authorizationUrl.searchParams.set("client_id", process.env.GITHUB_CLIENT_ID);
  authorizationUrl.searchParams.set("redirect_uri", callbackUrl);
  authorizationUrl.searchParams.set("state", state);
  authorizationUrl.searchParams.set("scope", "repo read:user offline_access");
  response.redirect(authorizationUrl.href);
});

app.get("/auth/github/callback", asyncRoute(async (request, response) => {
  const { code, state, error } = request.query;
  const expectedState = request.session.oauthState;
  delete request.session.oauthState;

  if (error || typeof code !== "string" || typeof state !== "string" ||
      typeof expectedState !== "string" || state !== expectedState) {
    response.redirect("/?auth=failed");
    return;
  }

  try {
    const tokenData = await exchangeAuthorizationCode(code);
    const githubResponse = await fetch("https://api.github.com/user", {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${tokenData.access_token}`,
        "User-Agent": "stargazers-log",
        "X-GitHub-Api-Version": "2026-03-10"
      },
      signal: AbortSignal.timeout(15000)
    });

    if (!githubResponse.ok) {
      throw new GitHubError(githubResponse.status, `GitHub respondió con el estado ${githubResponse.status}.`);
    }

    const githubUser = await githubResponse.json();
    if (typeof githubUser.login !== "string" ||
        typeof githubUser.avatar_url !== "string" ||
        typeof githubUser.html_url !== "string") {
      throw new Error("GitHub devolvió un perfil no válido.");
    }

    await new Promise((resolve, reject) => {
      request.session.regenerate((sessionError) => sessionError ? reject(sessionError) : resolve());
    });

    setSessionToken(request, tokenData);
    request.session.user = {
      login: githubUser.login,
      avatarUrl: githubUser.avatar_url,
      profileUrl: githubUser.html_url
    };
    response.redirect("/");
  } catch (callbackError) {
    console.error("No se pudo completar el inicio de sesión de GitHub:", callbackError);
    response.redirect("/?auth=failed");
  }
}));

app.post("/auth/logout", (request, response, next) => {
  request.session.destroy((error) => {
    if (error) {
      next(error);
      return;
    }

    response.clearCookie(sessionCookieName, {
      httpOnly: true,
      secure: appUrl.protocol === "https:",
      sameSite: "lax"
    });
    response.set("Cache-Control", "no-store");
    response.json({ authenticated: false });
  });
});

app.get("/api/starred", asyncRoute(async (request, response) => {
  if (!request.session.accessToken) {
    response.status(401).json({ error: "Inicia sesión con GitHub para continuar." });
    return;
  }

  const repositories = [];
  let url = "https://api.github.com/user/starred?per_page=100&sort=created&direction=desc";
  const visitedPages = new Set();

  while (url) {
    if (visitedPages.has(url)) {
      throw new Error("GitHub devolvió un ciclo en la paginación.");
    }
    visitedPages.add(url);

    const githubResponse = await githubGet(request, url);
    const page = await githubResponse.json();
    if (!Array.isArray(page)) {
      throw new Error("GitHub devolvió una lista de repositorios no válida.");
    }

    for (const item of page) {
      const repository = item.repo;
      if (!repository ||
          typeof repository.full_name !== "string" ||
          typeof repository.html_url !== "string" ||
          typeof item.starred_at !== "string") {
        throw new Error("GitHub devolvió un repositorio no válido.");
      }

      repositories.push({
        name: repository.name,
        owner: repository.owner.login,
        url: repository.html_url,
        description: repository.description,
        language: repository.language,
        stars: repository.stargazers_count,
        starredAt: item.starred_at
      });
    }

    url = nextPageUrl(githubResponse.headers.get("link"));
  }

  response.set("Cache-Control", "no-store");
  response.json({ repositories });
}));

app.use((error, request, response, next) => {
  console.error("Error en la aplicación:", error);

  if (response.headersSent) {
    next(error);
    return;
  }

  if (error instanceof GitHubError && error.status === 401) {
    request.session.destroy(() => {
      response.clearCookie(sessionCookieName, {
        httpOnly: true,
        secure: appUrl.protocol === "https:",
        sameSite: "lax"
      });
      response.status(401).json({ error: "Tu sesión de GitHub ha caducado. Vuelve a iniciar sesión." });
    });
    return;
  }

  response.status(error instanceof GitHubError ? 502 : 500).json({
    error: "No se pudo completar la solicitud. Inténtalo de nuevo más tarde."
  });
});

app.listen(port, () => {
  console.log(`Stars está disponible en ${appUrl.origin}`);
});
