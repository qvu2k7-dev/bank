// Celebration Journal - simple localStorage-backed journal
(() => {
  const ID_KEY = "celebration-journal:v1";
  const form = document.getElementById("entry-form");
  const dateInput = document.getElementById("entry-date");
  const titleInput = document.getElementById("entry-title");
  const textInput = document.getElementById("entry-text");
  const imageInput = document.getElementById("entry-image");
  const saveBtn = document.getElementById("save-btn");
  const clearBtn = document.getElementById("clear-form");
  const entriesEl = document.getElementById("entries");
  const search = document.getElementById("search");
  const exportBtn = document.getElementById("export");
  const importFile = document.getElementById("import-file");

  let entries = [];
  let editId = null;
  let autosaveTimer = null;
  const DRAFT_KEY = "celebration-journal:draft";

  function load() {
    try {
      entries = JSON.parse(localStorage.getItem(ID_KEY) || "[]");
    } catch (e) {
      entries = [];
    }
    render();
  }

  function saveStorage() {
    localStorage.setItem(ID_KEY, JSON.stringify(entries));
  }

  function scheduleAutosave() {
    if (autosaveTimer) clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => {
      saveStorage();
    }, 1400);
  }

  function render(filter) {
    entriesEl.innerHTML = "";
    const list = (filter ? entries.filter(filter) : entries)
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date));
    if (list.length === 0) {
      entriesEl.innerHTML = '<p class="muted">No entries yet</p>';
      return;
    }
    for (const e of list) {
      const div = document.createElement("article");
      div.className = "entry";
      div.innerHTML = `<h3>${escapeHtml(
        e.title || "Untitled"
      )}</h3><div class="meta">${e.date}</div><p>${escapeHtml(
        e.text || ""
      )}</p>`;
      if (e.image) {
        const img = document.createElement("img");
        img.src = e.image;
        div.appendChild(img);
      }
      // tags
      if (e.tags && e.tags.length) {
        const tagWrap = document.createElement("div");
        tagWrap.className = "tag-list";
        for (const t of e.tags) {
          const span = document.createElement("span");
          span.className = "tag";
          span.textContent = t;
          tagWrap.appendChild(span);
        }
        div.appendChild(tagWrap);
      }
      const ctrl = document.createElement("div");
      ctrl.className = "controls";
      const edit = document.createElement("button");
      edit.textContent = "Edit";
      edit.addEventListener("click", () => startEdit(e.id));
      const del = document.createElement("button");
      del.textContent = "Delete";
      del.addEventListener("click", () => removeEntry(e.id));
      ctrl.appendChild(edit);
      ctrl.appendChild(del);
      div.appendChild(ctrl);
      entriesEl.appendChild(div);
    }
    renderTagCloud();
    renderMiniCalendar();
  }

  // DRAFT autosave/load
  function saveDraft() {
    const draft = {
      date: dateInput.value,
      title: titleInput.value,
      text: textInput.value,
      tags: document.getElementById("entry-tags").value,
    };
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      document.getElementById("autosave-status").textContent = "Draft saved";
      setTimeout(() => {
        document.getElementById("autosave-status").textContent = "";
      }, 1200);
    } catch (e) {}
  }
  function loadDraft() {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (d) {
        dateInput.value = d.date || "";
        titleInput.value = d.title || "";
        textInput.value = d.text || "";
        document.getElementById("entry-tags").value = d.tags || "";
      }
    } catch (e) {}
  }

  // Tag cloud: collect tags and render clickable chips
  function renderTagCloud() {
    const cloud = document.getElementById("tag-cloud");
    if (!cloud) return;
    cloud.innerHTML = "";
    const counts = {};
    for (const e of entries) {
      for (const t of e.tags || []) {
        counts[t] = (counts[t] || 0) + 1;
      }
    }
    const tags = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    for (const t of tags) {
      const s = document.createElement("button");
      s.className = "tag";
      s.textContent = `${t} (${counts[t]})`;
      s.addEventListener("click", () => {
        document.getElementById("filter-tags").value = t;
        document
          .getElementById("filter-tags")
          .dispatchEvent(new Event("input"));
      });
      cloud.appendChild(s);
    }
  }

  // Mini calendar for current month (simple)
  function renderMiniCalendar() {
    const cal = document.getElementById("mini-calendar");
    if (!cal) return;
    cal.innerHTML = "";
    const now = calendarCursor || new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const start = new Date(year, month, 1);
    const end = new Date(year, month + 1, 0);
    const days = end.getDate();
    // collect dates with entries
    const datesSet = new Set(entries.map((e) => e.date));
    for (let d = 1; d <= days; d++) {
      const iso = new Date(year, month, d).toISOString().slice(0, 10);
      const span = document.createElement("div");
      span.className = "day";
      span.textContent = d;
      if (datesSet.has(iso)) {
        span.classList.add("has-entry");
        span.addEventListener("click", () => {
          render((x) => x.date === iso);
        });
      }
      cal.appendChild(span);
    }
  }

  // calendar navigation state
  let calendarCursor = new Date();
  const calPrev = document.getElementById("cal-prev");
  const calNext = document.getElementById("cal-next");
  const calTitle = document.getElementById("cal-title");
  if (calPrev && calNext && calTitle) {
    calPrev.addEventListener("click", () => {
      calendarCursor = new Date(
        calendarCursor.getFullYear(),
        calendarCursor.getMonth() - 1,
        1
      );
      calTitle.textContent = calendarCursor.toLocaleString(undefined, {
        month: "long",
        year: "numeric",
      });
      renderMiniCalendar();
    });
    calNext.addEventListener("click", () => {
      calendarCursor = new Date(
        calendarCursor.getFullYear(),
        calendarCursor.getMonth() + 1,
        1
      );
      calTitle.textContent = calendarCursor.toLocaleString(undefined, {
        month: "long",
        year: "numeric",
      });
      renderMiniCalendar();
    });
    calTitle.textContent = calendarCursor.toLocaleString(undefined, {
      month: "long",
      year: "numeric",
    });
  }

  // pagination
  let currentPage = 1;
  const pageSizeEl = document.getElementById("page-size");
  let pageSize = pageSizeEl ? parseInt(pageSizeEl.value, 10) || 10 : 10;
  function renderPage() {
    const nodes = Array.from(entriesEl.querySelectorAll(".entry"));
    const total = nodes.length;
    const pages = Math.max(1, Math.ceil(total / pageSize));
    currentPage = Math.min(currentPage, pages);
    const start = (currentPage - 1) * pageSize;
    const end = start + pageSize;
    nodes.forEach(
      (n, i) => (n.style.display = i >= start && i < end ? "" : "none")
    );
    const info = document.getElementById("page-info");
    if (info) info.textContent = `Page ${currentPage} / ${pages}`;
  }
  const pagePrev = document.getElementById("page-prev");
  const pageNext = document.getElementById("page-next");
  if (pageSizeEl)
    pageSizeEl.addEventListener("change", () => {
      pageSize = parseInt(pageSizeEl.value, 10) || 10;
      currentPage = 1;
      render();
      renderPage();
    });
  if (pagePrev)
    pagePrev.addEventListener("click", () => {
      currentPage = Math.max(1, currentPage - 1);
      renderPage();
    });
  if (pageNext)
    pageNext.addEventListener("click", () => {
      currentPage = currentPage + 1;
      renderPage();
    });

  // wrap render to call renderPage after DOM produced
  const originalRender = render;
  render = function (filter) {
    originalRender(filter);
    renderPage();
  };

  // Sync toggle: optional firebase-client.js loader
  let firebaseClient = null;
  const syncToggle = document.getElementById("sync-toggle");
  const syncStatus = document.getElementById("sync-status");
  const syncNowBtn = document.getElementById("sync-now");
  let syncEnabled = false;
  if (syncToggle)
    syncToggle.addEventListener("click", async () => {
      if (!firebaseClient) {
        try {
          firebaseClient = await import("./firebase-client.js");
          if (firebaseClient && firebaseClient.init)
            await firebaseClient.init();
          if (syncStatus) syncStatus.textContent = "Sync enabled";
          syncToggle.textContent = "Disable Sync";
          syncEnabled = true;
          // initial pull & merge when enabling
          try {
            await performPullAndMerge();
          } catch (e) {
            console.error("initial pull failed", e);
          }
        } catch (e) {
          alert(
            "Firebase client not found or failed to init. Add firebase-client.js and configure."
          );
          console.error(e);
        }
      } else {
        try {
          if (firebaseClient && firebaseClient.shutdown)
            await firebaseClient.shutdown();
          firebaseClient = null;
          if (syncStatus) syncStatus.textContent = "Local";
          syncToggle.textContent = "Enable Sync";
          syncEnabled = false;
        } catch (e) {
          firebaseClient = null;
          if (syncStatus) syncStatus.textContent = "Local";
        }
      }
    });

  // Sync helpers
  function touchUpdatedAt(entry) {
    const now = new Date().toISOString();
    entry.updatedAt = now;
    return entry;
  }

  async function performPush(entry) {
    if (!firebaseClient || !firebaseClient.pushEntry) return null;
    try {
      return await firebaseClient.pushEntry(entry);
    } catch (e) {
      console.error("push failed", e);
      return null;
    }
  }

  async function performPull() {
    if (!firebaseClient || !firebaseClient.pullEntries) return [];
    try {
      return await firebaseClient.pullEntries();
    } catch (e) {
      console.error("pull failed", e);
      return [];
    }
  }

  // Merge remote entries into local entries using last-write-wins on updatedAt
  async function performPullAndMerge() {
    const remote = await performPull();
    if (!Array.isArray(remote)) return;
    const byId = new Map(entries.map((e) => [e.id, e]));
    let changed = false;
    for (const r of remote) {
      if (!r.id) continue;
      const local = byId.get(r.id);
      if (!local) {
        byId.set(r.id, r);
        changed = true;
      } else {
        const lr = local.updatedAt || "";
        const rr = r.updatedAt || "";
        if (rr > lr) {
          byId.set(r.id, r);
          changed = true;
        }
      }
    }
    if (changed) {
      entries = Array.from(byId.values());
      saveStorage();
      render();
    }
  }

  // Sync Now button
  if (syncNowBtn)
    syncNowBtn.addEventListener("click", async () => {
      if (!firebaseClient) {
        alert("Sync client not initialized. Enable sync first.");
        return;
      }
      syncStatus.textContent = "Syncing...";
      try {
        // push local entries (ensure updatedAt)
        for (const e of entries) {
          touchUpdatedAt(e);
          await performPush(e);
        }
        // pull and merge
        await performPullAndMerge();
        syncStatus.textContent = "Synced";
        setTimeout(() => {
          if (syncStatus) syncStatus.textContent = "Sync enabled";
        }, 1200);
      } catch (e) {
        console.error(e);
        syncStatus.textContent = "Sync error";
      }
    });

  function escapeHtml(s) {
    return String(s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        }[c])
    );
  }

  function startEdit(id) {
    const e = entries.find((x) => x.id === id);
    if (!e) return;
    editId = id;
    dateInput.value = e.date;
    titleInput.value = e.title;
    textInput.value = e.text;
    document.getElementById("entry-tags").value = (e.tags || []).join(", ");
  }

  function removeEntry(id) {
    if (!confirm("Delete this entry?")) return;
    entries = entries.filter((x) => x.id !== id);
    saveStorage();
    render();
  }

  function clearForm() {
    editId = null;
    form.reset();
    document.getElementById("entry-tags").value = "";
  }

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    saveBtn.disabled = true;
    const dt = dateInput.value || new Date().toISOString().slice(0, 10);
    const title = titleInput.value.trim();
    const text = textInput.value.trim();
    const tagsRaw = document.getElementById("entry-tags").value || "";
    const tags = tagsRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    let imgData = null;
    if (imageInput.files && imageInput.files[0]) {
      imgData = await resizeImageToDataURL(imageInput.files[0], 1200);
    }
    if (editId) {
      const idx = entries.findIndex((x) => x.id === editId);
      if (idx >= 0) {
        entries[idx] = touchUpdatedAt({
          ...entries[idx],
          date: dt,
          title,
          text,
          image: imgData || entries[idx].image,
          tags: tags.length ? tags : entries[idx].tags || [],
        });
      }
    } else {
      const newEntry = touchUpdatedAt({
        id: "e_" + Date.now(),
        date: dt,
        title,
        text,
        image: imgData,
        tags: tags,
      });
      entries.push(newEntry);
    }
    saveStorage();
    scheduleAutosave();
    render();
    clearForm();
    saveBtn.disabled = false;
    // If sync is enabled, try to push the latest entry(s)
    if (syncEnabled && firebaseClient && firebaseClient.pushEntry) {
      (async () => {
        try {
          for (const e of entries) {
            await performPush(e);
          }
        } catch (e) {
          console.error("background push error", e);
        }
      })();
    }
  });

  clearBtn.addEventListener("click", () => clearForm());

  // autosave draft on input (debounced)
  ["input", "change"].forEach((ev) => {
    document.getElementById("entry-form").addEventListener(ev, () => {
      if (autosaveTimer) clearTimeout(autosaveTimer);
      autosaveTimer = setTimeout(saveDraft, 900);
    });
  });

  // load draft on startup
  loadDraft();

  search.addEventListener("input", () => {
    const q = search.value.trim().toLowerCase();
    if (!q) {
      render();
      return;
    }
    render(
      (x) =>
        (x.title || "").toLowerCase().includes(q) ||
        (x.text || "").toLowerCase().includes(q)
    );
  });

  // tag filter
  const filterTags = document.getElementById("filter-tags");
  filterTags.addEventListener("input", () => {
    const t = filterTags.value.trim().toLowerCase();
    if (!t) {
      render();
      return;
    }
    render((x) => (x.tags || []).some((tag) => tag.toLowerCase().includes(t)));
  });

  exportBtn.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(entries, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "celebration-journal.json";
    a.click();
    URL.revokeObjectURL(url);
  });

  importFile.addEventListener("change", async (ev) => {
    const f = ev.target.files && ev.target.files[0];
    if (!f) return;
    const txt = await f.text();
    try {
      const imported = JSON.parse(txt);
      if (Array.isArray(imported)) {
        // merge by id (avoid duplicates)
        const byId = new Map(entries.map((e) => [e.id, e]));
        let added = 0;
        for (const e of imported) {
          // ensure imported entries have updatedAt
          if (!e.updatedAt) e.updatedAt = new Date().toISOString();
          if (!byId.has(e.id)) {
            byId.set(e.id, e);
            added++;
          }
        }
        entries = Array.from(byId.values());
        saveStorage();
        render();
        alert(
          "Imported " +
            added +
            " new entries (" +
            imported.length +
            " total in file)"
        );
      }
    } catch (e) {
      alert("Invalid JSON");
    }
  });

  function fileToDataURL(file) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = rej;
      r.readAsDataURL(file);
    });
  }

  // client-side image resize to limit localStorage usage
  function resizeImageToDataURL(file, maxDim = 1200) {
    return new Promise((res, rej) => {
      try {
        const img = new Image();
        const reader = new FileReader();
        reader.onload = () => {
          img.onload = () => {
            let w = img.width,
              h = img.height;
            const scale = Math.min(1, maxDim / Math.max(w, h));
            if (scale < 1) {
              w = Math.round(w * scale);
              h = Math.round(h * scale);
            }
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, w, h);
            const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
            res(dataUrl);
          };
          img.onerror = rej;
          img.src = reader.result;
        };
        reader.onerror = rej;
        reader.readAsDataURL(file);
      } catch (e) {
        rej(e);
      }
    });
  }

  load();
})();
