const repositoryList = document.querySelector("#repository-list");
const statusMessage = document.querySelector("#status");

function validateRepositories(repositories) {
  if (!Array.isArray(repositories)) {
    throw new Error("Repository data must be a list.");
  }

  return repositories.map((repository, index) => {
    if (!repository || typeof repository !== "object" || Array.isArray(repository)) {
      throw new Error(`Repository at index ${index} must be an object.`);
    }

    if (typeof repository.name !== "string" || repository.name.trim() === "") {
      throw new Error(`Repository at index ${index} has an invalid name.`);
    }

    if (typeof repository.description !== "string" || repository.description.trim() === "") {
      throw new Error(`Repository at index ${index} has an invalid description.`);
    }

    if (typeof repository.starredAt !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(repository.starredAt)) {
      throw new Error(`Repository at index ${index} has an invalid starred date.`);
    }

    const [year, month, day] = repository.starredAt.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day) {
      throw new Error(`Repository at index ${index} has an invalid starred date.`);
    }

    if (typeof repository.url !== "string") {
      throw new Error(`Repository at index ${index} has an invalid URL.`);
    }

    let url;
    try {
      url = new URL(repository.url);
    } catch {
      throw new Error(`Repository at index ${index} has an invalid URL.`);
    }

    if (url.protocol !== "https:" || url.username || url.password) {
      throw new Error(`Repository at index ${index} has an unsafe URL.`);
    }

    return {
      name: repository.name.trim(),
      description: repository.description.trim(),
      starredAt: repository.starredAt,
      url: url.href
    };
  });
}

function renderRepositories(repositories) {
  repositoryList.replaceChildren();

  for (const repository of repositories) {
    const item = document.createElement("li");
    item.className = "repository";

    const link = document.createElement("a");
    link.href = repository.url;
    link.textContent = repository.name;

    const description = document.createElement("p");
    description.textContent = repository.description;

    const starredAt = document.createElement("time");
    starredAt.dateTime = repository.starredAt;
    const [year, month, day] = repository.starredAt.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    starredAt.textContent = `Starred ${date.toLocaleDateString(undefined, {
      timeZone: "UTC",
      year: "numeric",
      month: "long",
      day: "numeric"
    })}`;

    item.append(link, description, starredAt);
    repositoryList.append(item);
  }

  statusMessage.textContent = repositories.length
    ? `${repositories.length} repositories`
    : "No starred repositories yet.";
}

async function loadRepositories() {
  try {
    const response = await fetch("events.json");
    if (!response.ok) {
      throw new Error(`Could not load repositories (${response.status}).`);
    }

    const repositories = validateRepositories(await response.json());

    renderRepositories(repositories);
  } catch (error) {
    repositoryList.replaceChildren();
    statusMessage.textContent = "Unable to load starred repositories. Please try again later.";
    console.error("Failed to load starred repositories:", error);
  }
}

loadRepositories();
