const repositoryList = document.querySelector("#repository-list");
const statusMessage = document.querySelector("#status");
const loginButton = document.querySelector("#login-button");
const userMenu = document.querySelector("#user-menu");
const userAvatar = document.querySelector("#user-avatar");
const userLogin = document.querySelector("#user-login");
const logoutButton = document.querySelector("#logout-button");
const searchWrap = document.querySelector("#search-wrap");
const searchInput = document.querySelector("#repository-search");
const repositoryCount = document.querySelector("#repository-count");

let repositories = [];

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    cache: "no-store",
    headers: { Accept: "application/json" },
    ...options
  });

  if (!response.ok) {
    const error = new Error(response.status === 401
      ? "Tu sesión de GitHub ha caducado. Vuelve a iniciar sesión."
      : `No se pudo completar la solicitud (${response.status}).`);
    error.status = response.status;
    throw error;
  }

  return response.json();
}

function showEmptyState(message, actionLabel, actionHref) {
  const container = document.createElement("li");
  container.className = "empty-state";

  const icon = document.createElement("span");
  icon.className = "empty-star";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = "✳";

  const text = document.createElement("p");
  text.textContent = message;
  container.append(icon, text);

  if (actionLabel && actionHref) {
    const action = document.createElement("a");
    action.className = "button button-github";
    action.href = actionHref;
    action.textContent = actionLabel;
    container.append(action);
  }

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
  starredAt.dateTime = repository.starredAt;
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
    showEmptyState(query ? "Prueba con otro nombre, lenguaje o descripción." : "Aún no tienes repositorios con estrella.");
    return;
  }

  statusMessage.textContent = "";
}

function validateRepositories(data) {
  if (!Array.isArray(data.repositories)) {
    throw new Error("GitHub devolvió una lista de repositorios no válida.");
  }

  return data.repositories.map((repository) => {
    const url = new URL(repository.url);
    if (url.protocol !== "https:" || url.hostname !== "github.com") {
      throw new Error("GitHub devolvió un enlace de repositorio no válido.");
    }

    return {
      name: repository.name,
      owner: repository.owner,
      url: url.href,
      description: repository.description,
      language: repository.language,
      stars: repository.stars,
      starredAt: repository.starredAt
    };
  });
}

async function loadRepositories() {
  const data = await fetchJson("/api/starred");
  repositories = validateRepositories(data);
  searchWrap.hidden = false;
  repositoryCount.hidden = false;
  renderRepositories();
}

async function initialize() {
  try {
    const session = await fetchJson("/api/session");
    if (!session.authenticated) {
      statusMessage.textContent = "";
      showEmptyState(
        new URLSearchParams(window.location.search).has("auth")
          ? "No se pudo completar el inicio de sesión. Puedes intentarlo de nuevo."
          : "Inicia sesión con GitHub para descubrir todos tus repositorios guardados.",
        "Continuar con GitHub",
        "/auth/github"
      );
      return;
    }

    loginButton.hidden = true;
    userMenu.hidden = false;
    userAvatar.src = session.user.avatarUrl;
    userLogin.textContent = `@${session.user.login}`;
    statusMessage.textContent = "Cargando tus repositorios...";
    await loadRepositories();
  } catch (error) {
    const sessionExpired = error.status === 401;
    if (sessionExpired) {
      userMenu.hidden = true;
      loginButton.hidden = false;
    }

    statusMessage.textContent = error.message || "No se pudo conectar con el servidor.";
    showEmptyState(
      sessionExpired
        ? "Tu sesión ya no es válida. Inicia sesión de nuevo para cargar tus repositorios."
        : "Comprueba tu conexión e inténtalo de nuevo más tarde.",
      sessionExpired ? "Volver a iniciar sesión" : null,
      sessionExpired ? "/auth/github" : null
    );
    console.error("No se pudo cargar la colección de GitHub:", error);
  }
}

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

logoutButton.addEventListener("click", async () => {
  logoutButton.disabled = true;

  try {
    await fetchJson("/auth/logout", { method: "POST" });
    window.location.assign("/");
  } catch (error) {
    logoutButton.disabled = false;
    statusMessage.textContent = error.message || "No se pudo cerrar la sesión.";
  }
});

initialize();
