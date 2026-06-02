/* JetFill — dashboard.js : render and manage the application list. */

document.addEventListener("DOMContentLoaded", render);

async function render() {
  const items = await JetFillTracker.list();
  const list = document.getElementById("list");
  const empty = document.getElementById("empty");

  renderStats(items);

  if (!items.length) {
    empty.classList.remove("hidden");
    list.innerHTML = "";
    return;
  }
  empty.classList.add("hidden");

  list.innerHTML = "";
  for (const item of items) {
    list.appendChild(renderCard(item));
  }
}

function renderStats(items) {
  const total = items.length;
  const interviewing = items.filter((i) => i.status === "Interviewing").length;
  const offers = items.filter((i) => i.status === "Offer").length;
  const stats = document.getElementById("stats");
  stats.innerHTML = "";
  [
    { n: total, l: "Total" },
    { n: interviewing, l: "Interviewing" },
    { n: offers, l: "Offers" }
  ].forEach((s) => {
    const el = document.createElement("div");
    el.className = "stat";
    el.innerHTML = `<div class="n">${s.n}</div><div class="l">${s.l}</div>`;
    stats.appendChild(el);
  });
}

function renderCard(item) {
  const li = document.createElement("li");
  li.className = "card";

  const date = new Date(item.date).toLocaleDateString();
  const host = safeHost(item.url);

  const info = document.createElement("div");
  info.className = "info";
  info.innerHTML = `
    <div class="role">${escapeHtml(item.role || "Untitled role")}</div>
    <div class="company">${escapeHtml(item.company || host || "")}</div>
    <div class="meta">
      <span>${date}</span>
      ${item.url ? `<a href="${escapeAttr(item.url)}" target="_blank" rel="noopener">${escapeHtml(host)}</a>` : ""}
    </div>`;

  const select = document.createElement("select");
  select.className = "status";
  select.dataset.s = item.status;
  JetFillTracker.STATUSES.forEach((s) => {
    const opt = document.createElement("option");
    opt.value = s;
    opt.textContent = s;
    if (s === item.status) opt.selected = true;
    select.appendChild(opt);
  });
  select.addEventListener("change", async () => {
    await JetFillTracker.update(item.id, { status: select.value });
    select.dataset.s = select.value;
  });

  const del = document.createElement("button");
  del.className = "del";
  del.textContent = "Remove";
  del.addEventListener("click", async () => {
    await JetFillTracker.remove(item.id);
    render();
  });

  li.append(info, select, del);
  return li;
}

function safeHost(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); }
  catch { return ""; }
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
function escapeAttr(s) { return escapeHtml(s).replace(/'/g, "&#39;"); }
