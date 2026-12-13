const githubApi = "https://api.github.com";
const usernamePattern = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const accountForm = document.querySelector("#account-form");
const usernameInput = document.querySelector("#github-username");
const loadButton = document.querySelector("#load-button");
const profileLink = document.querySelector("#profile-link");
const userAvatar = document.querySelector("#user-avatar");
const userLogin = document.querySelector("#user-login");
const repositoryList = document.querySelector("#repository-list");
const statusMessage = document.querySelector("#status");
const searchWrap = document.querySelector("#search-wrap");
const searchInput = document.querySelector("#repository-search");
const repositoryCount = document.querySelector("#repository-count");

let repositories = [];

async function fetchGitHubJson(url, accept) {
  let response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      headers: {
        Accept: accept,
        "X-GitHub-Api-Version": "2026-03-10"
      }
    });
  } catch (error) {
    throw new Error("No se pudo conectar con la API pública de GitHub. Comprueba tu conexión e inténtalo de nuevo.");
  }

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error("No se encontró ese usuario de GitHub.");
    }

    if (response.status === 403 || response.status === 429) {
      throw new Error("GitHub limitó las consultas públicas. Espera un poco y vuelve a intentarlo.");
    }

    throw new Error(`GitHub no pudo completar la consulta (${response.status}).`);
  }

  return response;
}

async function readJson(response) {
  try {
    return await response.json();
  } catch (error) {
    throw new Error("La API de GitHub devolvió una respuesta que no se pudo leer.");
  }
}

function showEmptyState(message) {
  const container = document.createElement("li");
  container.className = "empty-state";

  const icon = document.createElement("span");
  icon.className = "empty-star";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = "✳";

  const text = document.createElement("p");
  text.textContent = message;
  container.append(icon, text);
  repositoryList.replaceChildren(container);
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Fecha desconocida";
  }

  return new Intl.DateTimeFormat("es", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  }).format(date);
}

function createRepositoryCard(repository) {
  const card = document.createElement("li");
  card.className = "repository";

  const topline = document.createElement("div");
  topline.className = "repository-topline";

  const owner = document.createElement("span");
  owner.className = "repository-owner";
  owner.textContent = repository.owner;

  const star = document.createElement("span");
  star.className = "repository-star";
  star.setAttribute("aria-label", "Repositorio con estrella");
  star.textContent = "★";
  topline.append(owner, star);

  const link = document.createElement("a");
  link.className = "repository-link";
  link.href = repository.url;
  link.target = "_blank";
  link.rel = "noreferrer";
  link.textContent = repository.name;

  const description = document.createElement("p");
  description.className = "repository-description";
  description.textContent = repository.description || "Sin descripción.";

  const meta = document.createElement("div");
  meta.className = "repository-meta";

  if (repository.language) {
    const language = document.createElement("span");
    language.className = "repository-language";

    const dot = document.createElement("span");
    dot.className = "language-dot";
    dot.setAttribute("aria-hidden", "true");
    language.append(dot, document.createTextNode(repository.language));
    meta.append(language);
  }

  const stars = document.createElement("span");
  stars.textContent = `★ ${repository.stars.toLocaleString("es")}`;

  const starredAt = document.createElement("time");
  if (repository.starredAt) {
    starredAt.dateTime = repository.starredAt;
  }
  starredAt.textContent = `Guardado ${formatDate(repository.starredAt)}`;
  meta.append(stars, starredAt);

  card.append(topline, link, description, meta);
  return card;
}

function renderRepositories() {
  const query = searchInput.value.trim().toLocaleLowerCase("es");
  const visibleRepositories = repositories.filter((repository) => {
    const searchable = [
      repository.name,
      repository.owner,
      repository.description,
      repository.language || ""
    ].join(" ").toLocaleLowerCase("es");
    return searchable.includes(query);
  });

  repositoryCount.textContent = `${repositories.length} ${repositories.length === 1 ? "repo" : "repos"}`;
  repositoryList.replaceChildren(...visibleRepositories.map(createRepositoryCard));

  if (visibleRepositories.length === 0) {
    statusMessage.textContent = query
      ? "No hay repositorios que coincidan con tu búsqueda."
      : "";
    showEmptyState(query ? "Prueba con otro nombre, lenguaje o descripción." : "Este usuario aún no tiene estrellas públicas.");
    return;
  }

  statusMessage.textContent = "";
}

function nextPage(linkHeader) {
  if (!linkHeader) {
    return null;
  }

  for (const part of linkHeader.split(",")) {
    const match = part.match(/<([^>]+)>;\s*rel="?([^";]+)"?/);
    if (match && match[2] === "next") {
      const url = new URL(match[1]);
      if (url.origin !== githubApi) {
        throw new Error("GitHub devolvió un enlace de paginación no válido.");
      }
      return url.href;
    }
  }

  return null;
}

function normalizeRepository(item) {
  const repository = item.repo || item;
  const url = new URL(repository.html_url);

  if (url.protocol !== "https:" ||
      url.hostname !== "github.com" ||
      typeof repository.name !== "string" ||
      typeof repository.owner?.login !== "string" ||
      typeof repository.stargazers_count !== "number") {
    throw new Error("GitHub devolvió un repositorio no válido.");
  }

  return {
    name: repository.name,
    owner: repository.owner.login,
    url: url.href,
    description: repository.description,
    language: repository.language,
    stars: repository.stargazers_count,
    starredAt: item.starred_at || null
  };
}

async function loadStarredRepositories(username) {
  const repositoriesUrl = new URL(`${githubApi}/users/${encodeURIComponent(username)}/starred`);
  repositoriesUrl.searchParams.set("per_page", "100");
  repositoriesUrl.searchParams.set("sort", "created");
  repositoriesUrl.searchParams.set("direction", "desc");

  const loadedRepositories = [];
  let url = repositoriesUrl.href;
  const visitedPages = new Set();

  while (url) {
    if (visitedPages.has(url)) {
      throw new Error("GitHub devolvió un ciclo en la paginación.");
    }
    visitedPages.add(url);

    const response = await fetchGitHubJson(url, "application/vnd.github.star+json");
    const page = await readJson(response);
    if (!Array.isArray(page)) {
      throw new Error("GitHub devolvió una lista de repositorios no válida.");
    }

    loadedRepositories.push(...page.map(normalizeRepository));
    url = nextPage(response.headers.get("Link"));
  }

  return loadedRepositories;
}

function rememberUsername(username) {
  const url = new URL(window.location.href);
  url.searchParams.set("user", username);
  window.history.replaceState(null, "", url);
}

async function loadUser(username) {
  const normalizedUsername = username.trim();
  if (!usernamePattern.test(normalizedUsername)) {
    statusMessage.textContent = "Escribe un nombre de usuario de GitHub válido.";
    usernameInput.focus();
    return;
  }

  loadButton.disabled = true;
  profileLink.hidden = true;
  searchWrap.hidden = true;
  repositoryCount.hidden = true;
  repositoryList.replaceChildren();
  statusMessage.textContent = `Buscando las estrellas públicas de @${normalizedUsername}...`;

  try {
    const profileResponse = await fetchGitHubJson(
      `${githubApi}/users/${encodeURIComponent(normalizedUsername)}`,
      "application/vnd.github+json"
    );
    const profile = await readJson(profileResponse);
    if (typeof profile.login !== "string" || typeof profile.avatar_url !== "string") {
      throw new Error("GitHub devolvió un perfil no válido.");
    }

    const avatarUrl = new URL(profile.avatar_url);
    if (avatarUrl.protocol !== "https:") {
      throw new Error("GitHub devolvió una imagen de perfil no válida.");
    }

    repositories = await loadStarredRepositories(profile.login);
    usernameInput.value = profile.login;
    userAvatar.src = avatarUrl.href;
    userLogin.textContent = `@${profile.login}`;
    profileLink.href = `https://github.com/${encodeURIComponent(profile.login)}`;
    profileLink.hidden = false;
    searchWrap.hidden = false;
    repositoryCount.hidden = false;
    rememberUsername(profile.login);
    renderRepositories();
  } catch (error) {
    repositories = [];
    repositoryCount.hidden = true;
    statusMessage.textContent = error.message || "No se pudieron cargar las estrellas públicas.";
    showEmptyState("Comprueba el usuario y vuelve a intentarlo.");
    console.error("No se pudieron cargar las estrellas públicas de GitHub:", error);
  } finally {
    loadButton.disabled = false;
  }
}

accountForm.addEventListener("submit", (event) => {
  event.preventDefault();
  loadUser(usernameInput.value);
});

searchInput.addEventListener("input", renderRepositories);

document.addEventListener("keydown", (event) => {
  if (event.key === "/" &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName) &&
      !searchWrap.hidden) {
    event.preventDefault();
    searchInput.focus();
  }
});

const initialUsername = new URLSearchParams(window.location.search).get("user");
if (initialUsername) {
  usernameInput.value = initialUsername;
  loadUser(initialUsername);
} else {
  showEmptyState("Escribe un usuario de GitHub para explorar sus repositorios públicos con estrella.");
}
