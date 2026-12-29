// ----- Data: saved in this browser -----
const STORAGE_KEY = "trading-dashboard";
let account = { startingBalance: 0 };
let trades = []; // { id, date, instrument, direction, result, status }
let editingId = null;
let canSave = true;

// Rejects damaged or wrong files before they replace your data
function isValid(data) {
  return data && data.account && Number.isFinite(data.account.startingBalance) &&
    Array.isArray(data.trades) && data.trades.every((t) =>
      t && typeof t.id === "string" && typeof t.date === "string" &&
      typeof t.instrument === "string" && Number.isFinite(t.result) &&
      ["Buy", "Sell"].includes(t.direction) && ["Open", "Closed"].includes(t.status)) &&
    (data.account.flows === undefined || (Array.isArray(data.account.flows) &&
      data.account.flows.every((f) => f && typeof f.id === "string" &&
        typeof f.date === "string" && Number.isFinite(f.amount))));
}

function load() {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return;
    const data = JSON.parse(text);
    if (!isValid(data)) throw new Error("Invalid data");
    ({ account, trades } = data);
  } catch (error) {
    canSave = false; // never overwrite data we could not read
    alert("Saved data could not be read. Nothing new will be saved until you import a backup.");
  }
}

function save() {
  if (!canSave) return alert("Not saved. Import a backup first.");
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ account, trades }));
  } catch (error) {
    alert("Your browser blocked saving. Export a backup now.");
  }
}

function renderAll() {
  trades.sort((a, b) => a.date.localeCompare(b.date));
  renderStats();
  renderTrades();
  renderCalendar();
  renderChart();
  renderAnalytics();
  renderFlows();
}

// ----- Helpers -----
const $ = (id) => document.getElementById(id);
const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

// Green for profit, red for loss, white for zero
function colour(element, value) {
  element.classList.toggle("profit", value > 0);
  element.classList.toggle("loss", value < 0);
}

// ----- Statistics -----
const sum = (list) => list.reduce((total, n) => total + n, 0);
const closedTrades = () => trades.filter((t) => t.status === "Closed");

// Walks through deposits, withdrawals and trades in date order
function performance() {
  const flows = account.flows || [];
  const events = [...flows, ...closedTrades()].sort((a, b) =>
    a.date.localeCompare(b.date) || ("amount" in b) - ("amount" in a));
  let balance = account.startingBalance;
  let growth = 1, peakGrowth = 1, drawdownPct = 0;
  let pnl = 0, peakPnl = 0, drawdown = 0;

  events.forEach((e) => {
    if ("amount" in e) { balance += e.amount; return; }
    if (balance > 0) growth *= Math.max(0, 1 + e.result / balance);
    balance += e.result;
    pnl += e.result;
    peakPnl = Math.max(peakPnl, pnl);
    peakGrowth = Math.max(peakGrowth, growth);
    drawdown = Math.max(drawdown, peakPnl - pnl);
    drawdownPct = Math.max(drawdownPct, (1 - growth / peakGrowth) * 100);
  });
  return { balance, pnl, drawdown, drawdownPct, returnPct: (growth - 1) * 100 };
}

function profitFactor() {
  const results = closedTrades().map((t) => t.result);
  const gains = sum(results.filter((r) => r > 0));
  const losses = -sum(results.filter((r) => r < 0));
  return losses ? (gains / losses).toFixed(2) : "N/A";
}

function renderStats() {
  const closed = closedTrades();
  const p = performance();
  const share = (test) => (closed.length ? (closed.filter(test).length / closed.length) * 100 : 0);
  const win = share((t) => t.result > 0);
  const lossEnd = win + share((t) => t.result < 0);

  $("balance").textContent = money.format(p.balance);
  $("starting").textContent = money.format(account.startingBalance);
  $("return").textContent = p.returnPct.toFixed(2) + "%";
  $("count").textContent = trades.length;
  $("winrate").textContent = win.toFixed(1) + "%";
  $("factor").textContent = profitFactor();
  $("ring").style.background = `conic-gradient(var(--green) 0 ${win}%, var(--red) 0 ${lossEnd}%, var(--border) 0)`;
  colour($("return"), p.returnPct);
}

// ----- Analytics -----
function renderAnalytics() {
  const closed = closedTrades();
  const results = closed.map((t) => t.result);
  const wins = results.filter((r) => r > 0);
  const losses = results.filter((r) => r < 0);
  const average = (list) => (list.length ? sum(list) / list.length : 0);
  let streak = 0, worstStreak = 0;
  results.forEach((r) => {
    streak = r < 0 ? streak + 1 : 0;
    worstStreak = Math.max(worstStreak, streak);
  });
  const p = performance();

  $("metrics").innerHTML = [
    ["Closed trades", closed.length],
    ["Net P&L", money.format(p.pnl)],
    ["Average planned R:R", averageRatio(trades)],
    ["Profit factor", losses.length ? (sum(wins) / -sum(losses)).toFixed(2) : "N/A"],
    ["Expectancy per trade", money.format(average(results))],
    ["Average win", money.format(average(wins))],
    ["Average loss", money.format(average(losses))],
    ["Largest win", money.format(Math.max(0, ...wins))],
    ["Largest loss", money.format(Math.min(0, ...losses))],
    ["Max drawdown", `${money.format(p.drawdown)} / ${p.drawdownPct.toFixed(1)}%`],
    ["Longest losing streak", worstStreak],
  ].map(([name, value]) => `<div><span>${name}</span><strong>${value}</strong></div>`).join("");
}

// ----- Deposits and withdrawals -----
function renderFlows() {
  const body = $("flows-body");
  body.innerHTML = "";
  (account.flows || []).forEach((flow) => {
    const row = body.insertRow();
    row.insertCell().textContent = new Date(flow.date + "T00:00").toLocaleDateString("en-GB");
    row.insertCell().textContent = flow.amount > 0 ? "Deposit" : "Withdrawal";
    row.insertCell().textContent = money.format(Math.abs(flow.amount));
    const button = document.createElement("button");
    button.className = "small-btn";
    button.textContent = "Delete";
    button.addEventListener("click", () => {
      if (!confirm("Delete this entry?")) return;
      account.flows = account.flows.filter((f) => f.id !== flow.id);
      save();
      renderAll();
    });
    row.insertCell().appendChild(button);
  });
}

$("flow-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const sign = $("c-type").value === "Deposit" ? 1 : -1;
  account.flows = (account.flows || []).concat({
    id: String(Date.now()),
    date: $("c-date").value,
    amount: sign * Number($("c-amount").value),
  });
  save();
  $("c-amount").value = "";
  renderAll();
});

// ----- Trades table -----
function renderTrades() {
  const body = $("trades-body");
  const journal = $("page-title").textContent === "Log a New Trade";
  document.querySelector("th.actions").hidden = !journal;
  body.innerHTML = "";

  if (trades.length === 0) {
    body.innerHTML = '<tr><td colspan="7" class="empty">No trades recorded yet.</td></tr>';
    return;
  }

  $("tools").hidden = !journal;
  const filter = journal ? $("filter").value : "All trades";
  const newest = [...trades].reverse().filter((t) =>
    filter === "All trades" || (filter === "Open" ? t.status === "Open" :
      t.status === "Closed" && (filter === "Wins" ? t.result > 0 : t.result < 0)));
  (journal ? newest : newest.slice(0, 10)).forEach((t) => {
    const row = body.insertRow();
    const closed = t.status === "Closed";
    const date = new Date(t.date + "T00:00").toLocaleDateString("en-GB");
    [date, t.instrument, t.direction, closed ? money.format(t.result) : "Pending", t.status]
      .forEach((value) => { row.insertCell().textContent = value; });
    if (closed) colour(row.cells[3], t.result);
    const ratio = plannedRatio(t);
    row.insertCell().textContent = ratio === null ? "-" : "1 : " + ratio.toFixed(2);

    if (journal) {
      const cell = row.insertCell();
      [["Edit", () => startEdit(t)], ["Delete", () => deleteTrade(t)]].forEach(([text, action]) => {
        const button = document.createElement("button");
        button.className = "small-btn";
        button.textContent = text;
        button.addEventListener("click", action);
        cell.appendChild(button);
      });
    }
  });
}

// ----- Add, edit, delete -----
function resetForm() {
  editingId = null;
  $("trade-form").reset();
  $("f-date").value = dateKey(new Date());
  $("f-result").disabled = false;
  $("form-title").textContent = "Add trade";
  $("save-btn").textContent = "Add trade";
  }

function startEdit(trade) {
  editingId = trade.id;
  ["date", "instrument", "direction", "status"].forEach((key) => { $("f-" + key).value = trade[key]; });
  $("f-result").value = trade.result;
  $("f-result").disabled = trade.status === "Open";
  $("form-title").textContent = "Edit trade";
  $("save-btn").textContent = "Save changes";
  $("f-risk").value = trade.risk || "";
  $("f-reward").value = trade.reward || "";
  $("trade-dialog").showModal();
}

function deleteTrade(trade) {
  if (!confirm("Delete this trade? This cannot be undone.")) return;
  trades = trades.filter((t) => t.id !== trade.id);
  if (editingId === trade.id) resetForm();
  save();
  renderAll();
}

$("trade-form").addEventListener("submit", (event) => {
  event.preventDefault(); // stops the page reloading
  const open = $("f-status").value === "Open";
  const trade = {
    id: editingId || String(Date.now()),
    date: $("f-date").value,
    instrument: $("f-instrument").value.trim().toUpperCase(),
    direction: $("f-direction").value,
    status: $("f-status").value,
    result: open ? 0 : Number($("f-result").value),
    risk: Number($("f-risk").value) || 0,
    reward: Number($("f-reward").value) || 0,
  };
  trades = trades.filter((t) => t.id !== trade.id).concat(trade);
  save();
  resetForm();
  $("trade-dialog").close();
  renderAll();
});
$("cancel-btn").addEventListener("click", () => $("trade-dialog").close());
$("new-btn").addEventListener("click", () => {
  resetForm();
  $("trade-dialog").showModal();
});
$("filter").addEventListener("change", renderTrades);
$("f-status").addEventListener("change", () => {
  $("f-result").disabled = $("f-status").value === "Open";
});

// ----- Settings and backup -----
$("balance-form").addEventListener("submit", (event) => {
  event.preventDefault();
  account.startingBalance = Number($("f-balance").value);
  save();
  renderAll();
  alert("Starting balance updated.");
});

$("export-btn").addEventListener("click", () => {
  const file = new Blob([JSON.stringify({ account, trades }, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = `trading-backup-${dateKey(new Date())}.json`;
  link.click();
});

$("import-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!isValid(data)) throw new Error("Invalid file");
    if (confirm("Replace all current data with this backup?")) {
      ({ account, trades } = data);
      canSave = true;
      save();
      resetForm();
      $("f-balance").value = account.startingBalance;
      renderAll();
    }
  } catch (error) {
    alert("That is not a valid backup file.");
  }
  event.target.value = "";
});

// ----- Equity curve -----
const chartBox = document.querySelector(".chart");
const emptyChart = chartBox.innerHTML;
let period = "day";

function periodKey(date) {
  if (period === "month") return date.slice(0, 7);
  if (period === "day") return date;
  const monday = new Date(date + "T00:00");
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return dateKey(monday);
}

function periodLabel(key) {
  const options = period === "month" ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" };
  return new Date((period === "month" ? key + "-01" : key) + "T00:00").toLocaleDateString("en-GB", options);
}

function renderChart() {
  const totals = new Map();
  closedTrades().forEach((t) => totals.set(periodKey(t.date), (totals.get(periodKey(t.date)) || 0) + t.result));
  chartBox.classList.toggle("filled", totals.size > 0);
  if (!totals.size) {
    chartBox.innerHTML = emptyChart;
    return;
  }

  let running = 0;
  const data = [...totals].sort().map(([key, value]) => ({ label: periodLabel(key), value: (running += value) }));
  const all = [{ label: "Start", value: 0 }, ...data];
  const low = Math.min(...all.map((d) => d.value));
  const high = Math.max(...all.map((d) => d.value));
  const range = high - low || 1;
  const x = (i) => (i / (all.length - 1)) * 100;
  const y = (v) => ((high - v) / range) * 100;
  const points = all.map((d, i) => `${x(i)},${y(d.value)}`).join(" ");
  const dots = all.map((d, i) => `<i class="dot" style="left:${x(i)}%;top:${y(d.value)}%" title="${d.label}: ${money.format(d.value)}">${all.length <= 8 ? `<span>${money.format(d.value)}</span>` : ""}</i>`).join("");

  chartBox.innerHTML = `<div class="graph">
    <div class="y"><span>${money.format(high)}</span><span>${money.format((high + low) / 2)}</span><span>${money.format(low)}</span></div>
    <div class="plot">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <line x1="0" x2="100" y1="${y(0)}" y2="${y(0)}" stroke="var(--muted)" stroke-dasharray="4" vector-effect="non-scaling-stroke"/>
        <polyline points="${points}" fill="none" stroke="${running >= 0 ? "var(--green)" : "var(--red)"}" stroke-width="2" vector-effect="non-scaling-stroke"/>
      </svg>${dots}
    </div>
    <div class="x"><span>Start</span><span>${data.length > 2 ? data[Math.floor((data.length - 1) / 2)].label : ""}</span><span>${data[data.length - 1].label}</span></div>
  </div>`;
}

document.querySelectorAll("#periods button").forEach((button) => {
  button.addEventListener("click", () => {
    period = button.dataset.period;
    document.querySelectorAll("#periods button").forEach((b) => b.classList.toggle("on", b === button));
    renderChart();
  });
});

// ----- Risk to reward and day details -----
const plannedRatio = (t) => (t.risk > 0 && t.reward > 0 ? t.reward / t.risk : null);
function averageRatio(list) {
  const ratios = list.map(plannedRatio).filter((r) => r !== null);
  return ratios.length ? "1 : " + (sum(ratios) / ratios.length).toFixed(2) : "N/A";
}

function openDay(key) {
  const list = trades.filter((t) => t.date === key);
  const closed = list.filter((t) => t.status === "Closed");
  $("day-title").textContent = new Date(key + "T00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  $("day-stats").innerHTML = [
    ["Trades", list.length],
    ["Wins", closed.filter((t) => t.result > 0).length],
    ["Losses", closed.filter((t) => t.result < 0).length],
    ["Net P&L", money.format(sum(closed.map((t) => t.result)))],
    ["Average R:R", averageRatio(list)],
  ].map(([name, value]) => `<div><span>${name}</span><strong>${value}</strong></div>`).join("");
  $("day-list").replaceChildren(...list.map((t) => {
    const item = document.createElement("li");
    item.textContent = `${t.instrument}, ${t.direction}, ${t.status === "Open" ? "open" : money.format(t.result)}`;
    return item;
  }));
  $("day-dialog").showModal();
}

// ----- Calendar -----
let shownMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

// Turns a date into "YYYY-MM-DD" using your local time
function dateKey(date) {
  return date.toLocaleDateString("en-CA");
}

function renderCalendar() {
  const year = shownMonth.getFullYear();
  const month = shownMonth.getMonth();
  const calendar = $("calendar");

  $("month-label").textContent = shownMonth.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  calendar.innerHTML = "";

  ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((name) => {
    calendar.insertAdjacentHTML("beforeend", `<div class="weekday">${name}</div>`);
  });

  // Blank boxes so the 1st lands on the correct weekday (Monday first)
  const blanks = (shownMonth.getDay() + 6) % 7;
  for (let i = 0; i < blanks; i++) {
    calendar.appendChild(document.createElement("div"));
  }

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  for (let day = 1; day <= daysInMonth; day++) {
    const key = dateKey(new Date(year, month, day));
    const pnl = trades
      .filter((t) => t.date === key && t.status === "Closed")
      .reduce((sum, t) => sum + t.result, 0);

    const box = document.createElement("button");
    box.className = "day" + (pnl > 0 ? " up" : pnl < 0 ? " down" : "");
    box.addEventListener("click", () => openDay(key));
    if (key === dateKey(new Date())) box.classList.add("today");
    const count = trades.filter((t) => t.date === key).length;
    box.innerHTML = `<small>${day}</small><em>${count ? count + (count === 1 ? " trade" : " trades") : ""}</em><span>${money.format(pnl)}</span>`;
    colour(box.lastChild, pnl);
    if (pnl === 0) box.lastChild.classList.add("muted");
    calendar.appendChild(box);
  }
}

function changeMonth(step) {
  shownMonth = new Date(shownMonth.getFullYear(), shownMonth.getMonth() + step, 1);
  renderCalendar();
}
$("prev-month").addEventListener("click", () => changeMonth(-1));
$("next-month").addEventListener("click", () => changeMonth(1));

// ----- Sidebar navigation -----
document.querySelectorAll(".nav-btn").forEach((button) => {
  button.addEventListener("click", () => {
    const view = button.dataset.view;

    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b === button));
    document.querySelectorAll("[data-section]").forEach((section) => {
      section.hidden = !section.dataset.section.split(" ").includes(view);
    });

    $("page-title").textContent = button.textContent;
    $("trades-title").textContent = view === "journal" ? "All trades" : "Recent trades";
    renderTrades();
  });
});

// ----- Start -----
$("today").textContent = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
load();
resetForm();
$("c-date").value = dateKey(new Date());
$("f-balance").value = account.startingBalance;
renderAll();

// ----- Greeting -----
function greet() {
  const hour = new Date().getHours();
  const part = hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 18 ? "afternoon" : "evening";
  $("greeting").textContent = `Good ${part}, Tameem`;
}
greet();
setInterval(greet, 60000);

// ----- Theme and sidebar (remembered on this device) -----
function remember(key, value) {
  try { localStorage.setItem(key, value); } catch (error) {}
}
function recall(key) {
  try { return localStorage.getItem(key); } catch (error) { return null; }
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll("#themes button").forEach((b) => b.classList.toggle("on", b.dataset.theme === theme));
  remember("journal-theme", theme);
}
document.querySelectorAll("#themes button").forEach((b) => b.addEventListener("click", () => setTheme(b.dataset.theme)));
setTheme(recall("journal-theme") || "dark");

const narrow = window.innerWidth <= 800;
document.body.classList.toggle("nav-hidden", narrow || recall("journal-nav") === "hidden");
$("menu-btn").addEventListener("click", () => {
  const hidden = document.body.classList.toggle("nav-hidden");
  remember("journal-nav", hidden ? "hidden" : "shown");
});