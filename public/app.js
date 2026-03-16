const authView = document.getElementById("auth-view");
const dashboardView = document.getElementById("dashboard-view");
const signupForm = document.getElementById("signup-form");
const signinForm = document.getElementById("signin-form");
const applicationForm = document.getElementById("application-form");
const logoutButton = document.getElementById("logout-button");
const authMessage = document.getElementById("auth-message");
const dashboardMessage = document.getElementById("dashboard-message");
const applicationList = document.getElementById("application-list");
const userList = document.getElementById("user-list");
const usersPanel = document.getElementById("users-panel");
const applicationsCaption = document.getElementById("applications-caption");
const dashboardTitle = document.getElementById("dashboard-title");
const dashboardSubtitle = document.getElementById("dashboard-subtitle");
const companyInput = document.getElementById("company-input");
const titleInput = document.getElementById("title-input");
const statusInput = document.getElementById("status-input");
const dateInput = document.getElementById("date-input");

const statuses = ["Applied", "Interview", "Offer", "Rejected"];
const roles = ["admin", "manager", "user"];
let currentUser = null;

async function apiFetch(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    ...options
  });

  if (response.status === 204) {
    return null;
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "Request failed.");
  }

  return data;
}

function setMessage(target, text) {
  target.textContent = text;
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text || "";
  return div.innerHTML;
}

function formatDate(dateString) {
  return new Date(`${dateString}T00:00:00`).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}

function renderStatusOptions(currentStatus) {
  return statuses
    .map(
      (status) =>
        `<option value="${status}" ${status === currentStatus ? "selected" : ""}>${status}</option>`
    )
    .join("");
}

function renderRoleOptions(currentRole) {
  return roles
    .map(
      (role) => `<option value="${role}" ${role === currentRole ? "selected" : ""}>${role}</option>`
    )
    .join("");
}

function renderApplications(applications) {
  if (applications.length === 0) {
    applicationList.innerHTML = '<li class="empty-state">No applications yet. Add one above.</li>';
    return;
  }

  applicationList.innerHTML = applications
    .map(
      (application) => `
        <li class="application-card">
          <div class="application-main">
            <div class="application-header">
              <div>
                <h3>${escapeHtml(application.company_name)}</h3>
                <p class="job-title">${escapeHtml(application.job_title)}</p>
              </div>
              <span class="status-badge status-${application.application_status.toLowerCase()}">
                ${escapeHtml(application.application_status)}
              </span>
            </div>
            <div class="application-meta">
              <label class="status-control">
                <span>Status</span>
                <select class="status-select" data-id="${application.id}">
                  ${renderStatusOptions(application.application_status)}
                </select>
              </label>
              <div class="meta-copy">
                <p class="date-applied">
                  ${application.date_applied ? `Applied on ${formatDate(application.date_applied)}` : "Date not set"}
                </p>
                ${
                  currentUser.role !== "user"
                    ? `<p class="owner-copy">Owner: ${escapeHtml(application.owner_name || application.owner_email || "Unknown")}</p>`
                    : ""
                }
              </div>
            </div>
          </div>
          <button type="button" data-id="${application.id}" class="delete-btn">Delete</button>
        </li>
      `
    )
    .join("");
}

function renderUsers(users) {
  if (users.length === 0) {
    userList.innerHTML = '<li class="empty-state">No users found.</li>';
    return;
  }

  userList.innerHTML = users
    .map(
      (user) => `
        <li class="user-row">
          <div>
            <strong>${escapeHtml(user.name)}</strong>
            <p>${escapeHtml(user.email)}</p>
          </div>
          <label class="role-editor">
            <span>Role</span>
            <select class="role-select" data-id="${user.id}">
              ${renderRoleOptions(user.role)}
            </select>
          </label>
        </li>
      `
    )
    .join("");
}

function updateDashboardCopy() {
  dashboardTitle.textContent = `${currentUser.name}'s workspace`;
  dashboardSubtitle.textContent = `Signed in as ${currentUser.role}.`;

  if (currentUser.role === "admin") {
    applicationsCaption.textContent = "All applications across every user are shown.";
    usersPanel.classList.remove("hidden");
  } else if (currentUser.role === "manager") {
    applicationsCaption.textContent = "Managers can review all applications.";
    usersPanel.classList.add("hidden");
  } else {
    applicationsCaption.textContent = "Only your applications are shown.";
    usersPanel.classList.add("hidden");
  }
}

function showAuth() {
  currentUser = null;
  authView.classList.remove("hidden");
  dashboardView.classList.add("hidden");
}

function showDashboard(user) {
  currentUser = user;
  authView.classList.add("hidden");
  dashboardView.classList.remove("hidden");
  updateDashboardCopy();
}

async function loadDashboard() {
  const applications = await apiFetch("/api/applications");
  renderApplications(applications);

  if (currentUser.role === "admin") {
    const users = await apiFetch("/api/users");
    renderUsers(users);
  }
}

async function syncSession() {
  try {
    const data = await apiFetch("/api/session", { headers: {} });
    if (!data.user) {
      showAuth();
      return;
    }

    showDashboard(data.user);
    await loadDashboard();
  } catch (error) {
    showAuth();
  }
}

signupForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    const response = await apiFetch("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({
        name: document.getElementById("signup-name").value.trim(),
        email: document.getElementById("signup-email").value.trim(),
        password: document.getElementById("signup-password").value
      })
    });

    signupForm.reset();
    signinForm.reset();
    setMessage(authMessage, "");
    showDashboard(response.user);
    await loadDashboard();
  } catch (error) {
    setMessage(authMessage, error.message);
  }
});

signinForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    const response = await apiFetch("/api/auth/signin", {
      method: "POST",
      body: JSON.stringify({
        email: document.getElementById("signin-email").value.trim(),
        password: document.getElementById("signin-password").value
      })
    });

    signinForm.reset();
    setMessage(authMessage, "");
    showDashboard(response.user);
    await loadDashboard();
  } catch (error) {
    setMessage(authMessage, error.message);
  }
});

logoutButton.addEventListener("click", async () => {
  try {
    await apiFetch("/api/auth/logout", {
      method: "POST"
    });

    setMessage(dashboardMessage, "");
    showAuth();
  } catch (error) {
    setMessage(dashboardMessage, error.message);
  }
});

applicationForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const companyName = companyInput.value.trim();
  const jobTitle = titleInput.value.trim();
  const applicationStatus = statusInput.value;
  const dateApplied = dateInput.value;

  if (!companyName) {
    setMessage(dashboardMessage, "Company name is required.");
    return;
  }

  if (!jobTitle) {
    setMessage(dashboardMessage, "Job title is required.");
    return;
  }

  try {
    await apiFetch("/api/applications", {
      method: "POST",
      body: JSON.stringify({
        companyName,
        jobTitle,
        applicationStatus,
        dateApplied
      })
    });

    applicationForm.reset();
    statusInput.value = "Applied";
    setMessage(dashboardMessage, "Application added.");
    await loadDashboard();
  } catch (error) {
    setMessage(dashboardMessage, error.message);
  }
});

applicationList.addEventListener("click", async (event) => {
  if (!event.target.classList.contains("delete-btn")) {
    return;
  }

  try {
    await apiFetch(`/api/applications/${event.target.dataset.id}`, {
      method: "DELETE"
    });

    setMessage(dashboardMessage, "Application deleted.");
    await loadDashboard();
  } catch (error) {
    setMessage(dashboardMessage, error.message);
  }
});

applicationList.addEventListener("change", async (event) => {
  if (!event.target.classList.contains("status-select")) {
    return;
  }

  try {
    await apiFetch(`/api/applications/${event.target.dataset.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        applicationStatus: event.target.value
      })
    });

    setMessage(dashboardMessage, "Status updated.");
    await loadDashboard();
  } catch (error) {
    setMessage(dashboardMessage, error.message);
  }
});

userList.addEventListener("change", async (event) => {
  if (!event.target.classList.contains("role-select")) {
    return;
  }

  try {
    const response = await apiFetch(`/api/users/${event.target.dataset.id}/role`, {
      method: "PATCH",
      body: JSON.stringify({
        role: event.target.value
      })
    });

    if (currentUser.id === response.id) {
      currentUser.role = response.role;
      updateDashboardCopy();
    }

    setMessage(dashboardMessage, "User role updated.");
    await loadDashboard();
  } catch (error) {
    setMessage(dashboardMessage, error.message);
  }
});

syncSession();
