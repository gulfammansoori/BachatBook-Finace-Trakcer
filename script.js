const CATEGORIES = {
  expense: ["Food", "Rent", "Travel", "Bills", "Shopping", "Other"],
  income: ["Salary", "Freelance", "Gift", "Other"]
};
const DATA_KEY = "financeTransactions";
const THEME_KEY = "financeTheme";
const BUDGET_KEY = "financeBudget";

const $ = (id) => document.getElementById(id);

// Indian number grouping, e.g. ₹1,45,000
const money = new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR",
  minimumFractionDigits: 0, maximumFractionDigits: 2
});

let transactions = loadData();

/* ---------- Storage ---------- */
function loadData() {
  try {
    const data = JSON.parse(localStorage.getItem(DATA_KEY));
    return Array.isArray(data) ? data : [];
  } catch {
    return []; // missing access or damaged data
  }
}

function saveData() {
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(transactions));
  } catch {
    $("message").textContent = "Could not save. Browser storage is full or blocked.";
  }
}

/* ---------- Helpers ---------- */
// Today in local time (toISOString would give the UTC date)
function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDate(iso, options = { day: "numeric", month: "short", year: "numeric" }) {
  return new Date(iso + "T00:00:00").toLocaleDateString("en-IN", options);
}

// Create an element. textContent keeps user text from being read as HTML.
function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function sum(items, type) {
  // Add in paise to avoid decimal rounding errors
  return items
    .filter((t) => t.type === type)
    .reduce((total, t) => total + Math.round(t.amount * 100), 0) / 100;
}

/* ---------- Rendering ---------- */
function updateCategories() {
  $("category").replaceChildren(
    ...CATEGORIES[$("type").value].map((name) => new Option(name, name))
  );
}

function updateMonths(selected) {
  const months = [...new Set(transactions.map((t) => t.date.slice(0, 7)))].sort().reverse();
  const options = months.map((m) =>
    new Option(formatDate(m + "-01", { month: "long", year: "numeric" }), m)
  );
  $("monthFilter").replaceChildren(new Option("All months", "all"), ...options);
  $("monthFilter").value = months.includes(selected) ? selected : "all";
}

function renderCards(items) {
  const income = sum(items, "income");
  const expense = sum(items, "expense");
  $("totalIncome").textContent = money.format(income);
  $("totalExpense").textContent = money.format(expense);
  $("netBalance").textContent = money.format((Math.round(income * 100) - Math.round(expense * 100)) / 100);
}

function renderChart(items) {
  const totals = CATEGORIES.expense
    .map((name) => ({
      name,
      total: sum(items.filter((t) => t.category === name), "expense")
    }))
    .sort((a, b) => b.total - a.total);
  const largest = totals[0].total;

  $("chart").replaceChildren(...totals.map(({ name, total }) => {
    const row = make("div", "bar-row");
    const label = make("div", "bar-label");
    label.append(make("span", "", name), make("strong", "", money.format(total)));
    const track = make("div", "track");
    const fill = make("div", "fill");
    fill.style.width = largest ? `${(total / largest) * 100}%` : "0";
    track.append(fill);
    row.append(label, track);
    return row;
  }));
}

function renderList(items) {
  // Newest date first; for the same date, latest added first
  const sorted = [...items].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  $("empty").hidden = sorted.length > 0;

  $("list").replaceChildren(...sorted.map((t) => {
    const isIncome = t.type === "income";
    const row = make("li", `item is-${t.type}`);
    row.dataset.letter = t.category[0]; // shown as a round icon

    const info = make("div", "info");
    info.append(
      make("strong", "", t.category),
      make("small", "", `${isIncome ? "Income" : "Expense"}, ${formatDate(t.date)}`)
    );
    if (t.note) info.append(make("small", "note", t.note));

    const actions = make("div", "actions");
    const amount = make("strong", t.type, (isIncome ? "+" : "−") + money.format(t.amount));
    const button = make("button", "", "Delete");
    button.type = "button";
    button.addEventListener("click", () => deleteTransaction(t.id));
    actions.append(amount, button);

    row.append(info, actions);
    return row;
  }));
}

function render(month = $("monthFilter").value || "all") {
  updateMonths(month);
  const selected = $("monthFilter").value;
  const items = selected === "all"
    ? transactions
    : transactions.filter((t) => t.date.startsWith(selected));
  renderCards(items);
  renderChart(items);
  renderList(items);
  renderBudget();
}

/* ---------- Monthly budget ---------- */
let budget = 0;
try { budget = Number(localStorage.getItem(BUDGET_KEY)) || 0; } catch {}

// Uses the selected month; "All months" shows the current month
function renderBudget() {
  const selected = $("monthFilter").value;
  const month = selected === "all" ? today().slice(0, 7) : selected;
  const spent = sum(transactions.filter((t) => t.date.startsWith(month)), "expense");
  const left = (Math.round(budget * 100) - Math.round(spent * 100)) / 100;
  const name = formatDate(month + "-01", { month: "long", year: "numeric" });

  $("budgetFill").style.width = budget ? `${Math.min((spent / budget) * 100, 100)}%` : "0";
  $("budgetFill").classList.toggle("over", budget > 0 && left < 0);
  $("budgetStatus").classList.toggle("expense", budget > 0 && left < 0);

  if (!budget) {
    $("budgetStatus").textContent = "No budget set yet.";
  } else {
    const result = left < 0 ? `Over budget by ${money.format(-left)}` : `${money.format(left)} left`;
    $("budgetStatus").textContent = `${name}: spent ${money.format(spent)} of ${money.format(budget)}. ${result}.`;
  }
}

$("budgetForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const value = Math.round(Number($("budgetInput").value) * 100) / 100;
  if (!Number.isFinite(value) || value <= 0) {
    $("budgetStatus").textContent = "Enter a budget greater than 0.";
    return;
  }
  budget = value;
  renderBudget();
  try {
    localStorage.setItem(BUDGET_KEY, String(budget));
  } catch {
    $("budgetStatus").textContent = "Could not save. Browser storage is full or blocked.";
  }
});

/* ---------- Actions ---------- */
function deleteTransaction(id) {
  transactions = transactions.filter((t) => t.id !== id);
  saveData();
  render();
}

$("form").addEventListener("submit", (event) => {
  event.preventDefault();
  const amount = Math.round(Number($("amount").value) * 100) / 100;
  const date = $("date").value;

  const errors = [];
  if (!Number.isFinite(amount) || amount <= 0) errors.push("Enter an amount greater than 0.");
  if (!date) errors.push("Choose a date.");
  $("message").textContent = errors.join(" ");
  if (errors.length) return;

  transactions.push({
    id: Date.now(),
    type: $("type").value,
    amount,
    category: $("category").value,
    date,
    note: $("note").value.trim()
  });
  saveData();

  // If a month is selected, jump to the new entry's month so it is visible
  const current = $("monthFilter").value;
  $("amount").value = "";
  $("note").value = "";
  render(current === "all" ? "all" : date.slice(0, 7));
});

$("type").addEventListener("change", updateCategories);
$("monthFilter").addEventListener("change", () => render());

/* ---------- Dark mode ---------- */
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $("themeToggle").textContent = theme === "dark" ? "Light mode" : "Dark mode";
}

$("themeToggle").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(next);
  try { localStorage.setItem(THEME_KEY, next); } catch {}
});

/* ---------- Start ---------- */
let savedTheme = "light";
try { savedTheme = localStorage.getItem(THEME_KEY) || "light"; } catch {}
setTheme(savedTheme);
$("date").value = today();
updateCategories();
if (budget) $("budgetInput").value = budget;
render();
