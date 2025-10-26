document.addEventListener("DOMContentLoaded", () => {
  let token = localStorage.getItem("token");
  let accounts = [];
  let currentAccount = null;
  const API_BASE = ""; // '' for same origin

  const loginSection = document.getElementById("login-section");
  const mainSection = document.getElementById("main-section");
  const accountsList = document.getElementById("accounts-list");
  const accountDetails = document.getElementById("account-details");
  const transactionsTable = document
    .getElementById("transactions-table")
    .querySelector("tbody");
  const pagination = document.getElementById("pagination");
  const accountNameDisplay = document.getElementById("account-name-display");

  // Modals
  const transactionModal = new bootstrap.Modal(
    document.getElementById("transaction-modal")
  );
  const createAccountModal = new bootstrap.Modal(
    document.getElementById("create-account-modal")
  );

  // Forms
  const loginForm = document.getElementById("login-form");
  const registerBtn = document.getElementById("register-btn");
  const createAccountForm = document.getElementById("create-account-form");
  const transactionForm = document.getElementById("transaction-form");
  const txTypeSelect = document.getElementById("tx-type");
  const txToAccountGroup = document.getElementById("tx-to-account-group");

  // Auth handling
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const username = document.getElementById("username").value;
    const password = document.getElementById("password").value;
    await handleAuth(`${API_BASE}/auth/login`, { username, password });
  });

  registerBtn.addEventListener("click", async () => {
    const username = document.getElementById("username").value;
    const password = document.getElementById("password").value;
    await handleAuth(`${API_BASE}/auth/register`, { username, password });
  });

  async function handleAuth(url, body) {
    try {
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await resp.json();
      if (resp.ok) {
        token = data.token;
        localStorage.setItem("token", token);
        showMainSection();
      } else {
        showAlert(data.error, "danger");
      }
    } catch (err) {
      showAlert("Network error", "danger");
    }
  }

  document.getElementById("logout-btn").addEventListener("click", () => {
    token = null;
    localStorage.removeItem("token");
    loginSection.classList.remove("d-none");
    mainSection.classList.add("d-none");
  });

  // Main app logic
  async function showMainSection() {
    loginSection.classList.add("d-none");
    mainSection.classList.remove("d-none");
    await loadAccounts();
  }

  async function loadAccounts() {
    try {
      const resp = await fetch(`${API_BASE}/accounts`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.status === 401) {
        // Token expired or invalid
        document.getElementById("logout-btn").click();
        return;
      }
      if (resp.ok) {
        accounts = await resp.json();
        renderAccounts();
        updateTransferDestinations();
      }
    } catch (err) {
      console.error("Failed to load accounts:", err);
      showAlert("Failed to load accounts.", "danger");
    }
  }

  function renderAccounts() {
    accountsList.innerHTML = accounts
      .map(
        (acc) => `
              <div class="col-md-6 col-lg-4 mb-3">
                  <div class="card account-card" onclick="window.viewAccount(${
                    acc.id
                  })">
                      <div class="card-body">
                          <h5 class="card-title">${acc.name}</h5>
                          <p class="card-text fs-4">$${acc.balance.toFixed(
                            2
                          )}</p>
                      </div>
                  </div>
              </div>
          `
      )
      .join("");
  }

  function updateTransferDestinations() {
    const select = document.getElementById("tx-to-account");
    select.innerHTML =
      '<option value="">Select destination account</option>' +
      accounts
        .map(
          (acc) =>
            `<option value="${acc.id}">${acc.name} ($${acc.balance.toFixed(
              2
            )})</option>`
        )
        .join("");
  }

  createAccountForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("new-account-name").value;
    const initial = document.getElementById("new-initial-balance").value;
    try {
      const resp = await fetch(`${API_BASE}/accounts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name,
          initial_balance: Number(initial) || 0,
        }),
      });
      if (resp.ok) {
        createAccountForm.reset();
        createAccountModal.hide();
        showAlert("Account created successfully!", "success");
        await loadAccounts();
      } else {
        const data = await resp.json();
        showAlert(data.error, "danger");
      }
    } catch (err) {
      console.error("Failed to create account:", err);
      showAlert("Failed to create account.", "danger");
    }
  });

  window.viewAccount = async (id) => {
    currentAccount = id;
    accountDetails.classList.remove("d-none");
    await Promise.all([loadAccountDetails(), loadTransactions()]);
  };

  async function loadAccountDetails() {
    try {
      const resp = await fetch(`${API_BASE}/accounts/${currentAccount}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.ok) {
        const acc = await resp.json();
        accountNameDisplay.textContent = acc.name;
        document.getElementById("current-balance").textContent =
          acc.balance.toFixed(2);
      }
    } catch (err) {
      console.error("Failed to load account details:", err);
    }
  }

  async function loadTransactions(page = 1) {
    try {
      const resp = await fetch(
        `${API_BASE}/accounts/${currentAccount}/transactions?page=${page}&per_page=5`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (resp.ok) {
        const data = await resp.json();
        transactionsTable.innerHTML = data.transactions
          .map(
            (tx) => `
                      <tr>
                          <td>${tx.type.replace("_", " ")}</td>
                          <td class="${
                            tx.type.includes("in") || tx.type === "deposit"
                              ? "text-success"
                              : "text-danger"
                          }">$${tx.amount.toFixed(2)}</td>
                          <td>${tx.note || ""}</td>
                          <td>${new Date(tx.ts * 1000).toLocaleString()}</td>
                      </tr>
                  `
          )
          .join("");
        renderPagination(data.pagination);
      }
    } catch (err) {
      console.error("Failed to load transactions:", err);
    }
  }

  function renderPagination(p) {
    if (p.pages <= 1) {
      pagination.innerHTML = "";
      return;
    }
    let html = `<ul class="pagination justify-content-center">`;
    html += `<li class="page-item ${
      p.page === 1 ? "disabled" : ""
    }"><a class="page-link" href="#" onclick="window.loadPage(${
      p.page - 1
    })">Previous</a></li>`;
    for (let i = 1; i <= p.pages; i++) {
      html += `<li class="page-item ${
        p.page === i ? "active" : ""
      }"><a class="page-link" href="#" onclick="window.loadPage(${i})">${i}</a></li>`;
    }
    html += `<li class="page-item ${
      p.page === p.pages ? "disabled" : ""
    }"><a class="page-link" href="#" onclick="window.loadPage(${
      p.page + 1
    })">Next</a></li>`;
    html += `</ul>`;
    pagination.innerHTML = html;
  }

  window.loadPage = (page) => {
    loadTransactions(page);
  };

  // Transaction form handling
  txTypeSelect.addEventListener("change", (e) => {
    const isTransfer = e.target.value === "transfer";
    txToAccountGroup.classList.toggle("d-none", !isTransfer);
  });

  transactionForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const type = txTypeSelect.value;
    const amount = document.getElementById("tx-amount").value;
    const note = document.getElementById("tx-note").value;
    const toAccount = document.getElementById("tx-to-account").value;

    try {
      let url, body;
      if (type === "transfer") {
        url = `${API_BASE}/transfer`;
        body = {
          from_account: currentAccount,
          to_account: Number(toAccount),
          amount: Number(amount),
        };
      } else {
        url = `${API_BASE}/accounts/${currentAccount}/${type}`;
        body = { amount: Number(amount), note };
      }

      const resp = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });

      const data = await resp.json();
      if (resp.ok) {
        transactionForm.reset();
        txToAccountGroup.classList.add("d-none");
        transactionModal.hide();
        showAlert("Transaction successful!", "success");
        await Promise.all([
          loadAccounts(),
          loadAccountDetails(),
          loadTransactions(),
        ]);
      } else {
        showAlert(data.error, "danger");
      }
    } catch (err) {
      console.error("Transaction failed:", err);
      showAlert("Transaction failed.", "danger");
    }
  });

  function showAlert(message, type = "info") {
    const wrapper = document.createElement("div");
    wrapper.innerHTML = `<div class="alert alert-${type} alert-dismissible fade show" role="alert">
          ${message}
          <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
      </div>`;
    document.getElementById("alert-container").append(wrapper);
  }

  // Init
  if (token) {
    showMainSection();
  }
});
