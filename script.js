(() => {
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const nav = $("nav");
  const menuToggle = $("#menuToggle");
  const modal = $("#m");
  const modalTitle = $("#mt");
  const modalBody = $("#mb");
  const defaultLogin = modalBody.innerHTML;
  let language = localStorage.getItem("site-language") === "am" ? "am" : "en";
  let slideIndex = 0;
  let toastTimer;
  let passwordChangeRequired = false;
  let currentAdmin = null;
  let taxpayerIncomeRefreshTimer = null;
  let accountFilter = "active";

  function showToast(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.style.display = "block";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.style.display = "none";
    }, 2500);
  }

  function localizedDocumentUrl(path) {
    const url = new URL(path, window.location.origin);
    url.searchParams.set("lang", language);
    return url.href;
  }

  function closeModal() {
    if (passwordChangeRequired) return;
    modal.classList.remove("on");
    modal.classList.remove("is-required");
    modalTitle.textContent = "Login";
    modalBody.innerHTML = defaultLogin;
    $("#closeModal").hidden = false;
  }

  function openInfo(title, body) {
    modalTitle.textContent = title;
    const message = document.createElement("p");
    message.textContent = body;
    modalBody.replaceChildren(message);
    modal.classList.add("on");
  }

  async function apiRequest(url, options) {
    const requestOptions = { credentials: "same-origin", ...options };
    requestOptions.headers = { ...(requestOptions.headers || {}) };
    if (requestOptions.body && !(requestOptions.body instanceof FormData)) {
      requestOptions.headers["Content-Type"] = "application/json";
    }

    const response = await fetch(url, requestOptions);
    const contentType = response.headers.get("content-type") || "";
    let result = {};
    if (response.status !== 204) {
      if (!contentType.includes("application/json") &&
          !contentType.includes("+json")) {
        const error = new Error(
          "The API returned a non-JSON response. Refresh the page, and restart the server if the problem continues.",
        );
        error.status = response.status;
        throw error;
      }
      try {
        result = await response.json();
      } catch {
        const error = new Error("The API returned malformed JSON.");
        error.status = response.status;
        throw error;
      }
    }
    if (!response.ok) {
      const error = new Error(result.error || "The request failed.");
      error.code = result.code;
      error.status = response.status;
      if (error.code === "PASSWORD_CHANGE_REQUIRED") {
        requirePasswordChange();
      } else if (error.status === 401 && currentAdmin) {
        currentAdmin = null;
        passwordChangeRequired = false;
        document.body.classList.remove("admin-mode");
        ["adminDashboard", "managerDashboard", "financeDashboard", "registrarDashboard", "taxAssessmentDashboard"].forEach((id) => {
          $(`#${id}`).hidden = true;
        });
        openLoginModal();
        setAuthError("Your session expired. Please log in again.");
      }
      throw error;
    }
    return result;
  }

  function setAuthError(message) {
    const error = $("#authError");
    if (!error) return;
    error.textContent = message;
    error.hidden = !message;
  }

  function openLoginModal() {
    passwordChangeRequired = false;
    modal.classList.remove("is-required");
    $("#closeModal").hidden = false;
    modalTitle.textContent = "Login";
    modalBody.innerHTML = defaultLogin;
    modal.classList.add("on");
    $("#loginUsername").focus();
  }

  function openTaxpayerLoginModal() {
    passwordChangeRequired = false;
    modal.classList.remove("is-required");
    $("#closeModal").hidden = false;
    modalTitle.textContent = "Taxpayer login";
    modalBody.innerHTML = `
      <form id="taxpayerLoginForm">
        <label for="taxpayerTin">TIN number</label>
        <input id="taxpayerTin" name="tinNumber" required autocomplete="username">
        <label for="taxpayerPassword">Password</label>
        <input id="taxpayerPassword" name="password" type="password" required autocomplete="current-password">
        <p class="form-error" id="authError" role="alert" hidden></p>
        <button class="btn" type="submit">Login</button>
      </form>`;
    modal.classList.add("on");
    $("#taxpayerTin").focus();
  }

  function openTaxpayerSelfPasswordChange() {
    passwordChangeRequired = false;
    modal.classList.remove("is-required");
    $("#closeModal").hidden = false;
    modalTitle.textContent = "Change taxpayer password";
    modalBody.innerHTML = `
      <form id="taxpayerSelfChangePasswordForm">
        <label for="taxpayerCurrentPassword">Current password</label>
        <input id="taxpayerCurrentPassword" name="currentPassword" type="password" required autocomplete="current-password">
        <label for="taxpayerSelfNewPassword">New password (at least 12 characters)</label>
        <input id="taxpayerSelfNewPassword" name="newPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <label for="taxpayerSelfConfirmPassword">Confirm new password</label>
        <input id="taxpayerSelfConfirmPassword" name="confirmPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <p class="form-error" id="authError" role="alert" hidden></p>
        <button class="btn" type="submit">Save password</button>
      </form>`;
    modal.classList.add("on");
    $("#taxpayerSelfNewPassword").focus();
  }

  function requireTaxpayerPasswordChange() {
    passwordChangeRequired = true;
    modal.classList.add("is-required", "on");
    $("#closeModal").hidden = true;
    modalTitle.textContent = "Change taxpayer password";
    modalBody.innerHTML = `
      <form id="taxpayerChangePasswordForm">
        <p class="sub">Set a new password before opening your taxpayer portal.</p>
        <label for="taxpayerNewPassword">New password</label>
        <input id="taxpayerNewPassword" name="newPassword" type="password" minlength="12" maxlength="72" required>
        <label for="taxpayerConfirmPassword">Confirm new password</label>
        <input id="taxpayerConfirmPassword" name="confirmPassword" type="password" minlength="12" maxlength="72" required>
        <p class="form-error" id="authError" role="alert" hidden></p>
        <button class="btn" type="submit">Change password</button>
      </form>`;
  }

  function requirePasswordChange() {
    passwordChangeRequired = true;
    modal.classList.add("is-required", "on");
    $("#closeModal").hidden = true;
    modalTitle.textContent = "Change your password";
    modalBody.innerHTML = `
      <form id="changePasswordForm">
        <p class="sub">Set a new password before opening the administrator dashboard.</p>
        <label for="newPassword">New password (at least 12 characters; max 72 bytes)</label>
        <input id="newPassword" name="newPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <label for="confirmPassword">Confirm new password</label>
        <input id="confirmPassword" name="confirmPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <p class="form-error" id="authError" role="alert" hidden></p>
        <button class="btn" type="submit">Change password</button>
      </form>`;
    $("#newPassword").focus();
  }

  function showTemporaryPassword(label, password) {
    const message = $("#adminMessage");
    const code = document.createElement("code");
    code.textContent = password;
    message.replaceChildren(
      document.createTextNode(`${label} Temporary password (shown once): `),
      code,
    );
    message.hidden = false;
  }

  function formatDate(value) {
    return value
      ? new Date(value).toLocaleString(language === "am" ? "am-ET" : "en-GB")
      : "Never";
  }

  function formatNumber(value, options) {
    return Number(value).toLocaleString(
      language === "am" ? "am-ET" : "en-GB",
      options,
    );
  }

  function openSelfPasswordChange() {
    passwordChangeRequired = false;
    modal.classList.remove("is-required");
    $("#closeModal").hidden = false;
    modalTitle.textContent = "Change account password";
    modalBody.innerHTML = `
      <form id="selfChangePasswordForm">
        <p class="sub">Set a new password for your current staff account.</p>
        <label for="selfCurrentPassword">Current password</label>
        <input id="selfCurrentPassword" name="currentPassword" type="password" required autocomplete="current-password">
        <label for="selfNewPassword">New password (at least 12 characters)</label>
        <input id="selfNewPassword" name="newPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <label for="selfConfirmPassword">Confirm new password</label>
        <input id="selfConfirmPassword" name="confirmPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <p class="form-error" id="authError" role="alert" hidden></p>
        <button class="btn" type="submit">Save password</button>
      </form>`;
    modal.classList.add("on");
    $("#selfNewPassword").focus();
  }

  function roleLabel(role) {
    const labels = {
      system_administrator: "System Administrator",
      manager: "Manager",
      registrar_officer: "Registrar Officer",
      finance_officer: "Finance Officer",
      tax_assessment_officer: "Tax Assessment Officer",
      taxpayer: "Taxpayer",
    };
    return labels[role] || role;
  }

  function updateDashboardMenu(dashboard, name) {
    dashboard.querySelector("[data-dashboard-menu-name]").textContent =
      name || "Account";
  }

  function showDashboardOverview(dashboard) {
    dashboard
      .querySelectorAll("[data-dashboard-filter-hidden]")
      .forEach((section) =>
        section.removeAttribute("data-dashboard-filter-hidden"),
      );
    dashboard.classList.remove("dashboard-single-activity");
    dashboard.querySelector("[data-dashboard-back]").hidden = true;
  }

  function showDashboardActivity(dashboard, destination) {
    const activity =
      destination.closest(".dashboard-section") || destination;
    dashboard.querySelectorAll(".dashboard-section").forEach((section) => {
      if (section === activity || section.contains(activity)) {
        section.removeAttribute("data-dashboard-filter-hidden");
      } else {
        section.setAttribute("data-dashboard-filter-hidden", "");
      }
    });
    dashboard.classList.add("dashboard-single-activity");
    dashboard.querySelector("[data-dashboard-back]").hidden = false;
    activity.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function setupDashboardMenu(menu) {
    const panel = menu.querySelector(".dashboard-menu-panel");
    const identity = panel.querySelector(".dashboard-menu-identity");
    const closeButton = document.createElement("button");
    closeButton.className = "dashboard-menu-close";
    closeButton.type = "button";
    closeButton.setAttribute("aria-label", "Close dashboard menu");
    closeButton.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
    identity.append(closeButton);

    const backdrop = document.createElement("button");
    backdrop.className = "dashboard-menu-backdrop";
    backdrop.type = "button";
    backdrop.setAttribute("aria-label", "Close dashboard menu");
    menu.insertBefore(backdrop, panel);

    const updateMenuTop = () => {
      const header = document.querySelector("body > header");
      menu.style.setProperty(
        "--dashboard-menu-top",
        `${header.getBoundingClientRect().bottom}px`,
      );
    };
    const closeMenu = () => {
      menu.open = false;
      menu.querySelector("summary").focus({ preventScroll: true });
    };
    closeButton.addEventListener("click", closeMenu);
    backdrop.addEventListener("click", closeMenu);
    menu.addEventListener("toggle", () => {
      document.body.classList.toggle(
        "dashboard-menu-open",
        Boolean($(".dashboard-menu[open]")),
      );
      if (menu.open) {
        updateMenuTop();
        closeButton.focus({ preventScroll: true });
      } else {
        menu.style.removeProperty("--dashboard-menu-top");
      }
    });
    window.addEventListener("resize", () => {
      if (menu.open) updateMenuTop();
    });
  }

  function updateProfileMenu(dashboard, name, role, photoUrl) {
    dashboard.querySelector("[data-profile-name]").textContent =
      name || "Account";
    dashboard.querySelector("[data-profile-role]").textContent =
      roleLabel(role);
    const photo = dashboard.querySelector("[data-profile-photo]");
    if (photoUrl) {
      photo.src = photoUrl;
      photo.hidden = false;
    } else {
      photo.removeAttribute("src");
      photo.hidden = true;
    }
  }

  function createAccountAction(label, action, danger = false) {
    const button = document.createElement("button");
    button.className = "chip";
    button.type = "button";
    button.textContent = label;
    if (danger) button.className += " danger";
    button.addEventListener("click", async () => {
      if (danger && !window.confirm(`${label}? This action may be permanent.`)) return;
      button.disabled = true;
      try {
        await action();
        await loadAdminDashboard();
      } catch (error) {
        showToast(error.message);
      } finally {
        button.disabled = false;
      }
    });
    return button;
  }

  function accountAction(url, method) {
    return apiRequest(url, { method });
  }

  async function resetAccountPassword(account) {
    modalTitle.textContent = `Reset password — ${account.username}`;
    modalBody.innerHTML = `
      <form id="resetPasswordForm">
        <p class="sub">Set a new temporary password. It must be changed after the account owner logs in.</p>
        <label for="resetNewPassword">New password</label>
        <input id="resetNewPassword" name="newPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <label for="resetConfirmPassword">Confirm password</label>
        <input id="resetConfirmPassword" name="confirmPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <p class="form-error" id="authError" role="alert" hidden></p>
        <button class="btn" type="submit">Save password</button>
      </form>`;
    modalBody.dataset.resetAccountId = account.id;
    modal.classList.add("on");
    $("#resetNewPassword").focus();
  }

  function renderAdminAccounts(accounts) {
    const body = $("#adminAccounts");
    body.replaceChildren();
    const visibleAccounts = accounts.filter((account) =>
      accountFilter === "trash" ? account.is_trashed : !account.is_trashed,
    );
    if (!visibleAccounts.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 5;
      cell.textContent = accountFilter === "trash"
        ? "The trash is empty."
        : "No active system accounts.";
      row.append(cell);
      body.append(row);
      return;
    }
    visibleAccounts.forEach((account) => {
      const row = document.createElement("tr");
      const username = document.createElement("td");
      username.textContent = account.full_name
        ? `${account.full_name} (${account.username})`
        : account.username;
      const role = document.createElement("td");
      if (account.is_trashed) {
        role.textContent = roleLabel(account.role);
      } else {
        const roleSelect = document.createElement("select");
        roleSelect.setAttribute("aria-label", `Role for ${account.username}`);
        [["system_administrator", "System Administrator"], ["manager", "Manager"], ["registrar_officer", "Registrar Officer"], ["finance_officer", "Finance Officer"], ["tax_assessment_officer", "Tax Assessment Officer"]].forEach(([value, label]) => {
          const option = document.createElement("option");
          option.value = value;
          option.textContent = label;
          option.selected = account.role === value;
          roleSelect.append(option);
        });
        roleSelect.disabled = String(account.id) === String(currentAdmin.id);
        roleSelect.addEventListener("change", async () => {
          roleSelect.disabled = true;
          try {
            await apiRequest(`/api/admin/accounts/${encodeURIComponent(account.id)}/role`, {
              method: "PATCH",
              body: JSON.stringify({ role: roleSelect.value }),
            });
            await loadAdminDashboard();
          } catch (error) {
            showToast(error.message);
            roleSelect.disabled = false;
          }
        });
        role.append(roleSelect);
      }
      const status = document.createElement("td");
      status.textContent = account.is_trashed
        ? "In trash"
        : account.is_active ? "Active" : "Deactivated";
      const lastLogin = document.createElement("td");
      lastLogin.textContent = formatDate(account.last_login_at);
      const actions = document.createElement("td");
      const actionGroup = document.createElement("div");
      actionGroup.className = "admin-actions";

      if (account.is_trashed) {
        actionGroup.append(
          createAccountAction("Restore", () => accountAction(
            `/api/admin/accounts/${encodeURIComponent(account.id)}/restore`,
            "POST",
          )),
          createAccountAction("Delete permanently", () => accountAction(
            `/api/admin/accounts/${encodeURIComponent(account.id)}`,
            "DELETE",
          ), true),
        );
      } else {
        actionGroup.append(
          createAccountAction("View ID card", () => {
            window.open(
              localizedDocumentUrl(
                `/api/admin/accounts/${encodeURIComponent(account.id)}/id-card`,
              ),
              "_blank",
              "noopener,noreferrer",
            );
          }),
          createAccountAction("Reset password", () => resetAccountPassword(account)),
          createAccountAction(account.is_active ? "Deactivate" : "Activate", () => apiRequest(
            `/api/admin/accounts/${encodeURIComponent(account.id)}/status`,
            { method: "PATCH", body: JSON.stringify({ active: !account.is_active }) },
          ).then(loadAdminDashboard)),
          createAccountAction("Move to trash", () => accountAction(
            `/api/admin/accounts/${encodeURIComponent(account.id)}/trash`,
            "POST",
          ), true),
        );
      }
      actions.append(actionGroup);
      row.append(username, role, status, lastLogin, actions);
      body.append(row);
    });
  }

  function renderAdminActivity(activity) {
    const list = $("#adminActivity");
    list.replaceChildren();
    if (!activity.length) {
      const item = document.createElement("li");
      item.textContent = "No account activity yet.";
      list.append(item);
      return;
    }
    activity.forEach((entry) => {
      const item = document.createElement("li");
      const time = document.createElement("time");
      time.dateTime = entry.created_at;
      time.textContent = formatDate(entry.created_at);
      item.append(time, document.createTextNode(
        `${entry.action.replaceAll("_", " ")} — ${entry.target_username} (by ${entry.actor_username || "former administrator"})`,
      ));
      list.append(item);
    });
  }

  function renderOverview(overview) {
    const counts = overview.accounts;
    $("#statTotal").textContent = counts.total;
    $("#statActive").textContent = counts.active;
    $("#statInactive").textContent = counts.inactive;
    $("#statTrash").textContent = counts.trashed;
    $("#systemEnvironment").textContent =
      `${overview.system.environment} environment`;

    const roleCounts = [
      ["System Administrator", counts.system_administrators, "#14532d"],
      ["Manager", counts.managers, "#3b82f6"],
      ["Registrar Officer", counts.registrar_officers, "#f59e0b"],
      ["Finance Officer", counts.finance_officers, "#8b5cf6"],
      ["Tax Assessment Officer", counts.tax_assessment_officers, "#0f766e"],
    ];
    const totalRoles = roleCounts.reduce((sum, item) => sum + item[1], 0);
    let cursor = 0;
    const segments = roleCounts.map(([, count, color]) => {
      const start = cursor;
      cursor += totalRoles ? (count / totalRoles) * 100 : 0;
      return `${color} ${start}% ${cursor}%`;
    });
    $("#rolePie").style.background =
      totalRoles ? `conic-gradient(${segments.join(", ")})` : "conic-gradient(#dce6df 0 100%)";
    const legend = $("#roleLegend");
    legend.replaceChildren();
    roleCounts.forEach(([label, count, color]) => {
      const item = document.createElement("span");
      item.className = "legend-item";
      const dot = document.createElement("i");
      dot.style.background = color;
      item.append(dot, document.createTextNode(`${label}: ${count}`));
      legend.append(item);
    });

    const chart = $("#activityChart");
    chart.replaceChildren();
    const max = Math.max(1, ...overview.activity.map((entry) => entry.count));
    overview.activity.forEach((entry) => {
      const item = document.createElement("div");
      item.className = "bar-item";
      const bar = document.createElement("i");
      bar.style.height = `${Math.max(5, (entry.count / max) * 150)}px`;
      bar.title = `${entry.count} actions`;
      const label = document.createElement("span");
      label.textContent = new Date(entry.day).toLocaleDateString(
        language === "am" ? "am-ET" : "en-GB",
        {
        weekday: "short",
        },
      );
      item.append(bar, label);
      chart.append(item);
    });
  }

  async function loadAdminDashboard() {
    const [accountsResult, activityResult, overviewResult] = await Promise.all([
      apiRequest("/api/admin/accounts"),
      apiRequest("/api/admin/activity"),
      apiRequest("/api/admin/overview"),
    ]);
    renderAdminAccounts(accountsResult.accounts);
    renderAdminActivity(activityResult.activity);
    renderOverview(overviewResult);
  }

  async function loadAttendancePrompt(containerId) {
    const result = await apiRequest("/api/attendance/active");
    const container = $(`#${containerId}`);
    container.replaceChildren();
    container.hidden = !result.session;
    if (!result.session) return;
    if (result.record?.status === "pending") {
      const expires = new Date(result.session.expires_at).getTime();
      container.innerHTML = `<strong>${result.session.period} attendance is open</strong>
        <div id="${containerId}Countdown" class="attendance-countdown"></div>
        <button class="btn" type="button" id="${containerId}Present">I am present</button>`;
      $(`#${containerId}Present`).addEventListener("click", async () => {
        try {
          await apiRequest("/api/attendance/present", { method: "POST" });
          container.hidden = true;
          showToast("Attendance recorded as present.");
        } catch (error) {
          showToast(error.message);
          await loadAttendancePrompt(containerId);
        }
      });
      const countdown = $(`#${containerId}Countdown`);
      const timer = setInterval(async () => {
        const remaining = Math.max(0, expires - Date.now());
        const seconds = Math.ceil(remaining / 1000);
        countdown.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} remaining`;
        if (remaining <= 0) {
          clearInterval(timer);
          await loadAttendancePrompt(containerId);
        }
      }, 1000);
    } else if (result.record) {
      container.hidden = false;
      container.textContent = `Attendance status: ${result.record.status === "present" ? "Present" : "Absent"}`;
    }
  }

  function renderCategoryBars(containerId, items, valueKey = "total") {
    const container = $(`#${containerId}`);
    container.replaceChildren();
    if (!items.length) {
      container.textContent = "No data available.";
      return;
    }
    const max = Math.max(1, ...items.map((item) => Number(item[valueKey]) || 0));
    items.forEach((item) => {
      const value = Number(item[valueKey]) || 0;
      const row = document.createElement("div");
      row.className = "category-bar";
      const label = document.createElement("span");
      label.textContent = item.tax_category || item.role;
      const track = document.createElement("i");
      track.style.width = `${Math.max(3, (value / max) * 100)}%`;
      track.style.display = "block";
      const amount = document.createElement("b");
      amount.textContent = `${formatNumber(value)} ETB`;
      row.append(label, track, amount);
      container.append(row);
    });
  }

  async function renderRoleActivity(containerId) {
    const container = $(`#${containerId}`);
    if (!container) return;
    try {
      const result = await apiRequest("/api/role/activity");
      container.replaceChildren();
      if (!result.activity.length) {
        const item = document.createElement("li");
        item.textContent = "No role activity recorded yet.";
        container.append(item);
        return;
      }
      result.activity.forEach((entry) => {
        const item = document.createElement("li");
        const time = document.createElement("time");
        time.dateTime = entry.created_at;
        time.textContent = formatDate(entry.created_at);
        item.append(time, document.createTextNode(
          `${entry.action.replaceAll("_", " ")} — ${entry.target_username}
           (${entry.actor_username || "former user"})`,
        ));
        container.append(item);
      });
    } catch (error) {
      showToast(error.message);
    }
  }

  function openTaxpayerIdCard(taxpayer, temporaryPassword) {
    const photo = taxpayer.photo_path
      ? `<img class="issued-card-photo" src="${taxpayer.photo_path}" alt="Taxpayer profile photo">`
      : `<div class="issued-card-photo issued-card-photo-empty">No Photo</div>`;
    modalTitle.textContent = "Taxpayer ID / License Card";
    modalBody.innerHTML = `
      <article class="issued-taxpayer-card">
        <div class="issued-card-head"><strong>South Ethiopia Gofa Zone Sawla City Administration Mehal Ketema Kebele Tax Center</strong><span>TAXPAYER IDENTIFICATION</span></div>
        <div class="issued-card-body">
          ${photo}
          <div>
            <h3>${taxpayer.organization_name || ""}</h3>
            <p><b>Owner:</b> ${taxpayer.owner_name || ""}</p>
            <p><b>License:</b> ${taxpayer.license_number || ""}</p>
            <p><b>TIN:</b> ${taxpayer.tin_number || ""}</p>
            <p><b>Tax category:</b> ${taxpayer.tax_category || ""}</p>
            <p><b>Daily income:</b> ${taxpayer.daily_income === null || taxpayer.daily_income === undefined ? "Not assigned" : `${formatNumber(taxpayer.daily_income)} ETB`}</p>
            ${temporaryPassword ? `<p class="issued-card-password"><b>Temporary password:</b> ${temporaryPassword}</p>` : ""}
          </div>
        </div>
        <button class="btn" type="button" id="printIssuedCard">Print card</button>
      </article>`;
    modal.classList.add("on");
    $("#printIssuedCard").addEventListener("click", () => window.print());
  }

  function openPaymentModal(taxpayer) {
    modalTitle.textContent = `Record payment — ${taxpayer.organization_name}`;
    modalBody.innerHTML = `
      <form id="paymentForm">
        <label>Tax category</label>
        <input name="taxCategory" required value="${taxpayer.tax_category}">
        <label>Amount (ETB)</label>
        <input name="amount" type="number" min="0.01" step="0.01" required>
        <label>Payment method</label>
        <select name="paymentMethod" required>
          <option value="Telebirr">Telebirr</option>
          <option value="M-PESA">M-PESA</option>
          <option value="CBE Birr">CBE Birr</option>
          <option value="Bank of Abyssinia">BOA</option>
          <option value="Awash Bank">Awash</option>
        </select>
        <p class="form-error" id="authError" role="alert" hidden></p>
        <button class="btn" type="submit">Record payment</button>
      </form>`;
    modal.classList.add("on");
    modalBody.dataset.paymentTaxpayerId = taxpayer.id;
  }

  let managerTaxConfiguration;

  function setSelectOptions(selector, items, placeholder, label = (item) => item.name) {
    const select = $(selector);
    if (!select) return;
    select.replaceChildren(new Option(placeholder, ""));
    items.forEach((item) => select.add(new Option(label(item), item.id)));
  }

  function addConfigCell(row, value) {
    const cell = document.createElement("td");
    cell.textContent = value === null || value === undefined ? "—" : String(value);
    row.append(cell);
    return cell;
  }

  function addConfigAction(cell, label, action, danger = false) {
    const button = document.createElement("button");
    button.className = danger ? "chip danger" : "chip";
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await action();
        await loadManagerTaxConfiguration();
      } catch (error) {
        showToast(error.message);
      } finally {
        button.disabled = false;
      }
    });
    cell.append(button);
  }

  async function changeTaxConfigStatus(url, payload, method = "POST") {
    if (
      method === "PATCH" &&
      payload.isActive === false &&
      !window.confirm("Remove this item from future registration and assessment choices? Existing records and history will be retained.")
    ) return;
    const reason = window.prompt("Enter the official reason for this configuration change:");
    if (!reason || !reason.trim()) return;
    await apiRequest(url, {
      method,
      body: JSON.stringify({ ...payload, reason: reason.trim() }),
    });
    showToast("Configuration updated and audit history recorded.");
  }

  async function renameTaxConfigItem(url, label) {
    const name = window.prompt(`Enter the new ${label} name:`);
    if (!name || !name.trim()) return;
    const reason = window.prompt("Enter the reason for this rename:");
    if (!reason || !reason.trim()) return;
    await apiRequest(url, {
      method: "PATCH",
      body: JSON.stringify({ name: name.trim(), reason: reason.trim() }),
    });
    showToast("Name updated and audit history recorded.");
  }

  function renderTaxConfiguration(data) {
    const kebeles = data.kebeles.filter((item) => item.is_active);
    const areas = data.businessAreas.filter((item) => item.is_active);
    const categories = data.taxCategories.filter((item) => item.is_active);
    const types = data.businessTypes.filter((item) => item.is_active);
    const conditions = data.businessConditions.filter((item) => item.is_active);

    setSelectOptions("#configAreaKebele", kebeles, "Select kebele");
    setSelectOptions("#incomeKebele", kebeles, "Select kebele");
    setSelectOptions("#incomeCondition", conditions, "Select condition");
    setSelectOptions("#configTypeCategory", categories, "Select category");
    setSelectOptions("#incomeCategory", categories, "Select category");
    setSelectOptions("#bracketCategory", categories, "Select category");
    setSelectOptions("#adjustmentCategory", categories, "All categories", (item) => item.name);
    setSelectOptions("#taxpayerKebele", kebeles, "Select kebele");
    setSelectOptions("#taxpayerBusinessCondition", conditions, "Select condition");
    setSelectOptions("#taxpayerCategory", categories, "Select category");

    const updateAreaOptions = (kebeleSelector, areaSelector) => {
      const kebeleId = $(kebeleSelector).value;
      setSelectOptions(
        areaSelector,
        areas.filter((area) => String(area.kebele_id) === kebeleId),
        "Select business area",
      );
    };
    updateAreaOptions("#incomeKebele", "#incomeArea");
    updateAreaOptions("#taxpayerKebele", "#taxpayerBusinessArea");
    const updateTypeOptions = (categorySelector, typeSelector) => {
      const categoryId = $(categorySelector).value;
      setSelectOptions(
        typeSelector,
        types.filter((type) => String(type.tax_category_id) === categoryId),
        "Select business type",
      );
    };
    updateTypeOptions("#incomeCategory", "#incomeBusinessType");
    updateTypeOptions("#taxpayerCategory", "#taxpayerBusinessType");

    const locationRows = $("#taxLocationRows");
    locationRows.replaceChildren();
    data.kebeles.forEach((kebele) => {
      const row = document.createElement("tr");
      addConfigCell(row, kebele.name);
      addConfigCell(row, "All business areas");
      addConfigCell(row, kebele.is_active ? "Active" : "Inactive");
      const actions = addConfigCell(row, "");
      addConfigAction(
        actions,
        kebele.is_active ? "Remove" : "Restore",
        () => changeTaxConfigStatus(
          `/api/manager/tax-config/kebeles/${kebele.id}`,
          { isActive: !kebele.is_active },
          "PATCH",
        ),
        kebele.is_active,
      );
      addConfigAction(actions, "Edit", () => renameTaxConfigItem(
        `/api/manager/tax-config/kebeles/${kebele.id}`,
        "kebele",
      ));
      locationRows.append(row);
      data.businessAreas
        .filter((area) => String(area.kebele_id) === String(kebele.id))
        .forEach((area) => {
          const areaRow = document.createElement("tr");
          addConfigCell(areaRow, kebele.name);
          addConfigCell(areaRow, area.name);
          addConfigCell(areaRow, area.is_active ? "Active" : "Inactive");
          const areaActions = addConfigCell(areaRow, "");
          addConfigAction(
            areaActions,
            area.is_active ? "Remove" : "Restore",
            () => changeTaxConfigStatus(
              `/api/manager/tax-config/business-areas/${area.id}`,
              { isActive: !area.is_active },
              "PATCH",
            ),
            area.is_active,
          );
          addConfigAction(areaActions, "Edit", () => renameTaxConfigItem(
            `/api/manager/tax-config/business-areas/${area.id}`,
            "business area",
          ));
          locationRows.append(areaRow);
        });
    });

    const categoryRows = $("#taxCategoryRows");
    categoryRows.replaceChildren();
    data.taxCategories.forEach((category) => {
      const row = document.createElement("tr");
      addConfigCell(row, category.name);
      addConfigCell(row, category.is_active ? "Active" : "Inactive");
      const actions = addConfigCell(row, "");
      addConfigAction(
        actions,
        category.is_active ? "Remove" : "Restore",
        () => changeTaxConfigStatus(
          `/api/manager/tax-config/categories/${category.id}`,
          { isActive: !category.is_active },
          "PATCH",
        ),
        category.is_active,
      );
      addConfigAction(actions, "Edit", () => renameTaxConfigItem(
        `/api/manager/tax-config/categories/${category.id}`,
        "category",
      ));
      categoryRows.append(row);
    });
    data.businessTypes.forEach((type) => {
      const row = document.createElement("tr");
      addConfigCell(row, `${type.tax_category_name} · ${type.name}`);
      addConfigCell(row, type.is_active ? "Active" : "Inactive");
      const actions = addConfigCell(row, "");
      addConfigAction(
        actions,
        type.is_active ? "Remove" : "Restore",
        () => changeTaxConfigStatus(
          `/api/manager/tax-config/business-types/${type.id}`,
          { isActive: !type.is_active },
          "PATCH",
        ),
        type.is_active,
      );
      addConfigAction(actions, "Edit", () => renameTaxConfigItem(
        `/api/manager/tax-config/business-types/${type.id}`,
        "business type",
      ));
      categoryRows.append(row);
    });

    const conditionRows = $("#businessConditionRows");
    conditionRows.replaceChildren();
    data.businessConditions.forEach((condition) => {
      const row = document.createElement("tr");
      addConfigCell(row, condition.name);
      addConfigCell(row, condition.is_active ? "Active" : "Inactive");
      const actions = addConfigCell(row, "");
      addConfigAction(
        actions,
        condition.is_active ? "Remove" : "Restore",
        () => changeTaxConfigStatus(
          `/api/manager/tax-config/business-conditions/${condition.id}`,
          { isActive: !condition.is_active },
          "PATCH",
        ),
        condition.is_active,
      );
      addConfigAction(actions, "Edit", () => renameTaxConfigItem(
        `/api/manager/tax-config/business-conditions/${condition.id}`,
        "business condition",
      ));
      conditionRows.append(row);
    });

    const incomeRows = $("#incomeStandardRows");
    incomeRows.replaceChildren();
    data.incomeStandards.forEach((standard) => {
      const row = document.createElement("tr");
      addConfigCell(row, `${standard.kebele_name} · ${standard.business_area_name} · ${standard.business_condition_name} · ${standard.tax_category_name} · ${standard.business_type_name}`);
      addConfigCell(row, `${formatNumber(standard.daily_income)} ETB`);
      addConfigCell(row, `${standard.effective_from} – ${standard.effective_to || "No end date"}`);
      addConfigCell(row, `${standard.approval_status}${standard.is_active ? "" : " · inactive"}`);
      addConfigCell(row, `${standard.assessment_count} assessments · ${standard.taxpayer_count} taxpayers · created by ${standard.created_by_username}${standard.approved_by_username ? ` · approved by ${standard.approved_by_username}` : ""}`);
      const actions = addConfigCell(row, "");
      if (standard.approval_status === "pending" && standard.is_active) {
        addConfigAction(actions, "Approve", () => changeTaxConfigStatus(
          `/api/manager/tax-config/income-standards/${standard.id}/approve`,
          {},
        ));
      }
      if (standard.is_active) {
        addConfigAction(actions, "Deactivate", () => changeTaxConfigStatus(
          `/api/manager/tax-config/income-standards/${standard.id}/deactivate`,
          {},
        ), true);
      }
      incomeRows.append(row);
    });

    const pendingRows = $("#pendingTaxAssessmentRows");
    pendingRows.replaceChildren();
    data.pendingAssessments.forEach((assessment) => {
      const row = document.createElement("tr");
      addConfigCell(row, assessment.organization_name);
      addConfigCell(row, assessment.tin_number);
      addConfigCell(row, assessment.tax_category_name || "—");
      addConfigCell(row, assessment.assessment_effective_date);
      addConfigCell(row, assessment.assessment_period);
      const actions = addConfigCell(row, "");
      if (assessment.can_assess) {
        addConfigAction(actions, "Create immutable assessment", () =>
          changeTaxConfigStatus(
            `/api/manager/tax-assessments/${assessment.id}/assess`,
            {},
          ));
      } else {
        actions.textContent = "No approved bracket set applies to this date";
      }
      pendingRows.append(row);
    });

    const bracketRows = $("#taxBracketRows");
    bracketRows.replaceChildren();
    data.taxBracketSets.forEach((set) => {
      const row = document.createElement("tr");
      addConfigCell(row, set.tax_category_name);
      addConfigCell(row, set.rule_reference);
      addConfigCell(row, `${set.effective_from} – ${set.effective_to || "No end date"}`);
      addConfigCell(row, `${set.approval_status}${set.is_active ? "" : " · inactive"}`);
      addConfigCell(row, `${set.assessment_count} assessments · created by ${set.created_by_username}${set.approved_by_username ? ` · approved by ${set.approved_by_username}` : ""}`);
      const actions = addConfigCell(row, "");
      if (set.approval_status === "pending" && set.is_active) {
        addConfigAction(actions, "Approve", () => changeTaxConfigStatus(
          `/api/manager/tax-config/tax-bracket-sets/${set.id}/approve`,
          {},
        ));
      }
      if (set.is_active) {
        addConfigAction(actions, "Deactivate", () => changeTaxConfigStatus(
          `/api/manager/tax-config/tax-bracket-sets/${set.id}/deactivate`,
          {},
        ), true);
      }
      bracketRows.append(row);
    });

    const adjustmentRows = $("#taxAdjustmentRows");
    adjustmentRows.replaceChildren();
    data.adjustmentRules.forEach((rule) => {
      const row = document.createElement("tr");
      addConfigCell(row, `${rule.name}${rule.tax_category_name ? ` · ${rule.tax_category_name}` : " · all categories"}`);
      addConfigCell(row, rule.adjustment_type);
      addConfigCell(row, rule.calculation_type === "percentage" ? `${rule.amount}%` : `${rule.amount} ETB`);
      addConfigCell(row, `${rule.approval_status}${rule.is_active ? "" : " · inactive"}`);
      const actions = addConfigCell(row, "");
      if (rule.approval_status === "pending" && rule.is_active) {
        addConfigAction(actions, "Approve", () => changeTaxConfigStatus(
          `/api/manager/tax-config/adjustment-rules/${rule.id}/approve`,
          {},
        ));
      }
      if (rule.is_active) {
        addConfigAction(actions, "Deactivate", () => changeTaxConfigStatus(
          `/api/manager/tax-config/adjustment-rules/${rule.id}/deactivate`,
          {},
        ), true);
      }
      adjustmentRows.append(row);
    });

    const auditRows = $("#configurationAuditRows");
    auditRows.replaceChildren();
    data.auditHistory.forEach((history) => {
      const row = document.createElement("tr");
      addConfigCell(row, formatDate(history.created_at));
      addConfigCell(row, history.staff_username || `Staff #${history.staff_user_id}`);
      addConfigCell(row, `${history.entity_type} #${history.entity_id}`);
      addConfigCell(row, history.action);
      addConfigCell(row, history.reason);
      auditRows.append(row);
    });
  }

  async function loadManagerTaxConfiguration() {
    managerTaxConfiguration = await apiRequest("/api/manager/tax-config");
    renderTaxConfiguration(managerTaxConfiguration);
  }

  async function loadManagerAnnouncements() {
    const result = await apiRequest("/api/announcements");
    const approvedTitles = $("#approvedTaxLawTitles");
    approvedTitles.replaceChildren(
      ...result.approvedLegalSourceTitles.map((title) => {
        const option = document.createElement("option");
        option.value = title;
        return option;
      }),
    );
    const list = $("#managerAnnouncementList");
    list.replaceChildren();
    if (!result.announcements.length) {
      const item = document.createElement("li");
      item.textContent = "No news has been published.";
      list.append(item);
      return;
    }
    result.announcements.forEach((announcement) => {
      const item = document.createElement("li");
      const title = document.createElement("strong");
      title.textContent = announcement.title;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "chip danger";
      remove.textContent = "Delete";
      remove.addEventListener("click", async () => {
        remove.disabled = true;
        try {
          await apiRequest(
            `/api/manager/announcements/${encodeURIComponent(announcement.id)}`,
            { method: "DELETE" },
          );
          await Promise.all([loadManagerAnnouncements(), loadPublicAnnouncements()]);
          showToast("News post deleted.");
        } catch (error) {
          showToast(error.message);
          remove.disabled = false;
        }
      });
      item.append(title, document.createTextNode(` · ${formatDate(announcement.created_at)} `), remove);
      list.append(item);
    });
  }

  function renderManagerTaxCollectionConfig(data) {
    const configuration = data.configuration;
    $("#managerTaxCollectionPeriod").value =
      configuration?.period || data.period || "annual";
    $("#managerTaxCollectionStartDate").value =
      configuration?.startDate || "";
    $("#managerTaxCollectionEndDate").value =
      configuration?.endDate || "";
    $("#managerTaxPenaltyGraceDays").value =
      configuration ? String(configuration.graceDays) : "";
    $("#managerTaxPenaltyDailyRate").value =
      configuration ? String(configuration.dailyPenaltyRatePercent) : "";
    $("#managerTaxPenaltyCap").value =
      configuration ? String(configuration.penaltyCapAmount) : "";

    const statusMessages = {
      unconfigured: "Collection settings are not configured.",
      disabled: "Collection is disabled by the manager.",
      scheduled: "Collection is scheduled to open.",
      open: "Collection is open.",
      overdue:
        "The collection deadline has passed. Outstanding amounts remain payable; late penalties apply after the grace period.",
    };
    $("#managerTaxCollectionStatus").textContent =
      statusMessages[data.status] || statusMessages.unconfigured;
  }

  async function loadManagerTaxCollectionConfig() {
    const data = await apiRequest("/api/manager/tax-collection-config");
    renderManagerTaxCollectionConfig(data);
  }

  async function loadManagerDashboard() {
    const data = await apiRequest("/api/role/dashboard");
    await renderRoleActivity("managerActivityList");
    try {
      await loadManagerTaxCollectionConfig();
    } catch (error) {
      showToast(error.message);
    }
    try {
      const attendance = await apiRequest("/api/attendance/active");
      const attendanceList = $("#managerAttendance");
      attendanceList.replaceChildren();
      if (!attendance.session) {
        attendanceList.textContent = "No active attendance request.";
      } else {
        attendance.records.forEach((record) => {
          const row = document.createElement("div");
          row.className = "attendance-person";
          row.innerHTML =
            `<span>${record.full_name || record.username} · ${roleLabel(record.role)}</span><strong>${record.status}</strong>`;
          attendanceList.append(row);
        });
      }
    } catch (error) {
      showToast(error.message);
    }
    const staffList = $("#managerStaffList");
    staffList.replaceChildren();
    data.staffByRole.forEach((item) => {
      const row = document.createElement("li");
      row.textContent = `${roleLabel(item.role)}: ${item.count}`;
      staffList.append(row);
    });
    $("#managerDailyReports").innerHTML =
      `<div class="attendance-person"><span>Registered taxpayers</span><strong>${data.collectionsToday.taxpayers}</strong></div>`;
    renderCategoryBars("managerCategoryChart", [
      { role: "Present", total: data.latestAttendance.present },
      { role: "Absent", total: data.latestAttendance.absent },
      { role: "Pending", total: data.latestAttendance.pending },
    ]);
    await loadManagerAnnouncements();
  }

  async function loadFinanceDashboard() {
    const data = await apiRequest("/api/role/dashboard");
    await renderRoleActivity("financeActivityList");
    $("#financeTotal").textContent =
      `${formatNumber(data.summary.total)} ETB`;
    $("#financePayments").textContent = data.summary.payments;
    $("#financeTaxpayers").textContent = data.taxpayers.length;
    $("#financeUnpaid").textContent =
      data.taxpayers.filter((item) => Number(item.paid) <= 0).length;
    const rows = $("#financeTaxpayerRows");
    rows.replaceChildren();
    data.taxpayers.forEach((taxpayer) => {
      const row = document.createElement("tr");
      row.innerHTML =
        `<td>${taxpayer.organization_name}</td><td>${taxpayer.tin_number}</td>
         <td>${taxpayer.tax_category}</td><td>${formatNumber(taxpayer.paid)} ETB</td>
         <td><button class="chip" type="button">Record payment</button></td>`;
      row.querySelector("button").addEventListener("click", () => {
        openPaymentModal(taxpayer);
      });
      rows.append(row);
    });
    renderCategoryBars("financeCategoryChart", data.categories);
    await loadAttendancePrompt("financeAttendance");
  }

  let registrationOptions = null;
  let editAssessmentPreviewRequest = 0;
  let currentRegistrarEdit = null;
  let originalEditClassification = null;
  const BUSINESS_AREA_ORDER = [
    "Main Market",
    "Main Roadside",
    "Inner Market",
    "City Center",
    "Residential Area",
    "Peripheral Area",
  ];
  const BUSINESS_TYPE_ORDER = [
    "Grocery Shop",
    "Clothing Shop",
    "Shoe Shop",
    "Electronics Shop",
    "Building Materials Shop",
    "Hardware Shop",
    "Wholesale Shop",
    "Retail Shop",
    "Cosmetics Shop",
    "Stationery Shop",
    "Restaurant",
    "Café",
    "Bar",
    "Hotel",
    "Bakery",
    "Barber Shop",
    "Beauty Salon",
    "Tailoring Shop",
    "Garage",
    "Car Wash",
    "Internet Café",
    "Pharmacy",
    "Clinic",
    "Printing Service",
    "Transport Service",
    "Furniture Production",
    "Metal Workshop",
    "Food Processing",
    "Garment Production",
  ];

  function updateRegistrationAreas(
    kebeleSelector = "#taxpayerKebele",
    areaSelector = "#taxpayerBusinessArea",
  ) {
    if (!registrationOptions) return;
    const kebeleId = $(kebeleSelector).value;
    const areaSelect = $(areaSelector);
    const previousAreaName = areaSelect.selectedOptions[0]?.textContent;
    if (!kebeleId) {
      setSelectOptions(
        areaSelector,
        BUSINESS_AREA_ORDER.map((name) => ({ id: name, name })),
        "Select business area",
      );
      if (BUSINESS_AREA_ORDER.includes(previousAreaName)) {
        areaSelect.value = previousAreaName;
      }
      return;
    }
    const areaOrder = new Map(BUSINESS_AREA_ORDER.map((name, index) => [name, index]));
    const areas = registrationOptions.businessAreas
      .filter((area) => String(area.kebele_id) === kebeleId)
      .sort((left, right) =>
        (areaOrder.get(left.name) ?? BUSINESS_AREA_ORDER.length)
          - (areaOrder.get(right.name) ?? BUSINESS_AREA_ORDER.length)
        || left.name.localeCompare(right.name));
    setSelectOptions(
      areaSelector,
      areas,
      "Select business area",
    );
    const selectedArea = areas.find((area) => area.name === previousAreaName);
    if (selectedArea) {
      areaSelect.value = String(selectedArea.id);
    }
  }

  function updateRegistrationBusinessTypes(typeSelector = "#taxpayerBusinessType") {
    if (!registrationOptions) return;
    const typeOrder = new Map(BUSINESS_TYPE_ORDER.map((name, index) => [name, index]));
    const businessTypes = [...registrationOptions.businessTypes].sort((left, right) =>
      (typeOrder.get(left.name) ?? BUSINESS_TYPE_ORDER.length)
        - (typeOrder.get(right.name) ?? BUSINESS_TYPE_ORDER.length)
      || left.name.localeCompare(right.name));
    setSelectOptions(
      typeSelector,
      businessTypes,
      "Select business type",
    );
  }

  function syncRegistrationCategory(categorySelector, typeSelector) {
    if (!registrationOptions) return;
    const selectedType = registrationOptions.businessTypes.find(
      (type) => String(type.id) === $(typeSelector).value,
    );
    if (selectedType) {
      $(categorySelector).value = String(selectedType.tax_category_id);
    }
  }

  function clearMismatchedRegistrationType(categorySelector, typeSelector) {
    if (!registrationOptions) return;
    const selectedType = registrationOptions.businessTypes.find(
      (type) => String(type.id) === $(typeSelector).value,
    );
    if (selectedType && String(selectedType.tax_category_id) !== $(categorySelector).value) {
      $(typeSelector).value = "";
    }
  }

  function selectCurrentOption(selector, id, label) {
    const select = $(selector);
    const value = String(id || "");
    if (!value) return;
    if (![...select.options].some((option) => option.value === value)) {
      select.add(new Option(`${label || "Current selection"} (inactive)`, value));
    }
    select.value = value;
  }

  function editClassificationValues() {
    return {
      kebeleId: $("#editKebele").value,
      businessAreaId: $("#editBusinessArea").value,
      businessConditionId: $("#editBusinessCondition").value,
      taxCategoryId: $("#editCategory").value,
      businessTypeId: $("#editBusinessType").value,
    };
  }

  function editClassificationChanged() {
    if (!originalEditClassification) return false;
    return Object.entries(editClassificationValues()).some(
      ([field, value]) => value !== originalEditClassification[field],
    );
  }

  function updateRegistrarEditSaveButton() {
    const review = $("#registrarEditAssessmentReviewed");
    const submit = $("#registrarEditForm").querySelector('button[type="submit"]');
    submit.disabled = review.required && (review.disabled || !review.checked);
  }

  async function refreshEditDailyIncomePreview() {
    const requestId = ++editAssessmentPreviewRequest;
    const reviewPanel = $("#registrarEditAssessmentReview");
    const review = $("#registrarEditAssessmentReviewed");
    const message = $("#registrarEditAssessmentMessage");
    const submit = $("#registrarEditForm").querySelector('button[type="submit"]');
    const classificationChanged = editClassificationChanged();
    submit.textContent = classificationChanged
      ? "Save and apply reassessment"
      : "Save taxpayer changes";
    review.checked = false;
    review.disabled = true;
    review.required = classificationChanged;
    $("#registrarEditAssessmentStandardId").value = "";
    $("#registrarEditAssessmentStandardVersion").value = "";
    submit.disabled = classificationChanged;
    if (!classificationChanged) {
      reviewPanel.hidden = true;
      return;
    }
    reviewPanel.hidden = false;

    const criteria = editClassificationValues();
    if (Object.values(criteria).some((value) => !value)) {
      message.textContent =
        "Complete all classification fields to preview the approved daily-income assessment.";
      return;
    }
    message.textContent = "Looking up the approved daily-income rule…";
    try {
      const result = await apiRequest("/api/taxpayer-registration/daily-income-preview", {
        method: "POST",
        body: JSON.stringify(criteria),
      });
      if (
        requestId !== editAssessmentPreviewRequest ||
        !currentRegistrarEdit
      ) return;
      $("#registrarEditAssessmentStandardId").value =
        String(result.assessmentStandardId);
      $("#registrarEditAssessmentStandardVersion").value =
        String(result.version);
      message.textContent =
        `Current daily income: ${formatNumber(currentRegistrarEdit.daily_income || 0)} ETB. New daily income: ${formatNumber(result.dailyIncome)} ETB under ${result.ruleReference}, effective ${result.effectiveFrom}${result.effectiveTo ? ` to ${result.effectiveTo}` : ""}.`;
      review.disabled = false;
      updateRegistrarEditSaveButton();
    } catch (error) {
      if (requestId !== editAssessmentPreviewRequest) return;
      message.textContent = error.message;
    }
  }

  function openRegistrarEditForm(taxpayer) {
    currentRegistrarEdit = taxpayer;
    originalEditClassification = {
      kebeleId: String(taxpayer.kebele_id || ""),
      businessAreaId: String(taxpayer.business_area_id || ""),
      businessConditionId: String(taxpayer.business_condition_id || ""),
      taxCategoryId: String(taxpayer.tax_category_id || ""),
      businessTypeId: String(taxpayer.business_type_id || ""),
    };
    const form = $("#registrarEditForm");
    form.reset();
    $("#editOrganizationName").value = taxpayer.organization_name || "";
    $("#editOwnerName").value = taxpayer.owner_name || "";
    $("#editTinNumber").value = taxpayer.tin_number || "";
    $("#editFaydaNumber").value = taxpayer.fayda_number || "";
    $("#editPhone").value = taxpayer.phone || "";
    $("#editAddress").value = taxpayer.address || "";
    setSelectOptions("#editKebele", registrationOptions.kebeles, "Select kebele");
    setSelectOptions(
      "#editBusinessCondition",
      registrationOptions.businessConditions,
      "Select condition",
    );
    setSelectOptions("#editCategory", registrationOptions.taxCategories, "Select category");
    $("#editKebele").value = originalEditClassification.kebeleId;
    updateRegistrationAreas("#editKebele", "#editBusinessArea");
    selectCurrentOption("#editKebele", taxpayer.kebele_id, taxpayer.kebele_name);
    selectCurrentOption(
      "#editBusinessArea",
      taxpayer.business_area_id,
      taxpayer.business_area_name,
    );
    selectCurrentOption(
      "#editBusinessCondition",
      taxpayer.business_condition_id,
      taxpayer.business_condition_name,
    );
    $("#editBusinessCondition").value = originalEditClassification.businessConditionId;
    $("#editCategory").value = originalEditClassification.taxCategoryId;
    updateRegistrationBusinessTypes("#editBusinessType");
    selectCurrentOption(
      "#editCategory",
      taxpayer.tax_category_id,
      taxpayer.tax_category_name || taxpayer.tax_category,
    );
    selectCurrentOption(
      "#editBusinessType",
      taxpayer.business_type_id,
      taxpayer.business_type_name,
    );
    $("#editBusinessType").value = originalEditClassification.businessTypeId;
    $("#registrarEditAssessmentReview").hidden = true;
    $("#registrarEditAssessmentMessage").textContent = "";
    const documentList = $("#registrarEditCurrentDocuments");
    documentList.replaceChildren();
    [
      ["Photo", taxpayer.photo_path],
      ["TIN document", taxpayer.tin_document_path],
      ["Fayda document", taxpayer.fayda_document_path],
      ["Kebele / landlord document", taxpayer.kebele_document_path],
      ["Organization form", taxpayer.organization_document_path],
    ].forEach(([label, path]) => {
      if (!path) return;
      const link = document.createElement("a");
      link.href = path;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = `Current ${label}`;
      documentList.append(link);
    });
    if (!documentList.childElementCount) {
      documentList.textContent = "No registration documents currently on file.";
    }
    $("#registrarEditPanel").hidden = false;
    $("#registrarEditPanel").scrollIntoView({ behavior: "smooth", block: "start" });
    refreshEditDailyIncomePreview();
  }

  async function loadRegistrarDashboard() {
    const roleData = await apiRequest("/api/role/dashboard");
    await renderRoleActivity("registrarActivityList");
    $("#registrarTotal").textContent = roleData.summary.total;
    $("#registrarActive").textContent = roleData.summary.active;
    $("#registrarInactive").textContent = roleData.summary.inactive;
    const taxpayerData = await apiRequest("/api/taxpayers");
    $("#registrarEditPanel").hidden = true;
    currentRegistrarEdit = null;
    originalEditClassification = null;
    const today = new Date().toISOString().slice(0, 10);
    $("#registrarToday").textContent =
      taxpayerData.taxpayers.filter((item) => item.created_at?.slice(0, 10) === today).length;
    registrationOptions = await apiRequest("/api/taxpayer-registration/options");
    setSelectOptions("#taxpayerKebele", registrationOptions.kebeles, "Select kebele");
    setSelectOptions(
      "#taxpayerBusinessCondition",
      registrationOptions.businessConditions,
      "Select condition",
    );
    setSelectOptions("#taxpayerCategory", registrationOptions.taxCategories, "Select category");
    updateRegistrationAreas();
    updateRegistrationBusinessTypes();
    const rows = $("#registrarTaxpayerRows");
    rows.replaceChildren();
    taxpayerData.taxpayers.forEach((taxpayer) => {
      const row = document.createElement("tr");
      const documents = [
        taxpayer.tin_document_path,
        taxpayer.fayda_document_path,
        taxpayer.kebele_document_path,
        taxpayer.organization_document_path,
      ].filter(Boolean).length;
      [
        taxpayer.organization_name,
        taxpayer.owner_name,
        taxpayer.tin_number,
        taxpayer.tax_category,
        taxpayer.status,
        `${documents}/4`,
      ].forEach((value) => {
        const cell = document.createElement("td");
        cell.textContent = value || "—";
        row.append(cell);
      });
      const cardCell = document.createElement("td");
      const cardButton = document.createElement("button");
      cardButton.className = "chip";
      cardButton.type = "button";
      cardButton.textContent = "View card";
      cardButton.addEventListener("click", () => {
        window.open(
          localizedDocumentUrl(
            `/api/taxpayers/${encodeURIComponent(taxpayer.id)}/license-card`,
          ),
          "_blank",
          "noopener,noreferrer",
        );
      });
      cardCell.append(cardButton);
      row.append(cardCell);
      const actionsCell = document.createElement("td");
      const editButton = document.createElement("button");
      editButton.className = "chip";
      editButton.type = "button";
      editButton.textContent = "Edit";
      editButton.addEventListener("click", () => openRegistrarEditForm(taxpayer));
      actionsCell.append(editButton);
      row.append(actionsCell);
      rows.append(row);
    });
    await loadAttendancePrompt("registrarAttendance");
  }

  let selectedAssessmentTin = "";

  function appendTaxpayerDetail(container, label, value) {
    const item = document.createElement("p");
    const name = document.createElement("strong");
    name.textContent = `${label}: `;
    item.append(name, document.createTextNode(value || "—"));
    container.append(item);
  }

  async function loadTaxAssessmentTaxpayer(tin) {
    const result = await apiRequest(
      `/api/tax-assessment/taxpayers/${encodeURIComponent(tin)}`,
    );
    const { taxpayer } = result;
    selectedAssessmentTin = taxpayer.tin_number;
    const details = $("#taxAssessmentTaxpayer");
    details.replaceChildren();
    const photo = document.createElement("div");
    photo.className = "taxpayer-photo";
    if (taxpayer.photo_path) {
      const image = document.createElement("img");
      image.src = taxpayer.photo_path;
      image.alt = "Taxpayer profile";
      photo.append(image);
    } else {
      photo.textContent = "No photo";
    }
    details.append(photo);
    [
      ["Business / organization", taxpayer.organization_name],
      ["Owner", taxpayer.owner_name],
      ["TIN", taxpayer.tin_number],
      ["Fayda number", taxpayer.fayda_number],
      ["License number", taxpayer.license_number],
      ["Status", taxpayer.status],
      ["Phone", taxpayer.phone],
      ["Address", taxpayer.address],
      ["Kebele", taxpayer.kebele_name || taxpayer.kebele],
      ["Business center", taxpayer.business_area_name],
      ["Business condition", taxpayer.business_condition_name],
      ["Tax category", taxpayer.tax_category_name || taxpayer.tax_category],
      ["Business type", taxpayer.business_type_name],
      ["Current daily income", taxpayer.daily_income === null
        ? "Not assigned"
        : `${formatNumber(taxpayer.daily_income)} ETB`],
      ["Ethiopian Tax Rule Document", taxpayer.daily_income_rule_document],
      ["Official Constitutional / Tax-Law Reference", taxpayer.daily_income_official_reference],
      ["Income assigned at", taxpayer.daily_income_assigned_at
        ? formatDate(taxpayer.daily_income_assigned_at)
        : "—"],
    ].forEach(([label, value]) => appendTaxpayerDetail(details, label, value));
    $("#taxAssessmentDailyIncome").value = taxpayer.daily_income === null
      ? ""
      : Number(taxpayer.daily_income).toFixed(2);
    $("#taxAssessmentRuleDocument").value =
      taxpayer.daily_income_rule_document || "";
    $("#taxAssessmentOfficialReference").value =
      taxpayer.daily_income_official_reference || "";

    const documents = document.createElement("div");
    const documentHeading = document.createElement("h3");
    documentHeading.textContent = "Registration documents";
    documents.append(documentHeading);
    [
      ["Profile photo", taxpayer.photo_path],
      ["TIN document", taxpayer.tin_document_path],
      ["Fayda document", taxpayer.fayda_document_path],
      ["Kebele / landlord document", taxpayer.kebele_document_path],
      ["Organization document", taxpayer.organization_document_path],
    ].forEach(([label, href]) => {
      if (!href) return;
      const link = document.createElement("a");
      link.href = href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = label;
      documents.append(link, document.createTextNode(" "));
    });
    details.append(documents);

    const assessments = $("#taxAssessmentRows");
    assessments.replaceChildren();
    if (!result.assessments.length) {
      const row = document.createElement("tr");
      row.innerHTML = "<td colspan=\"8\">No assessment history.</td>";
      assessments.append(row);
    } else {
      result.assessments.forEach((assessment, index) => {
        const row = document.createElement("tr");
        const total = assessment.total_tax_payable === null
          ? null
          : Number(assessment.total_tax_payable);
        const paid = index === 0
          ? result.currentAmountPaid
          : Number(assessment.amount_paid);
        const balance = index === 0
          ? result.currentBalance
          : total === null
            ? null
            : Math.max(0, total - paid);
        const ruleSnapshot = assessment.calculation_snapshot || {};
        const incomeStandard = ruleSnapshot.incomeStandard || {};
        const reference = [
          incomeStandard.ruleDocument,
          incomeStandard.officialReference,
          incomeStandard.reference,
          ruleSnapshot.taxRule?.reference,
          ...(ruleSnapshot.adjustments || []).map((adjustment) => adjustment.legalReference),
        ].filter(Boolean).join("; ");
        [
          formatDate(assessment.created_at),
          assessment.assessment_period,
          `${formatNumber(assessment.daily_income)} ETB`,
          total === null ? "Awaiting tax assessment" : `${formatNumber(total)} ETB`,
          `${formatNumber(paid)} ETB`,
          balance === null ? "—" : `${formatNumber(balance)} ETB`,
          assessment.assessment_status,
          reference || "—",
        ].forEach((value) => {
          const cell = document.createElement("td");
          cell.textContent = value;
          row.append(cell);
        });
        assessments.append(row);
      });
    }

    const payments = $("#taxAssessmentPayments");
    payments.replaceChildren();
    if (!result.payments.length) {
      const row = document.createElement("tr");
      row.innerHTML = "<td colspan=\"4\">No payments recorded.</td>";
      payments.append(row);
    } else {
      result.payments.forEach((payment) => {
        const row = document.createElement("tr");
        [
          formatDate(payment.collected_at),
          payment.tax_category,
          payment.payment_method,
          `${formatNumber(payment.amount)} ETB`,
        ].forEach((value) => {
          const cell = document.createElement("td");
          cell.textContent = value;
          row.append(cell);
        });
        payments.append(row);
      });
    }

    const balance = document.createElement("p");
    balance.className = "assessment-current-balance";
    if (taxpayer.daily_income === null) {
      balance.textContent = "Current balance: awaiting daily-income assignment.";
    } else if (result.currentBalance === null) {
      balance.textContent = "Current balance: awaiting tax assessment.";
    } else {
      balance.textContent =
        `Current outstanding balance: ${formatNumber(result.currentBalance)} ETB`;
      if (Number(result.currentLatePenalty) > 0) {
        const penalty = document.createElement("p");
        penalty.textContent =
          `Late penalty: ${formatNumber(result.currentLatePenalty)} ETB`;
        details.append(penalty);
      }
    }
    details.append(balance);
    $("#taxAssessmentDetails").hidden = false;
    $("#taxAssessmentMessage").textContent =
      "Review the business center, then assign or update daily income using the legal references below.";
  }

  async function loadTaxAssessmentDashboard() {
    const [result, announcementResult] = await Promise.all([
      apiRequest("/api/role/dashboard"),
      apiRequest("/api/announcements"),
    ]);
    $("#taxAssessmentMessage").textContent =
      `${result.summary.total} taxpayer records available for TIN lookup.`;
    $("#taxAssessmentDetails").hidden = true;
    const ruleDocumentSelect = $("#taxAssessmentRuleDocument");
    ruleDocumentSelect.replaceChildren(
      new Option("Select a tax rule document", ""),
      ...announcementResult.taxRuleDocuments.map((title) => new Option(title, title)),
    );
    const officialReferenceSelect = $("#taxAssessmentOfficialReference");
    officialReferenceSelect.replaceChildren(
      new Option("Select an official reference", ""),
      ...announcementResult.officialTaxLawReferences.map(
        (title) => new Option(title, title),
      ),
    );
  }

  function updateTaxpayerIncomeDisplay(taxpayer) {
    $("#taxpayerDailyIncome").textContent = taxpayer.daily_income === null
      ? "Not assigned"
      : `${formatNumber(taxpayer.daily_income)} ETB`;
    $("#taxpayerIncomeRuleDocument").textContent =
      taxpayer.daily_income_rule_document || "Not recorded";
    $("#taxpayerIncomeOfficialReference").textContent =
      taxpayer.daily_income_official_reference || "Not recorded";
  }

  function updateTaxpayerCalculationDisplay(taxpayer, calculation) {
    const formatEtb = (amount) =>
      `${formatNumber(amount || 0, { maximumFractionDigits: 2 })} ETB`;
    const awaitingAssessmentMessage = taxpayer.daily_income === null
      ? "Awaiting daily-income assignment"
      : "Awaiting tax assessment";
    $("#taxpayerAnnualIncome").textContent = calculation
      ? formatEtb(calculation.grossIncome)
      : translateText(awaitingAssessmentMessage);
    $("#taxpayerTaxDue").textContent = calculation
      ? formatEtb(calculation.assessedTax)
      : translateText(awaitingAssessmentMessage);
    $("#taxpayerDeductions").textContent =
      calculation ? formatEtb(calculation.deductions) : "—";
    $("#taxpayerExemptions").textContent =
      calculation ? formatEtb(calculation.exemptions) : "—";
    $("#taxpayerPenalties").textContent = calculation
      ? formatEtb(
          Number(calculation.penalties || 0) +
            Number(calculation.latePenalty || 0),
        )
      : "—";
    $("#taxpayerOtherAdjustments").textContent =
      calculation ? formatEtb(calculation.otherAdjustments) : "—";
    $("#taxpayerTotalPayable").textContent = calculation
      ? formatEtb(calculation.totalTaxPayable)
      : translateText("Not calculated");
    $("#taxpayerAmountPaid").textContent =
      calculation ? formatEtb(calculation.amountPaid) : "—";
    $("#taxpayerBalance").textContent = calculation
      ? formatEtb(calculation.outstandingBalance)
      : "—";
    const paymentAmount = $("#taxpayerPaymentAmount");
    paymentAmount.value = calculation
      ? Number(calculation.outstandingBalance).toFixed(2)
      : "";
    paymentAmount.max = calculation
      ? Number(calculation.outstandingBalance).toFixed(2)
      : "";
    $("#taxpayerPaymentForm").querySelector('button[type="submit"]').disabled =
      !calculation || Number(calculation.outstandingBalance) <= 0;
  }

  function updateTaxpayerCollectionNotice(notification) {
    const notice = $("#taxpayerCollectionNotice");
    notice.hidden = !notification;
    if (!notification) return;
    const statusMessages = {
      scheduled: "Collection is scheduled to open.",
      open: "Collection is open.",
      overdue:
        "The collection deadline has passed. Outstanding amounts remain payable; late penalties apply after the grace period.",
    };
    const periods = {
      annual: "Annual",
      half_year: "Half-year",
      quarter_year: "Quarter-year",
    };
    $("#taxpayerCollectionStatus").textContent = translateText(
      statusMessages[notification.status] || "Collection is open.",
    );
    $("#taxpayerCollectionPeriod").textContent = translateText(
      periods[notification.period] || notification.period,
    );
    $("#taxpayerCollectionDates").textContent =
      `${notification.startDate} – ${notification.endDate}`;
    $("#taxpayerCollectionAmountDue").textContent =
      notification.amountDue === null
        ? translateText("Not calculated")
        : translateText(
            `${formatNumber(notification.amountDue, { maximumFractionDigits: 2 })} ETB`,
          );
  }

  async function refreshTaxpayerIncomeDisplay() {
    if (
      document.visibilityState !== "visible" ||
      $("#taxpayerDashboard").hidden
    ) return;
    try {
      const result = await apiRequest("/api/taxpayer/session");
      updateTaxpayerIncomeDisplay(result.taxpayer);
      updateTaxpayerCalculationDisplay(result.taxpayer, result.calculation);
      updateTaxpayerCollectionNotice(result.collectionNotification);
    } catch (error) {
      clearInterval(taxpayerIncomeRefreshTimer);
      taxpayerIncomeRefreshTimer = null;
      showToast(`Unable to refresh taxpayer information: ${error.message}`);
    }
  }

  async function loadTaxpayerDashboard() {
    const result = await apiRequest("/api/taxpayer/session");
    const taxpayer = result.taxpayer;
    showDashboardOverview($("#taxpayerDashboard"));
    document.body.classList.add("taxpayer-mode");
    document.body.classList.add("admin-mode");
    $("#taxpayerDashboard").hidden = false;
    updateProfileMenu(
      $("#taxpayerDashboard"),
      taxpayer.owner_name || taxpayer.organization_name,
      "taxpayer",
      taxpayer.photo_path,
    );
    updateDashboardMenu(
      $("#taxpayerDashboard"),
      taxpayer.owner_name || taxpayer.organization_name,
    );
    ["adminDashboard", "managerDashboard", "financeDashboard", "registrarDashboard", "taxAssessmentDashboard"].forEach((id) => {
      $(`#${id}`).hidden = true;
    });
    $("#taxpayerPortalName").textContent =
      `${taxpayer.owner_name} · ${taxpayer.tax_category}`;
    $("#taxpayerOrganization").textContent = taxpayer.organization_name;
    $("#taxpayerOwner").textContent = taxpayer.owner_name;
    $("#taxpayerTin").textContent = taxpayer.tin_number;
    $("#taxpayerLicense").textContent = taxpayer.license_number;
    updateTaxpayerIncomeDisplay(taxpayer);
    updateTaxpayerCalculationDisplay(taxpayer, result.calculation);
    updateTaxpayerCollectionNotice(result.collectionNotification);
    if (taxpayerIncomeRefreshTimer === null) {
      taxpayerIncomeRefreshTimer = setInterval(
        refreshTaxpayerIncomeDisplay,
        15000,
      );
    }
    const photo = $("#taxpayerPhoto");
    photo.replaceChildren();
    if (taxpayer.photo_path) {
      const image = document.createElement("img");
      image.src = taxpayer.photo_path;
      image.alt = taxpayer.organization_name;
      photo.append(image);
    } else {
      photo.textContent = "No photo";
    }
    const history = $("#taxpayerPaymentHistory");
    history.replaceChildren();
    if (!result.payments.length) {
      const row = document.createElement("tr");
      row.innerHTML = "<td colspan=\"5\">No payments recorded yet.</td>";
      history.append(row);
    } else {
      result.payments.forEach((payment) => {
        const row = document.createElement("tr");
        row.innerHTML =
          `<td>${formatDate(payment.collected_at)}</td><td>${payment.tax_category}</td>
           <td>${payment.payment_method}</td><td>${formatNumber(payment.amount)} ETB</td>
           <td><button class="chip" type="button">View receipt</button></td>`;
        row.querySelector("button").addEventListener("click", () => {
          window.open(
            localizedDocumentUrl(
              `/api/taxpayer/receipt/${encodeURIComponent(payment.id)}`,
            ),
            "_blank",
            "noopener,noreferrer",
          );
        });
        history.append(row);
      });
    }
  }

  async function openAdminDashboard(account) {
    currentAdmin = account;
    modal.classList.remove("on", "is-required");
    $("#closeModal").hidden = false;
    document.body.classList.add("admin-mode");
    ["adminDashboard", "managerDashboard", "financeDashboard", "registrarDashboard", "taxAssessmentDashboard"].forEach((id) => {
      showDashboardOverview($(`#${id}`));
      $(`#${id}`).hidden = true;
    });
    const dashboardId = {
      system_administrator: "adminDashboard",
      manager: "managerDashboard",
      finance_officer: "financeDashboard",
      registrar_officer: "registrarDashboard",
      tax_assessment_officer: "taxAssessmentDashboard",
    }[account.role];
    if (dashboardId) {
      updateProfileMenu(
        $(`#${dashboardId}`),
        account.full_name || account.username,
        account.role,
        account.profile_photo,
      );
      updateDashboardMenu(
        $(`#${dashboardId}`),
        account.full_name || account.username,
      );
    }
    if (account.role === "system_administrator") {
    $("#adminDashboard").hidden = false;
      try {
        await loadAdminDashboard();
      } catch (error) {
        showToast(error.message);
      }
    } else if (account.role === "manager") {
      $("#managerDashboard").hidden = false;
      await loadManagerDashboard();
    } else if (account.role === "finance_officer") {
      $("#financeDashboard").hidden = false;
      await loadFinanceDashboard();
    } else if (account.role === "registrar_officer") {
      $("#registrarDashboard").hidden = false;
      await loadRegistrarDashboard();
    } else if (account.role === "tax_assessment_officer") {
      $("#taxAssessmentDashboard").hidden = false;
      await loadTaxAssessmentDashboard();
    }
  }

  async function restoreAdminSession() {
    try {
      const result = await apiRequest("/api/auth/session");
      if (!result.authenticated) return;
      currentAdmin = result.account;
      if (result.account.mustChangePassword) {
        requirePasswordChange();
      } else {
        await openAdminDashboard(result.account);
      }
    } catch (error) {
      showToast(`Admin sign-in is unavailable: ${error.message}`);
    }
  }

  function applyOrganizationContactDetails(contact) {
    const fields = [
      { key: "email", label: "Email:", input: "#organizationContactEmail" },
      { key: "whatsapp", label: "WhatsApp:", input: "#organizationContactWhatsApp" },
      { key: "officePhone", label: "Office phone:", input: "#organizationContactOfficePhone" },
    ];
    if (!contact || fields.some(({ key }) => typeof contact[key] !== "string")) {
      throw new Error("Organization contact information could not be loaded.");
    }

    const footer = $("#organizationContactLine");
    footer.replaceChildren();
    fields.forEach(({ key, label, input }) => {
      const value = contact[key].trim();
      $(input).value = contact[key];
      if (!value) return;

      const item = document.createElement("span");
      item.className = "footer-contact-item";
      const fieldLabel = document.createElement("strong");
      fieldLabel.textContent = label;
      if (footer.childElementCount) {
        footer.append(document.createTextNode(" | "));
      }
      item.append(fieldLabel, document.createTextNode(` ${value}`));
      footer.append(item);
    });
    const hasContact = footer.childElementCount > 0;
    footer.hidden = !hasContact;
    $("#organizationContactHeading").hidden = !hasContact;
  }

  async function loadOrganizationContactDetails() {
    const result = await apiRequest("/api/organization-contact");
    applyOrganizationContactDetails(result);
  }

  async function loadPublicAnnouncements() {
    const message = $("#newsLoadMessage");
    const emptyMessage = $("#newsEmptyMessage");
    const grid = $("#newsGrid");
    try {
      const result = await apiRequest("/api/announcements");
      $$("#newsGrid .posted-announcement").forEach((card) => card.remove());
      result.announcements.forEach((announcement) => {
        const card = document.createElement("article");
        card.className = "card posted-announcement";
        if (announcement.image_path) {
          const image = document.createElement("img");
          image.className = "news-image";
          image.src = announcement.image_path;
          image.alt = announcement.title;
          card.append(image);
        }
        const heading = document.createElement("h3");
        heading.textContent = announcement.title;
        const text = document.createElement("p");
        text.className = "news-body";
        text.textContent = announcement.body;
        const date = document.createElement("time");
        date.dateTime = announcement.created_at;
        date.textContent = formatDate(announcement.created_at);
        card.append(heading, text, date);
        if (announcement.document_path) {
          const documentLink = document.createElement("a");
          documentLink.href = announcement.document_path;
          documentLink.target = "_blank";
          documentLink.rel = "noopener noreferrer";
          documentLink.textContent = "View attached document";
          card.append(documentLink);
        }
        grid.append(card);
      });
      const lawGrid = $("#publicTaxLawDocuments");
      const lawMessage = $("#taxLawLoadMessage");
      const legalDocuments = result.announcements.filter(
        (announcement) => announcement.category === "law" && announcement.document_path,
      );
      lawGrid.replaceChildren();
      if (!legalDocuments.length) {
        lawMessage.textContent =
          "No official tax-law documents have been published by the Manager yet.";
      } else {
        lawMessage.textContent =
          "Use these public documents to check the legal basis for daily-income assignments.";
        legalDocuments.forEach((announcement) => {
          const card = document.createElement("article");
          card.className = "card";
          if (announcement.image_path) {
            const image = document.createElement("img");
            image.className = "news-image";
            image.src = announcement.image_path;
            image.alt = announcement.title;
            card.append(image);
          }
          const heading = document.createElement("h3");
          heading.textContent = announcement.title;
          const text = document.createElement("p");
          text.className = "news-body";
          text.textContent = announcement.body;
          const documentLink = document.createElement("a");
          documentLink.href = announcement.document_path;
          documentLink.target = "_blank";
          documentLink.rel = "noopener noreferrer";
          documentLink.textContent = "Open official PDF";
          card.append(heading, text, documentLink);
          lawGrid.append(card);
        });
      }
      message.hidden = true;
      message.textContent = "";
      emptyMessage.hidden = result.announcements.length > 0;
    } catch (error) {
      message.hidden = false;
      message.textContent = `Public news is unavailable: ${error.message}`;
      emptyMessage.hidden = true;
      $("#taxLawLoadMessage").textContent =
        `Legal publications are unavailable: ${error.message}`;
    }
  }

  function goToSlide(index) {
    slideIndex = index;
    $$(".slide").forEach((slide, position) => {
      slide.classList.toggle("on", position === index);
    });
    $$(".dots button").forEach((dot, position) => {
      dot.classList.toggle("on", position === index);
      dot.setAttribute("aria-current", position === index ? "true" : "false");
    });
  }

  async function loadTaxEstimatorCategories() {
    const result = await apiRequest("/api/tax-estimator/options");
    setSelectOptions("#estimatorCategory", result.taxCategories, "Select tax category");
  }

  async function calculateTax() {
    const result = $("#res");
    const dailyIncome = $("#estimatorDailyIncome").value;
    if (!dailyIncome || !Number.isFinite(Number(dailyIncome)) || Number(dailyIncome) < 0) {
      result.textContent = "Please enter a valid non-negative daily income.";
      return;
    }
    if (!$("#estimatorCategory").value) {
      result.textContent = "Select a tax category.";
      return;
    }

    result.textContent = "Calculating annualized income and tax…";
    try {
      const estimate = await apiRequest("/api/tax-estimator/calculate", {
        method: "POST",
        body: JSON.stringify({
          taxCategoryId: $("#estimatorCategory").value,
          dailyIncome,
          period: $("#estimatorPeriod").value,
        }),
      });
      const formatEtb = (amount) =>
        `${formatNumber(amount || 0, { maximumFractionDigits: 2 })} ETB`;
      const lines = [
        `Category: ${estimate.taxCategory}`,
        `Annualized income (300 working days): ${formatEtb(estimate.calculation.annualIncome)}`,
        `Applicable annual tax rate: ${estimate.calculation.taxRatePercent}%`,
        `Annual tax: ${formatEtb(estimate.calculation.annualTax)}`,
        `Tax payable for selected period: ${formatEtb(estimate.calculation.totalTaxPayable)}`,
      ];
      result.textContent = lines.join("\n");
    } catch (error) {
      result.textContent = error.message;
    }
  }

  const languageTranslations = window.siteAmharic;
  const textSources = new WeakMap();
  const attributeSources = new WeakMap();
  const localizableAttributes = [
    "alt",
    "placeholder",
    "title",
    "aria-label",
    "data-info-title",
    "data-info-body",
    "data-toast",
  ];

  function translateText(value) {
    if (language !== "am") return value;
    if (languageTranslations[value]) return languageTranslations[value];
    const currencyAmount = value.match(/^(.+) ETB$/);
    if (currencyAmount) {
      return `${currencyAmount[1]} ${languageTranslations.ETB}`;
    }
    const patterns = [
      [/^Show slide (\d+)$/, (_, number) => `ስላይድ ${number} አሳይ`],
      [
        /^Public news is unavailable: (.*)$/,
        (_, error) => `ይፋዊ ዜና አይገኝም፦ ${error}`,
      ],
      [
        /^Legal publications are unavailable: (.*)$/,
        (_, error) => `ሕጋዊ ህትመቶች አይገኙም፦ ${error}`,
      ],
      [
        /^Unable to refresh taxpayer information: (.*)$/,
        (_, error) => `የግብር ከፋይ መረጃን ማደስ አልተቻለም፦ ${error}`,
      ],
      [
        /^Current outstanding balance: (.*)$/,
        (_, amount) => `የአሁኑ ያልተከፈለ ቀሪ ሂሳብ፦ ${amount}`,
      ],
      [
        /^Late penalty: (.*) ETB$/,
        (_, amount) =>
          `${languageTranslations["Late penalty"]}፦ ${amount} ${languageTranslations.ETB}`,
      ],
      [
        /^Tax collection opens on (.+)\.$/,
        (_, date) => `የግብር አሰባሰብ ${date} ቀን ይጀምራል።`,
      ],
      [
        /^Current daily income: (.*) ETB\. New daily income: (.*) ETB under (.*), effective (.*?)(?: to (.*))?\.$/,
        (_, current, next, rule, start, end) =>
          `የአሁኑ የዕለት ገቢ፦ ${current} ${languageTranslations.ETB}። አዲስ የዕለት ገቢ፦ ${next} ${languageTranslations.ETB} በደንቡ መሠረት ${rule}፣ የሚተገበርበት ${start}${end ? ` እስከ ${end}` : ""}።`,
      ],
      [
        /^Record payment — (.*)$/,
        (_, name) => `ክፍያ መዝግብ — ${name}`,
      ],
      [
        /^Reset password — (.*)$/,
        (_, name) => `የይለፍ ቃል ዳግም አዘጋጅ — ${name}`,
      ],
    ];
    for (const [pattern, translate] of patterns) {
      const match = value.match(pattern);
      if (match) return translate(...match);
    }
    if (value.includes("\n")) {
      return value
        .split("\n")
        .map((line) => {
          const separator = line.indexOf(": ");
          if (separator < 0) return line;
          const label = line.slice(0, separator);
          const translatedLabel = languageTranslations[label];
          if (!translatedLabel) return line;
          let content = line
            .slice(separator)
            .replace(/\bETB\b/g, languageTranslations.ETB);
          if (label === "Official rule") {
            content = content.replace(
              "(effective for ",
              `(${languageTranslations["effective for"]} `,
            );
          }
          return `${translatedLabel}${content}`;
        })
        .join("\n");
    }
    return value;
  }

  function localizeTextNode(node) {
    let source = textSources.get(node);
    if (!source) {
      source = { original: node.nodeValue, applied: node.nodeValue };
      textSources.set(node, source);
    } else if (node.nodeValue !== source.applied) {
      source.original = node.nodeValue;
    }

    const original = source.original;
    const trimmed = original.trim();
    if (!trimmed) return;
    const leading = original.slice(0, original.indexOf(trimmed));
    const trailing = original.slice(original.indexOf(trimmed) + trimmed.length);
    const value = `${leading}${translateText(trimmed)}${trailing}`;
    if (node.nodeValue !== value) node.nodeValue = value;
    source.applied = value;
  }

  function localizeAttribute(element, attribute) {
    const current = element.getAttribute(attribute);
    if (current === null) return;
    let sources = attributeSources.get(element);
    if (!sources) {
      sources = new Map();
      attributeSources.set(element, sources);
    }
    let source = sources.get(attribute);
    if (!source) {
      source = { original: current, applied: current };
      sources.set(attribute, source);
    } else if (current !== source.applied) {
      source.original = current;
    }
    const value = translateText(source.original);
    if (current !== value) element.setAttribute(attribute, value);
    source.applied = value;
  }

  function localizeNode(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      localizeTextNode(node);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    if (node.matches("script, style")) return;
    localizableAttributes.forEach((attribute) =>
      localizeAttribute(node, attribute),
    );
    node.childNodes.forEach(localizeNode);
  }

  function applyLanguage() {
    localizeNode(document.body);
    document.documentElement.lang = language;
    document.title = translateText(
      "South Ethiopia Gofa Zone Sawla City Administration Mehal Ketema Kebele Tax Center",
    );
    $("#lang").value = language;
    updateClock();
  }

  function setLanguage(selectedLanguage) {
    language = selectedLanguage;
    localStorage.setItem("site-language", language);
    applyLanguage();
  }

  const languageObserver = new MutationObserver((records) => {
    records.forEach((record) => {
      if (record.type === "characterData") {
        localizeTextNode(record.target);
      } else if (record.type === "attributes") {
        localizeAttribute(record.target, record.attributeName);
      } else {
        record.addedNodes.forEach(localizeNode);
      }
    });
  });
  languageObserver.observe(document.body, {
    attributes: true,
    attributeFilter: localizableAttributes,
    characterData: true,
    childList: true,
    subtree: true,
  });

  function updateClock() {
    $("#clock").textContent = new Date().toLocaleString(
      language === "am" ? "am-ET" : "en-GB",
      {
      dateStyle: "full",
      timeStyle: "medium",
      },
    );
  }

  applyLanguage();
  updateClock();
  setInterval(updateClock, 1000);
  $("#yr").textContent = new Date().getFullYear();

  $("#theme").addEventListener("click", () => {
    const root = document.documentElement;
    root.dataset.theme = root.dataset.theme === "dark" ? "" : "dark";
  });

  $("#lang").addEventListener("change", (event) =>
    setLanguage(event.target.value),
  );

  menuToggle.addEventListener("click", () => {
    const isOpen = nav.classList.toggle("open");
    menuToggle.setAttribute("aria-expanded", String(isOpen));
  });

  const slides = $$(".slide");
  slides.forEach((_, index) => {
    const dot = document.createElement("button");
    dot.type = "button";
    dot.setAttribute("aria-label", `Show slide ${index + 1}`);
    dot.addEventListener("click", () => goToSlide(index));
    $(".dots").append(dot);
  });
  goToSlide(0);
  setInterval(() => goToSlide((slideIndex + 1) % slides.length), 5000);

  $("#calculateButton").addEventListener("click", calculateTax);
  $("#estimatorDailyIncome").addEventListener("keydown", (event) => {
    if (event.key === "Enter") calculateTax();
  });
  loadTaxEstimatorCategories().catch((error) => {
    $("#estimatorCategory").replaceChildren(new Option("Categories unavailable", ""));
    $("#res").textContent = error.message;
  });
  loadPublicAnnouncements();
  loadOrganizationContactDetails().catch((error) => showToast(error.message));

  $$(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      $$(".tab").forEach((item) => item.classList.toggle("on", item === tab));
      $$(".pane").forEach((pane) => {
        pane.classList.toggle("on", pane.id === tab.dataset.t);
      });
    });
  });

  $("#loginButton").addEventListener("click", openLoginModal);
  $("#taxpayerLoginButton").addEventListener("click", openTaxpayerLoginModal);
  $("#closeModal").addEventListener("click", closeModal);
  modalBody.addEventListener("submit", async (event) => {
    const form = event.target;
    if (form.id === "taxpayerLoginForm") {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        const result = await apiRequest("/api/taxpayer/login", {
          method: "POST",
          body: JSON.stringify(values),
        });
        if (result.mustChangePassword) {
          requireTaxpayerPasswordChange();
        } else {
          modal.classList.remove("on");
          await loadTaxpayerDashboard();
        }
      } catch (error) {
        setAuthError(error.message);
      } finally {
        submit.disabled = false;
      }
    } else if (form.id === "taxpayerChangePasswordForm") {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      if (values.newPassword !== values.confirmPassword) {
        setAuthError("Passwords do not match.");
        return;
      }
      try {
        await apiRequest("/api/taxpayer/change-password", {
          method: "POST",
          body: JSON.stringify({ newPassword: values.newPassword }),
        });
        passwordChangeRequired = false;
        modal.classList.remove("on");
        await loadTaxpayerDashboard();
      } catch (error) {
        setAuthError(error.message);
      }
    } else if (form.id === "taxpayerSelfChangePasswordForm") {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      if (values.newPassword !== values.confirmPassword) {
        setAuthError("Passwords do not match.");
        return;
      }
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        await apiRequest("/api/taxpayer/change-password", {
          method: "POST",
          body: JSON.stringify({
            currentPassword: values.currentPassword,
            newPassword: values.newPassword,
          }),
        });
        modal.classList.remove("on");
        showToast("Your taxpayer password was changed.");
        await loadTaxpayerDashboard();
      } catch (error) {
        setAuthError(error.message);
      } finally {
        submit.disabled = false;
      }
    } else if (form.id === "selfChangePasswordForm") {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      if (values.newPassword !== values.confirmPassword) {
        setAuthError("Passwords do not match.");
        return;
      }
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        await apiRequest("/api/auth/change-password", {
          method: "POST",
          body: JSON.stringify({
            currentPassword: values.currentPassword,
            newPassword: values.newPassword,
          }),
        });
        modal.classList.remove("on");
        showToast("Your password was changed.");
        await loadAdminDashboard();
      } catch (error) {
        setAuthError(error.message);
      } finally {
        submit.disabled = false;
      }
    } else if (form.id === "resetPasswordForm") {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      if (values.newPassword !== values.confirmPassword) {
        setAuthError("Passwords do not match.");
        return;
      }
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        await apiRequest(
          `/api/admin/accounts/${encodeURIComponent(modalBody.dataset.resetAccountId)}/reset-password`,
          { method: "POST", body: JSON.stringify(values) },
        );
        modal.classList.remove("on");
        showToast("Password saved. The account must change it at next login.");
        await loadAdminDashboard();
      } catch (error) {
        setAuthError(error.message);
      } finally {
        submit.disabled = false;
      }
    } else if (form.id === "paymentForm") {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      try {
        await apiRequest(`/api/taxpayers/${encodeURIComponent(modalBody.dataset.paymentTaxpayerId)}/payment`, {
          method: "POST",
          body: JSON.stringify(values),
        });
        modal.classList.remove("on");
        showToast("Payment recorded successfully.");
        await loadFinanceDashboard();
      } catch (error) {
        setAuthError(error.message);
      }
    } else if (form.id === "loginForm") {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        const result = await apiRequest("/api/auth/login", {
          method: "POST",
          body: JSON.stringify(values),
        });
        if (result.mustChangePassword) {
          requirePasswordChange();
          return;
        }
        const sessionResult = await apiRequest("/api/auth/session");
        await openAdminDashboard(sessionResult.account);
      } catch (error) {
        setAuthError(error.message);
      } finally {
        submit.disabled = false;
      }
    } else if (form.id === "changePasswordForm") {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      if (values.newPassword !== values.confirmPassword) {
        setAuthError("The passwords do not match.");
        return;
      }
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        const result = await apiRequest("/api/auth/change-password", {
          method: "POST",
          body: JSON.stringify({ newPassword: values.newPassword }),
        });
        passwordChangeRequired = false;
        const sessionResult = await apiRequest("/api/auth/session");
        await openAdminDashboard(sessionResult.account);
      } catch (error) {
        if (error.code === "PASSWORD_CHANGE_REQUIRED") {
          requirePasswordChange();
        }
        setAuthError(error.message);
      } finally {
        submit.disabled = false;
      }
    }
  });
  modal.addEventListener("click", (event) => {
    if (event.target === modal) closeModal();
  });
  $$("[data-dashboard-back]").forEach((button) => {
    button.addEventListener("click", () => {
      const dashboard = button.closest("main");
      showDashboardOverview(dashboard);
      dashboard
        .querySelector(".admin-heading, .role-heading")
        .scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
  $$("[data-dashboard-menu-items]").forEach((items) => {
    items.addEventListener("click", (event) => {
      const button = event.target.closest(
        "[data-menu-overview], [data-menu-target], [data-menu-action]",
      );
      if (!button) return;
      const dashboard = button.closest("main");
      if (button.hasAttribute("data-menu-overview")) {
        showDashboardOverview(dashboard);
        button.closest(".dashboard-menu").open = false;
        dashboard
          .querySelector(".admin-heading, .role-heading")
          .scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      const destinationId =
        button.dataset.menuAction || button.dataset.menuTarget;
      const destination = dashboard.querySelector(`#${destinationId}`);
      if (!destination) {
        showToast("This dashboard activity is unavailable.");
        return;
      }
      showDashboardActivity(dashboard, destination);
      button.closest(".dashboard-menu").open = false;
      if (button.dataset.menuAction) {
        destination.click();
        return;
      }
    });
  });
  $$(".dashboard-menu").forEach(setupDashboardMenu);
  document.addEventListener("click", (event) => {
    const activeMenu = event.target.closest(".profile-menu, .dashboard-menu");
    $$(".profile-menu[open], .dashboard-menu[open]").forEach((menu) => {
      if (menu === activeMenu) return;
      menu.open = false;
    });
    if (activeMenu) return;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    $$(".profile-menu[open], .dashboard-menu[open]").forEach((menu) => {
      menu.open = false;
    });
    if (modal.classList.contains("on")) closeModal();
  });

  const rolePrefix = {
    manager: "mgr",
    registrar_officer: "rgl",
    finance_officer: "fnc",
    tax_assessment_officer: "tas",
  };
  $("#newAdminRole").addEventListener("change", (event) => {
    $("#usernamePreview").textContent = `${rolePrefix[event.target.value]}1`;
  });

  $("#adminChangePassword").addEventListener("click", (event) => {
    event.currentTarget.closest(".profile-menu").open = false;
    openSelfPasswordChange();
  });

  $$(".roleChangePassword").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.currentTarget.closest(".profile-menu").open = false;
      openSelfPasswordChange();
    });
  });

  $("#taxpayerChangePassword").addEventListener("click", (event) => {
    event.currentTarget.closest(".profile-menu").open = false;
    openTaxpayerSelfPasswordChange();
  });

  $$(".roleLogout").forEach((button) => {
    button.addEventListener("click", async () => {
      await apiRequest("/api/auth/logout", { method: "POST" });
      ["adminDashboard", "managerDashboard", "financeDashboard", "registrarDashboard", "taxAssessmentDashboard"].forEach((id) => {
        $(`#${id}`).hidden = true;
      });
      document.body.classList.remove("admin-mode");
      currentAdmin = null;
      openLoginModal();
    });
  });

  $("#taxpayerKebele").addEventListener("change", () => {
    updateRegistrationAreas();
  });
  $("#taxpayerCategory").addEventListener("change", () => {
    clearMismatchedRegistrationType("#taxpayerCategory", "#taxpayerBusinessType");
  });
  $("#taxpayerBusinessType").addEventListener("change", () => {
    syncRegistrationCategory("#taxpayerCategory", "#taxpayerBusinessType");
  });
  $("#taxpayerPaymentForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = event.currentTarget.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const result = await apiRequest("/api/taxpayer/payment", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))),
      });
      event.currentTarget.reset();
      await loadTaxpayerDashboard();
      showToast("Payment completed successfully.");
      window.open(
        localizedDocumentUrl(
          `/api/taxpayer/receipt/${encodeURIComponent(result.payment.id)}`,
        ),
        "_blank",
        "noopener,noreferrer",
      );
    } catch (error) {
      showToast(error.message);
    } finally {
      submit.disabled = false;
    }
  });

  $("#viewTaxpayerLicense").addEventListener("click", () => {
    window.open(
      localizedDocumentUrl("/api/taxpayer/license"),
      "_blank",
      "noopener,noreferrer",
    );
  });

  $("#taxpayerLogout").addEventListener("click", async () => {
    $("#taxpayerDashboard .profile-menu").open = false;
    await apiRequest("/api/taxpayer/logout", { method: "POST" });
    clearInterval(taxpayerIncomeRefreshTimer);
    taxpayerIncomeRefreshTimer = null;
    $("#taxpayerDashboard").hidden = true;
    document.body.classList.remove("taxpayer-mode", "admin-mode");
    openLoginModal();
  });

  $$("[data-attendance-period]").forEach((button) => {
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await apiRequest("/api/manager/attendance/start", {
          method: "POST",
          body: JSON.stringify({ period: button.dataset.attendancePeriod }),
        });
        showToast("10-minute attendance window started.");
        await loadManagerDashboard();
      } catch (error) {
        showToast(error.message);
      } finally {
        button.disabled = false;
      }
    });
  });

  $("#taxpayerForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = event.currentTarget.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const result = await apiRequest("/api/taxpayers", {
        method: "POST",
        body: new FormData(event.currentTarget),
      });
      event.currentTarget.reset();
      await loadRegistrarDashboard();
      openTaxpayerIdCard(result.taxpayer, result.temporaryPassword);
    } catch (error) {
      showToast(error.message);
    } finally {
      submit.disabled = false;
    }
  });

  $("#editKebele").addEventListener("change", () => {
    updateRegistrationAreas("#editKebele", "#editBusinessArea");
    refreshEditDailyIncomePreview();
  });
  $("#editCategory").addEventListener("change", () => {
    clearMismatchedRegistrationType("#editCategory", "#editBusinessType");
    refreshEditDailyIncomePreview();
  });
  $("#editBusinessType").addEventListener("change", () => {
    syncRegistrationCategory("#editCategory", "#editBusinessType");
  });
  $("#registrarEditAssessmentReviewed").addEventListener(
    "change",
    updateRegistrarEditSaveButton,
  );
  $("#refreshRegistrarEditAssessment").addEventListener(
    "click",
    refreshEditDailyIncomePreview,
  );
  [
    "#editBusinessArea",
    "#editBusinessCondition",
    "#editBusinessType",
  ].forEach((selector) => {
    $(selector).addEventListener("change", refreshEditDailyIncomePreview);
  });
  $("#cancelRegistrarEdit").addEventListener("click", () => {
    editAssessmentPreviewRequest += 1;
    currentRegistrarEdit = null;
    originalEditClassification = null;
    $("#registrarEditForm").reset();
    $("#registrarEditPanel").hidden = true;
  });
  $("#registrarEditForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentRegistrarEdit) return;
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const result = await apiRequest(
        `/api/taxpayers/${encodeURIComponent(currentRegistrarEdit.id)}`,
        {
          method: "PUT",
          body: new FormData(form),
        },
      );
      await loadRegistrarDashboard();
      showToast(
        result.classificationChanged
          ? "Taxpayer details updated and the corrected classification reassessed. Prior payments were retained."
          : "Taxpayer details updated.",
      );
    } catch (error) {
      showToast(error.message);
    } finally {
      updateRegistrarEditSaveButton();
    }
  });

  $("#createAdminForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const result = await apiRequest("/api/admin/accounts", {
        method: "POST",
        body: new FormData(form),
      });
      form.reset();
      showTemporaryPassword(`${result.account.username}:`, result.temporaryPassword);
      await loadAdminDashboard();
    } catch (error) {
      showToast(error.message);
    } finally {
      submit.disabled = false;
    }
  });

  $("#announcementForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      await apiRequest("/api/manager/announcements", {
        method: "POST",
        body: new FormData(form),
      });
      form.reset();
      await Promise.all([loadManagerAnnouncements(), loadPublicAnnouncements()]);
      showToast("News published on the public homepage.");
    } catch (error) {
      showToast(error.message);
    } finally {
      submit.disabled = false;
    }
  });

  $("#organizationContactForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const result = await apiRequest("/api/manager/organization-contact", {
        method: "POST",
        body: JSON.stringify({
          email: $("#organizationContactEmail").value,
          whatsapp: $("#organizationContactWhatsApp").value,
          officePhone: $("#organizationContactOfficePhone").value,
        }),
      });
      applyOrganizationContactDetails(result);
      showToast("Organization contact information saved.");
    } catch (error) {
      showToast(error.message);
    } finally {
      submit.disabled = false;
    }
  });

  $("#managerTaxCollectionForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const result = await apiRequest("/api/manager/tax-collection-config", {
        method: "POST",
        body: JSON.stringify({
          period: $("#managerTaxCollectionPeriod").value,
          startDate: $("#managerTaxCollectionStartDate").value,
          endDate: $("#managerTaxCollectionEndDate").value,
          graceDays: $("#managerTaxPenaltyGraceDays").value,
          dailyPenaltyRatePercent: $("#managerTaxPenaltyDailyRate").value,
          penaltyCapAmount: $("#managerTaxPenaltyCap").value,
        }),
      });
      renderManagerTaxCollectionConfig(result);
      await renderRoleActivity("managerActivityList");
      showToast("Collection settings saved and activated.");
    } catch (error) {
      showToast(error.message);
    } finally {
      submit.disabled = false;
    }
  });

  $("#taxAssessmentLookupForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = event.currentTarget.querySelector('button[type="submit"]');
    const tin = $("#taxAssessmentTin").value.trim();
    submit.disabled = true;
    $("#taxAssessmentDetails").hidden = true;
    $("#taxAssessmentMessage").textContent = "Searching taxpayer records…";
    try {
      await loadTaxAssessmentTaxpayer(tin);
    } catch (error) {
      $("#taxAssessmentMessage").textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  $("#taxAssessmentUpdateForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      await apiRequest(
        `/api/tax-assessment/taxpayers/${encodeURIComponent(selectedAssessmentTin)}/daily-income`,
        {
          method: "POST",
          body: JSON.stringify({
            dailyIncome: $("#taxAssessmentDailyIncome").value,
            ruleDocument: $("#taxAssessmentRuleDocument").value,
            officialReference: $("#taxAssessmentOfficialReference").value,
          }),
        },
      );
      form.reset();
      await loadTaxAssessmentTaxpayer(selectedAssessmentTin);
      showToast("Daily income assigned or updated. Previous assessments and payments were retained.");
    } catch (error) {
      showToast(error.message);
    } finally {
      submit.disabled = false;
    }
  });

  $$("[data-account-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      accountFilter = button.dataset.accountFilter;
      $$("[data-account-filter]").forEach((item) =>
        item.classList.toggle("on", item === button),
      );
      loadAdminDashboard().catch((error) => showToast(error.message));
    });
  });

  $("#adminLogout").addEventListener("click", async () => {
    try {
      $("#adminDashboard .profile-menu").open = false;
      await apiRequest("/api/auth/logout", { method: "POST" });
      currentAdmin = null;
      passwordChangeRequired = false;
      document.body.classList.remove("admin-mode");
      $("#adminDashboard").hidden = true;
      closeModal();
    } catch (error) {
      showToast(error.message);
    }
  });

  $$(".card.click[data-info-title]").forEach((card) => {
    const showCardInfo = () =>
      openInfo(card.dataset.infoTitle, card.dataset.infoBody);
    card.addEventListener("click", showCardInfo);
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        showCardInfo();
      }
    });
  });

  $$("form[data-toast]").forEach((form) => {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      showToast(form.dataset.toast);
      form.reset();
    });
  });

  nav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      nav.classList.remove("open");
      menuToggle.setAttribute("aria-expanded", "false");
    });
  });

  restoreAdminSession();
})();
