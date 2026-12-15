"use strict";

/* CareBridge frontend — talks to the Django REST API on the same origin. */

const DEMO_EMAIL = "demo@healthcare.example.com";
const DEMO_PASSWORD = "Demo@1234";
const TOKEN_KEY = "carebridge.access";
const USER_KEY = "carebridge.user";

const state = {
  token: localStorage.getItem(TOKEN_KEY) || null,
  user: JSON.parse(localStorage.getItem(USER_KEY) || "null"),
  view: "dashboard",
  patients: [],
  doctors: [],
  mappings: [],
  patientSearch: "",
  doctorSearch: "",
  doctorSpec: "",
  assignmentSearch: "",
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

function initials(name) {
  return String(name || "?").trim().split(/\s+/).slice(0, 2)
    .map((part) => part[0].toUpperCase()).join("") || "?";
}

function fmtDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date) ? "" : date.toLocaleDateString("en-IN", {
    day: "numeric", month: "short", year: "numeric",
  });
}

/* ---------------- API layer ---------------- */

let slowTimer = null;
let slowCount = 0;

function trackSlowRequest() {
  slowCount += 1;
  if (slowTimer === null) {
    slowTimer = setTimeout(() => { $("#slow-banner").hidden = false; }, 4000);
  }
  return () => {
    slowCount -= 1;
    if (slowCount <= 0) {
      slowCount = 0;
      clearTimeout(slowTimer);
      slowTimer = null;
      $("#slow-banner").hidden = true;
    }
  };
}

class ApiError extends Error {
  constructor(message, fieldErrors = {}, status = 0) {
    super(message);
    this.fieldErrors = fieldErrors;
    this.status = status;
  }
}

function parseErrorBody(body, status) {
  if (!body || typeof body !== "object") {
    return new ApiError(`Something went wrong (error ${status}). Please try again.`, {}, status);
  }
  if (typeof body.detail === "string") return new ApiError(body.detail, {}, status);
  const fieldErrors = {};
  const messages = [];
  for (const [field, value] of Object.entries(body)) {
    const list = Array.isArray(value) ? value : [value];
    const text = list.map(String).join(" ");
    if (field === "non_field_errors") messages.push(text);
    else fieldErrors[field] = text;
  }
  const summary = messages.join(" ")
    || Object.values(fieldErrors)[0]
    || "Please check the form and try again.";
  return new ApiError(summary, fieldErrors, status);
}

async function api(path, { method = "GET", body = null, auth = true } = {}) {
  const done = trackSlowRequest();
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        ...(body !== null ? { "Content-Type": "application/json" } : {}),
        ...(auth && state.token ? { Authorization: `Bearer ${state.token}` } : {}),
      },
      body: body !== null ? JSON.stringify(body) : null,
    });
  } catch {
    throw new ApiError("Could not reach the server. Check your connection and try again.");
  } finally {
    done();
  }

  if (response.status === 204) return null;
  let data = null;
  try { data = await response.json(); } catch { /* non-JSON body */ }

  if (!response.ok) {
    if (response.status === 401 && auth) {
      endSession("Your session has expired. Please sign in again.");
    }
    throw parseErrorBody(data, response.status);
  }
  return data;
}

/* ---------------- Toasts, alerts, modal ---------------- */

const ICONS = {
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
  alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>',
  note: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8M16 13H8M16 17H8"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  stethoscope: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6 6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3"/><path d="M8 15v1a6 6 0 0 0 6 6 6 6 0 0 0 6-6v-4"/><circle cx="20" cy="10" r="2"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>',
};

function toast(message, kind = "success") {
  const el = document.createElement("div");
  el.className = `toast toast-${kind}`;
  el.innerHTML = `${kind === "success" ? ICONS.check : ICONS.alert}<span>${esc(message)}</span>`;
  $("#toast-root").appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

function openModal(html) {
  const root = $("#modal-root");
  root.innerHTML = `<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  $(".modal-backdrop", root).addEventListener("mousedown", (event) => {
    if (event.target === event.currentTarget) closeModal();
  });
  const first = $(".modal input, .modal select, .modal textarea", root);
  if (first) first.focus();
  return $(".modal", root);
}

function closeModal() { $("#modal-root").innerHTML = ""; }

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeModal();
});

function modalHead(title, subtitle = "") {
  return `<div class="modal-head">
    <div><h2>${esc(title)}</h2>${subtitle ? `<p class="muted small" style="margin:0">${esc(subtitle)}</p>` : ""}</div>
    <button type="button" class="icon-btn" data-close aria-label="Close">${ICONS.x}</button>
  </div>`;
}

function confirmDialog({ title, message, confirmLabel = "Delete" }) {
  return new Promise((resolve) => {
    const modal = openModal(`
      ${modalHead(title)}
      <p class="muted">${esc(message)}</p>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" data-cancel>Cancel</button>
        <button type="button" class="btn btn-danger" data-confirm>${esc(confirmLabel)}</button>
      </div>`);
    const finish = (value) => { closeModal(); resolve(value); };
    $("[data-close]", modal).onclick = () => finish(false);
    $("[data-cancel]", modal).onclick = () => finish(false);
    $("[data-confirm]", modal).onclick = () => finish(true);
  });
}

/* Show API field errors inside a form; returns true if any were placed. */
function showFormErrors(form, error) {
  clearFormErrors(form);
  let placed = false;
  for (const [field, message] of Object.entries(error.fieldErrors || {})) {
    const input = form.elements[field];
    const wrap = input?.closest(".field");
    if (wrap) {
      wrap.classList.add("has-error");
      const note = document.createElement("small");
      note.className = "field-error";
      note.textContent = message;
      wrap.appendChild(note);
      placed = true;
    }
  }
  const alertBox = $(".form-alert", form);
  if (alertBox) {
    alertBox.hidden = false;
    alertBox.className = "alert alert-error form-alert";
    alertBox.textContent = error.message;
    placed = true;
  }
  return placed;
}

function clearFormErrors(form) {
  $$(".field.has-error", form).forEach((el) => el.classList.remove("has-error"));
  $$(".field-error", form).forEach((el) => el.remove());
  const alertBox = $(".form-alert", form);
  if (alertBox) alertBox.hidden = true;
}

function setBusy(button, busy, busyText = "Please wait…") {
  if (!button) return;
  if (busy) {
    button.dataset.label = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<span class="spinner spinner-sm"></span> ${esc(busyText)}`;
  } else {
    button.disabled = false;
    if (button.dataset.label) button.innerHTML = button.dataset.label;
  }
}

/* Client-side validation mirroring the API rules. */
const PHONE_RE = /^\+?[0-9\-\s]{7,15}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validatePatient(data) {
  const errors = {};
  if (!data.name) errors.name = "Patient name is required.";
  if (data.age === "" || Number.isNaN(data.age)) errors.age = "Age is required.";
  else if (!Number.isInteger(data.age) || data.age < 0 || data.age > 150) {
    errors.age = "Age must be a whole number between 0 and 150.";
  }
  if (!["Male", "Female", "Other"].includes(data.gender)) errors.gender = "Select a gender.";
  if (data.phone_number && !PHONE_RE.test(data.phone_number)) {
    errors.phone_number = "Enter a valid phone number (7–15 digits, optional leading +).";
  }
  return errors;
}

function validateDoctor(data) {
  const errors = {};
  if (!data.name) errors.name = "Doctor name is required.";
  if (!data.specialization) errors.specialization = "Specialization is required.";
  if (data.email && !EMAIL_RE.test(data.email)) errors.email = "Enter a valid email address.";
  if (data.phone_number && !PHONE_RE.test(data.phone_number)) {
    errors.phone_number = "Enter a valid phone number (7–15 digits, optional leading +).";
  }
  if (!Number.isInteger(data.experience_years) || data.experience_years < 0 || data.experience_years > 70) {
    errors.experience_years = "Experience must be a whole number between 0 and 70 years.";
  }
  return errors;
}

/* ---------------- Auth ---------------- */

function showAuthAlert(message, kind = "error") {
  const box = $("#auth-alert");
  box.hidden = !message;
  box.className = `alert alert-${kind}`;
  box.textContent = message || "";
}

function switchAuthTab(which) {
  $("#tab-login").classList.toggle("active", which === "login");
  $("#tab-register").classList.toggle("active", which === "register");
  $("#login-form").hidden = which !== "login";
  $("#register-form").hidden = which !== "register";
  showAuthAlert("");
}

function startSession(data) {
  state.token = data.access;
  state.user = data.user;
  localStorage.setItem(TOKEN_KEY, state.token);
  localStorage.setItem(USER_KEY, JSON.stringify(state.user));
  enterApp();
}

function endSession(message = "") {
  state.token = null;
  state.user = null;
  state.patients = state.doctors = state.mappings = [];
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  closeModal();
  $("#app-view").hidden = true;
  $("#auth-view").hidden = false;
  switchAuthTab("login");
  if (message) showAuthAlert(message);
}

async function doLogin(email, password, button) {
  showAuthAlert("");
  setBusy(button, true, "Signing in…");
  try {
    const data = await api("/api/auth/login/", {
      method: "POST", body: { email, password }, auth: false,
    });
    toast(`Welcome back, ${data.user.name.split(" ")[0]}!`);
    startSession(data);
  } catch (error) {
    showAuthAlert(error.message);
  } finally {
    setBusy(button, false);
  }
}

function wireAuth() {
  $("#tab-login").onclick = () => switchAuthTab("login");
  $("#tab-register").onclick = () => switchAuthTab("register");
  $$("[data-goto]").forEach((btn) => { btn.onclick = () => switchAuthTab(btn.dataset.goto); });

  $("#login-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const email = $("#login-email").value.trim();
    const password = $("#login-password").value;
    if (!EMAIL_RE.test(email)) return showAuthAlert("Enter a valid email address.");
    if (!password) return showAuthAlert("Enter your password.");
    doLogin(email, password, $("#login-submit"));
  });

  $("#demo-login").onclick = () => {
    $("#login-email").value = DEMO_EMAIL;
    $("#login-password").value = DEMO_PASSWORD;
    doLogin(DEMO_EMAIL, DEMO_PASSWORD, $("#demo-login"));
  };

  $("#register-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = $("#register-name").value.trim();
    const email = $("#register-email").value.trim();
    const password = $("#register-password").value;
    if (!name) return showAuthAlert("Enter your full name.");
    if (!EMAIL_RE.test(email)) return showAuthAlert("Enter a valid email address.");
    if (password.length < 8) return showAuthAlert("Password must be at least 8 characters.");

    const button = $("#register-submit");
    showAuthAlert("");
    setBusy(button, true, "Creating account…");
    try {
      await api("/api/auth/register/", {
        method: "POST", body: { name, email, password }, auth: false,
      });
      switchAuthTab("login");
      $("#login-email").value = email;
      $("#login-password").value = "";
      showAuthAlert("Account created. Sign in with your email and password.", "success");
      $("#login-password").focus();
    } catch (error) {
      const details = Object.values(error.fieldErrors || {});
      showAuthAlert(details.length ? details.join(" ") : error.message);
    } finally {
      setBusy(button, false);
    }
  });

  $("#logout-btn").onclick = () => {
    endSession();
    toast("You have been signed out.");
  };
}

/* ---------------- App shell & data ---------------- */

async function loadAll() {
  const [patients, doctors, mappings] = await Promise.all([
    api("/api/patients/"),
    api("/api/doctors/"),
    api("/api/mappings/"),
  ]);
  state.patients = patients;
  state.doctors = doctors;
  state.mappings = mappings;
}

async function enterApp() {
  $("#auth-view").hidden = true;
  $("#app-view").hidden = false;
  $("#user-name").textContent = state.user?.name || "User";
  $("#user-email").textContent = state.user?.email || "";
  $("#user-avatar").textContent = initials(state.user?.name);
  $("#page").innerHTML = "";
  $("#page-loading").hidden = false;
  try {
    await loadAll();
    render();
  } catch (error) {
    if (state.token) toast(error.message, "error");
  } finally {
    $("#page-loading").hidden = true;
  }
}

function setView(view) {
  state.view = view;
  $$("#side-nav .nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === view);
  });
  render();
  window.scrollTo({ top: 0 });
}

function render() {
  const page = $("#page");
  if (state.view === "dashboard") renderDashboard(page);
  else if (state.view === "patients") renderPatients(page);
  else if (state.view === "doctors") renderDoctors(page);
  else if (state.view === "assignments") renderAssignments(page);
}

function pageHead(title, subtitle, actionHtml = "") {
  return `<div class="page-head">
    <div><h1>${esc(title)}</h1><p class="muted">${esc(subtitle)}</p></div>
    ${actionHtml}
  </div>`;
}

function emptyState(icon, title, text, actionHtml = "") {
  return `<div class="empty-state">${icon}<h3>${esc(title)}</h3><p>${esc(text)}</p>${actionHtml}</div>`;
}

/* ---------------- Dashboard ---------------- */

function renderDashboard(page) {
  const firstName = (state.user?.name || "there").split(" ")[0];
  const recentPatients = state.patients.slice(0, 5);
  const recentDoctors = state.doctors.slice(0, 5);

  const miniPatient = (p) => `<li>
      <span class="avatar avatar-sm">${esc(initials(p.name))}</span>
      <span class="grow"><strong>${esc(p.name)}</strong>
      <small>${esc(p.age)} yrs · ${esc(p.gender)}${p.phone_number ? ` · ${esc(p.phone_number)}` : ""}</small></span>
      <button type="button" class="btn btn-outline btn-sm" data-patient-view="${p.id}">View</button>
    </li>`;
  const miniDoctor = (d) => `<li>
      <span class="avatar avatar-sm avatar-alt">${esc(initials(d.name))}</span>
      <span class="grow"><strong>Dr. ${esc(d.name)}</strong>
      <small>${esc(d.specialization)} · ${esc(d.experience_years)} yrs experience</small></span>
    </li>`;

  page.innerHTML = `
    ${pageHead(`Hello, ${firstName}`, "Here's what's happening across your patients, doctors and assignments.")}
    <section class="stat-grid">
      <div class="stat-card"><span class="stat-icon">${ICONS.users}</span>
        <span><span class="stat-num">${state.patients.length}</span><br>
        <span class="stat-label">Your patients</span></span></div>
      <div class="stat-card"><span class="stat-icon">${ICONS.stethoscope}</span>
        <span><span class="stat-num">${state.doctors.length}</span><br>
        <span class="stat-label">Doctors in directory</span></span></div>
      <div class="stat-card"><span class="stat-icon">${ICONS.link}</span>
        <span><span class="stat-num">${state.mappings.length}</span><br>
        <span class="stat-label">Active assignments</span></span></div>
    </section>
    <section class="panel-grid">
      <div class="panel">
        <div class="panel-head"><h2>Recent patients</h2>
          <button type="button" class="link-btn" data-goto-view="patients">View all</button></div>
        ${recentPatients.length
          ? `<ul class="mini-list">${recentPatients.map(miniPatient).join("")}</ul>`
          : `<p class="muted">No patients yet. Add your first patient to get started.</p>
             <button type="button" class="btn btn-primary btn-sm" data-add-patient>${ICONS.plus} Add patient</button>`}
      </div>
      <div class="panel">
        <div class="panel-head"><h2>Recent doctors</h2>
          <button type="button" class="link-btn" data-goto-view="doctors">View all</button></div>
        ${recentDoctors.length
          ? `<ul class="mini-list">${recentDoctors.map(miniDoctor).join("")}</ul>`
          : `<p class="muted">No doctors yet. Add a doctor to the directory.</p>
             <button type="button" class="btn btn-primary btn-sm" data-add-doctor>${ICONS.plus} Add doctor</button>`}
      </div>
    </section>`;

  $$("[data-goto-view]", page).forEach((btn) => { btn.onclick = () => setView(btn.dataset.gotoView); });
  $$("[data-patient-view]", page).forEach((btn) => {
    btn.onclick = () => showPatientDetail(Number(btn.dataset.patientView));
  });
  const addPatient = $("[data-add-patient]", page);
  if (addPatient) addPatient.onclick = () => openPatientForm();
  const addDoctor = $("[data-add-doctor]", page);
  if (addDoctor) addDoctor.onclick = () => openDoctorForm();
}

/* ---------------- Patients ---------------- */

function patientDoctors(patientId) {
  return state.mappings.filter((m) => m.patient === patientId);
}

function filteredPatients() {
  const q = state.patientSearch.trim().toLowerCase();
  if (!q) return state.patients;
  return state.patients.filter((p) => [p.name, p.phone_number, p.address, p.medical_history]
    .some((value) => String(value || "").toLowerCase().includes(q)));
}

function patientCard(p) {
  const assigned = patientDoctors(p.id);
  return `<article class="record-card">
    <div class="record-top">
      <span class="avatar">${esc(initials(p.name))}</span>
      <div class="grow"><h3>${esc(p.name)}</h3>
        <span class="sub">${esc(p.age)} years · ${esc(p.gender)}</span></div>
      <span class="badge">${assigned.length} doctor${assigned.length === 1 ? "" : "s"}</span>
    </div>
    <div class="record-meta">
      ${p.phone_number ? `<span class="row">${ICONS.phone}<span>${esc(p.phone_number)}</span></span>` : ""}
      ${p.address ? `<span class="row">${ICONS.pin}<span>${esc(p.address)}</span></span>` : ""}
      ${p.medical_history ? `<span class="row">${ICONS.note}<span>${esc(p.medical_history)}</span></span>` : ""}
    </div>
    <div class="record-actions">
      <button type="button" class="btn btn-outline btn-sm" data-view="${p.id}">Details</button>
      <button type="button" class="btn btn-outline btn-sm" data-edit="${p.id}">${ICONS.edit} Edit</button>
      <button type="button" class="btn btn-ghost btn-sm" data-delete="${p.id}">${ICONS.trash} Delete</button>
    </div>
  </article>`;
}

function renderPatients(page) {
  page.innerHTML = `
    ${pageHead("Patients", "Your private patient records — only you can see these.",
      `<button type="button" class="btn btn-primary" id="add-patient">${ICONS.plus} Add patient</button>`)}
    <div class="toolbar">
      <div class="search-box">${ICONS.search}
        <input type="search" id="patient-search" placeholder="Search by name, phone, address or history…"
               value="${esc(state.patientSearch)}" aria-label="Search patients">
      </div>
    </div>
    <div id="patient-list"></div>`;

  $("#add-patient", page).onclick = () => openPatientForm();
  $("#patient-search", page).addEventListener("input", (event) => {
    state.patientSearch = event.target.value;
    drawPatientList();
  });
  drawPatientList();
}

function drawPatientList() {
  const wrap = $("#patient-list");
  if (!wrap) return;
  const list = filteredPatients();
  if (!state.patients.length) {
    wrap.innerHTML = emptyState(ICONS.users, "No patients yet",
      "Add your first patient, then assign a doctor to them from the Assignments page.",
      `<button type="button" class="btn btn-primary" id="empty-add-patient">${ICONS.plus} Add patient</button>`);
    $("#empty-add-patient", wrap).onclick = () => openPatientForm();
    return;
  }
  if (!list.length) {
    wrap.innerHTML = emptyState(ICONS.search, "No matches",
      `No patients match “${state.patientSearch}”. Try a different search.`);
    return;
  }
  wrap.innerHTML = `<div class="card-grid">${list.map(patientCard).join("")}</div>`;
  $$("[data-view]", wrap).forEach((btn) => { btn.onclick = () => showPatientDetail(Number(btn.dataset.view)); });
  $$("[data-edit]", wrap).forEach((btn) => { btn.onclick = () => openPatientForm(Number(btn.dataset.edit)); });
  $$("[data-delete]", wrap).forEach((btn) => { btn.onclick = () => deletePatient(Number(btn.dataset.delete)); });
}

function openPatientForm(patientId = null) {
  const patient = patientId ? state.patients.find((p) => p.id === patientId) : null;
  const modal = openModal(`
    ${modalHead(patient ? "Edit patient" : "Add patient",
      patient ? "Update this patient's details." : "Fill in the patient's details.")}
    <form id="patient-form" novalidate>
      <div class="alert form-alert" hidden></div>
      <div class="form-grid">
        <label class="field span-2"><span>Full name *</span>
          <input name="name" type="text" maxlength="150" placeholder="e.g. Ravi Kumar"
                 value="${esc(patient?.name || "")}" required></label>
        <label class="field"><span>Age *</span>
          <input name="age" type="number" min="0" max="150" step="1" placeholder="e.g. 34"
                 value="${esc(patient?.age ?? "")}" required></label>
        <label class="field"><span>Gender *</span>
          <select name="gender" required>
            <option value="">Select gender</option>
            ${["Male", "Female", "Other"].map((g) =>
              `<option ${patient?.gender === g ? "selected" : ""}>${g}</option>`).join("")}
          </select></label>
        <label class="field span-2"><span>Phone number</span>
          <input name="phone_number" type="tel" maxlength="15" placeholder="+91 98765 43210"
                 value="${esc(patient?.phone_number || "")}"></label>
        <label class="field span-2"><span>Address</span>
          <textarea name="address" placeholder="Home address">${esc(patient?.address || "")}</textarea></label>
        <label class="field span-2"><span>Medical history</span>
          <textarea name="medical_history" placeholder="Conditions, allergies, ongoing treatment…">${esc(patient?.medical_history || "")}</textarea></label>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" data-close>Cancel</button>
        <button type="submit" class="btn btn-primary" id="patient-save">
          ${patient ? "Save changes" : "Add patient"}</button>
      </div>
    </form>`);
  $$("[data-close]", modal).forEach((btn) => { btn.onclick = closeModal; });

  $("#patient-form", modal).addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.target;
    const data = {
      name: form.elements.name.value.trim(),
      age: form.elements.age.value === "" ? "" : Number(form.elements.age.value),
      gender: form.elements.gender.value,
      phone_number: form.elements.phone_number.value.trim(),
      address: form.elements.address.value.trim(),
      medical_history: form.elements.medical_history.value.trim(),
    };
    const errors = validatePatient(data);
    if (Object.keys(errors).length) {
      showFormErrors(form, new ApiError("Please fix the highlighted fields.", errors));
      return;
    }
    const button = $("#patient-save", modal);
    setBusy(button, true, "Saving…");
    try {
      if (patient) {
        const updated = await api(`/api/patients/${patient.id}/`, { method: "PUT", body: data });
        state.patients = state.patients.map((p) => (p.id === updated.id ? updated : p));
        toast(`Patient “${updated.name}” updated.`);
      } else {
        const created = await api("/api/patients/", { method: "POST", body: data });
        state.patients = [created, ...state.patients];
        toast(`Patient “${created.name}” added.`);
      }
      closeModal();
      render();
    } catch (error) {
      showFormErrors(form, error);
    } finally {
      setBusy(button, false);
    }
  });
}

async function deletePatient(patientId) {
  const patient = state.patients.find((p) => p.id === patientId);
  if (!patient) return;
  const ok = await confirmDialog({
    title: "Delete patient?",
    message: `“${patient.name}” and their doctor assignments will be permanently removed.`,
  });
  if (!ok) return;
  try {
    await api(`/api/patients/${patientId}/`, { method: "DELETE" });
    state.patients = state.patients.filter((p) => p.id !== patientId);
    state.mappings = state.mappings.filter((m) => m.patient !== patientId);
    toast(`Patient “${patient.name}” deleted.`);
    render();
  } catch (error) {
    toast(error.message, "error");
  }
}

async function showPatientDetail(patientId) {
  const patient = state.patients.find((p) => p.id === patientId);
  if (!patient) return;
  const modal = openModal(`
    ${modalHead(patient.name, `${patient.age} years · ${patient.gender}`)}
    <div class="detail-rows">
      <div class="row"><span class="k">Phone</span><span>${esc(patient.phone_number || "—")}</span></div>
      <div class="row"><span class="k">Address</span><span>${esc(patient.address || "—")}</span></div>
      <div class="row"><span class="k">Medical history</span><span>${esc(patient.medical_history || "—")}</span></div>
      <div class="row"><span class="k">Added on</span><span>${esc(fmtDate(patient.created_at) || "—")}</span></div>
    </div>
    <h3 style="font-size:1.02rem">Assigned doctors</h3>
    <div id="patient-doctors"><p class="muted">Loading…</p></div>
    <div class="modal-actions">
      <button type="button" class="btn btn-outline" data-edit>Edit patient</button>
      <button type="button" class="btn btn-primary" data-assign>Assign a doctor</button>
    </div>`);
  $("[data-close]", modal).onclick = closeModal;
  $("[data-edit]", modal).onclick = () => openPatientForm(patientId);
  $("[data-assign]", modal).onclick = () => { closeModal(); setView("assignments"); };

  try {
    const mappings = await api(`/api/mappings/${patientId}/`);
    const wrap = $("#patient-doctors", modal);
    if (!wrap) return;
    wrap.innerHTML = mappings.length
      ? `<ul class="mini-list">${mappings.map((m) => `<li>
            <span class="avatar avatar-sm avatar-alt">${esc(initials(m.doctor_details.name))}</span>
            <span class="grow"><strong>Dr. ${esc(m.doctor_details.name)}</strong>
            <small>${esc(m.doctor_details.specialization)} · assigned ${esc(fmtDate(m.assigned_at))}</small></span>
          </li>`).join("")}</ul>`
      : `<p class="muted">No doctor assigned yet.</p>`;
  } catch (error) {
    const wrap = $("#patient-doctors", modal);
    if (wrap) wrap.innerHTML = `<p class="muted">${esc(error.message)}</p>`;
  }
}

/* ---------------- Doctors ---------------- */

function specializations() {
  return [...new Set(state.doctors.map((d) => d.specialization).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
}

function filteredDoctors() {
  const q = state.doctorSearch.trim().toLowerCase();
  return state.doctors.filter((d) => {
    if (state.doctorSpec && d.specialization !== state.doctorSpec) return false;
    if (!q) return true;
    return [d.name, d.specialization, d.email, d.phone_number]
      .some((value) => String(value || "").toLowerCase().includes(q));
  });
}

function doctorCard(d) {
  const mine = state.user && d.created_by === state.user.id;
  const patientCount = state.mappings.filter((m) => m.doctor === d.id).length;
  return `<article class="record-card">
    <div class="record-top">
      <span class="avatar avatar-alt">${esc(initials(d.name))}</span>
      <div class="grow"><h3>Dr. ${esc(d.name)}</h3>
        <span class="sub">${esc(d.specialization)}</span></div>
      <span class="badge">${esc(d.experience_years)} yrs exp</span>
    </div>
    <div class="record-meta">
      ${d.email ? `<span class="row">${ICONS.mail}<span>${esc(d.email)}</span></span>` : ""}
      ${d.phone_number ? `<span class="row">${ICONS.phone}<span>${esc(d.phone_number)}</span></span>` : ""}
      <span class="row">${ICONS.users}<span>${patientCount} of your patient${patientCount === 1 ? "" : "s"} assigned</span></span>
    </div>
    <div class="record-actions">
      ${mine
        ? `<button type="button" class="btn btn-outline btn-sm" data-edit="${d.id}">${ICONS.edit} Edit</button>
           <button type="button" class="btn btn-ghost btn-sm" data-delete="${d.id}">${ICONS.trash} Delete</button>`
        : `<span class="badge badge-grey">Added by another user</span>`}
    </div>
  </article>`;
}

function renderDoctors(page) {
  page.innerHTML = `
    ${pageHead("Doctors", "The shared doctor directory — everyone signed in can browse it.",
      `<button type="button" class="btn btn-primary" id="add-doctor">${ICONS.plus} Add doctor</button>`)}
    <div class="toolbar">
      <div class="search-box">${ICONS.search}
        <input type="search" id="doctor-search" placeholder="Search by name, specialization, email or phone…"
               value="${esc(state.doctorSearch)}" aria-label="Search doctors">
      </div>
      <select id="doctor-spec" aria-label="Filter by specialization">
        <option value="">All specializations</option>
        ${specializations().map((spec) =>
          `<option ${state.doctorSpec === spec ? "selected" : ""}>${esc(spec)}</option>`).join("")}
      </select>
    </div>
    <div id="doctor-list"></div>`;

  $("#add-doctor", page).onclick = () => openDoctorForm();
  $("#doctor-search", page).addEventListener("input", (event) => {
    state.doctorSearch = event.target.value;
    drawDoctorList();
  });
  $("#doctor-spec", page).addEventListener("change", (event) => {
    state.doctorSpec = event.target.value;
    drawDoctorList();
  });
  drawDoctorList();
}

function drawDoctorList() {
  const wrap = $("#doctor-list");
  if (!wrap) return;
  const list = filteredDoctors();
  if (!state.doctors.length) {
    wrap.innerHTML = emptyState(ICONS.stethoscope, "No doctors yet",
      "Add the first doctor to the directory so patients can be assigned to them.",
      `<button type="button" class="btn btn-primary" id="empty-add-doctor">${ICONS.plus} Add doctor</button>`);
    $("#empty-add-doctor", wrap).onclick = () => openDoctorForm();
    return;
  }
  if (!list.length) {
    wrap.innerHTML = emptyState(ICONS.search, "No matches",
      "No doctors match your search or specialization filter.");
    return;
  }
  wrap.innerHTML = `<div class="card-grid">${list.map(doctorCard).join("")}</div>`;
  $$("[data-edit]", wrap).forEach((btn) => { btn.onclick = () => openDoctorForm(Number(btn.dataset.edit)); });
  $$("[data-delete]", wrap).forEach((btn) => { btn.onclick = () => deleteDoctor(Number(btn.dataset.delete)); });
}

function openDoctorForm(doctorId = null) {
  const doctor = doctorId ? state.doctors.find((d) => d.id === doctorId) : null;
  const knownSpecs = specializations();
  const modal = openModal(`
    ${modalHead(doctor ? "Edit doctor" : "Add doctor",
      doctor ? "Update this doctor's details." : "Add a doctor to the shared directory.")}
    <form id="doctor-form" novalidate>
      <div class="alert form-alert" hidden></div>
      <div class="form-grid">
        <label class="field span-2"><span>Full name *</span>
          <input name="name" type="text" maxlength="150" placeholder="e.g. Anitha Rao"
                 value="${esc(doctor?.name || "")}" required></label>
        <label class="field span-2"><span>Specialization *</span>
          <input name="specialization" type="text" maxlength="150" list="spec-options"
                 placeholder="e.g. Cardiology" value="${esc(doctor?.specialization || "")}" required>
          <datalist id="spec-options">
            ${[...new Set([...knownSpecs, "Cardiology", "Dermatology", "General Medicine",
              "Neurology", "Orthopedics", "Pediatrics", "Psychiatry", "Radiology"])]
              .map((spec) => `<option value="${esc(spec)}"></option>`).join("")}
          </datalist></label>
        <label class="field"><span>Email</span>
          <input name="email" type="email" placeholder="doctor@clinic.example.com"
                 value="${esc(doctor?.email || "")}"></label>
        <label class="field"><span>Phone number</span>
          <input name="phone_number" type="tel" maxlength="15" placeholder="+91 98765 43210"
                 value="${esc(doctor?.phone_number || "")}"></label>
        <label class="field"><span>Experience (years)</span>
          <input name="experience_years" type="number" min="0" max="70" step="1"
                 value="${esc(doctor?.experience_years ?? 0)}"></label>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" data-close>Cancel</button>
        <button type="submit" class="btn btn-primary" id="doctor-save">
          ${doctor ? "Save changes" : "Add doctor"}</button>
      </div>
    </form>`);
  $$("[data-close]", modal).forEach((btn) => { btn.onclick = closeModal; });

  $("#doctor-form", modal).addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.target;
    const data = {
      name: form.elements.name.value.trim().replace(/^dr\.?\s+/i, ""),
      specialization: form.elements.specialization.value.trim(),
      email: form.elements.email.value.trim(),
      phone_number: form.elements.phone_number.value.trim(),
      experience_years: form.elements.experience_years.value === ""
        ? 0 : Number(form.elements.experience_years.value),
    };
    const errors = validateDoctor(data);
    if (Object.keys(errors).length) {
      showFormErrors(form, new ApiError("Please fix the highlighted fields.", errors));
      return;
    }
    const button = $("#doctor-save", modal);
    setBusy(button, true, "Saving…");
    try {
      if (doctor) {
        const updated = await api(`/api/doctors/${doctor.id}/`, { method: "PUT", body: data });
        state.doctors = state.doctors.map((d) => (d.id === updated.id ? updated : d));
        toast(`Dr. ${updated.name} updated.`);
      } else {
        const created = await api("/api/doctors/", { method: "POST", body: data });
        state.doctors = [created, ...state.doctors];
        toast(`Dr. ${created.name} added to the directory.`);
      }
      closeModal();
      render();
    } catch (error) {
      showFormErrors(form, error);
    } finally {
      setBusy(button, false);
    }
  });
}

async function deleteDoctor(doctorId) {
  const doctor = state.doctors.find((d) => d.id === doctorId);
  if (!doctor) return;
  const ok = await confirmDialog({
    title: "Delete doctor?",
    message: `Dr. ${doctor.name} will be removed from the directory, along with their patient assignments.`,
  });
  if (!ok) return;
  try {
    await api(`/api/doctors/${doctorId}/`, { method: "DELETE" });
    state.doctors = state.doctors.filter((d) => d.id !== doctorId);
    state.mappings = state.mappings.filter((m) => m.doctor !== doctorId);
    toast(`Dr. ${doctor.name} deleted.`);
    render();
  } catch (error) {
    toast(error.message, "error");
  }
}

/* ---------------- Assignments ---------------- */

function filteredMappings() {
  const q = state.assignmentSearch.trim().toLowerCase();
  if (!q) return state.mappings;
  return state.mappings.filter((m) => [
    m.patient_details?.name, m.doctor_details?.name, m.doctor_details?.specialization,
  ].some((value) => String(value || "").toLowerCase().includes(q)));
}

function assignmentItem(m) {
  return `<div class="assign-item">
    <div class="assign-person">
      <span class="avatar avatar-sm">${esc(initials(m.patient_details.name))}</span>
      <span class="grow"><strong>${esc(m.patient_details.name)}</strong>
        <small>${esc(m.patient_details.age)} yrs · ${esc(m.patient_details.gender)}</small></span>
    </div>
    <span class="assign-arrow">${ICONS.arrow}</span>
    <div class="assign-person">
      <span class="avatar avatar-sm avatar-alt">${esc(initials(m.doctor_details.name))}</span>
      <span class="grow"><strong>Dr. ${esc(m.doctor_details.name)}</strong>
        <small>${esc(m.doctor_details.specialization)}</small></span>
    </div>
    <span class="spacer"></span>
    <span class="assign-date">Assigned ${esc(fmtDate(m.assigned_at))}</span>
    <button type="button" class="btn btn-ghost btn-sm" data-remove="${m.id}">${ICONS.trash} Remove</button>
  </div>`;
}

function renderAssignments(page) {
  const canAssign = state.patients.length && state.doctors.length;
  page.innerHTML = `
    ${pageHead("Assignments", "Assign doctors to your patients and manage existing assignments.")}
    <section class="assign-form">
      <h2>Assign a doctor</h2>
      ${canAssign ? `
      <form id="assign-form" novalidate>
        <div class="alert form-alert" hidden></div>
        <div class="assign-row">
          <label class="field"><span>Patient</span>
            <select name="patient_id" required>
              <option value="">Select a patient</option>
              ${state.patients.map((p) =>
                `<option value="${p.id}">${esc(p.name)} (${esc(p.age)} yrs)</option>`).join("")}
            </select></label>
          <span class="assign-arrow">${ICONS.arrow}</span>
          <label class="field"><span>Doctor</span>
            <select name="doctor_id" required>
              <option value="">Select a doctor</option>
              ${state.doctors.map((d) =>
                `<option value="${d.id}">Dr. ${esc(d.name)} — ${esc(d.specialization)}</option>`).join("")}
            </select></label>
          <button type="submit" class="btn btn-primary" id="assign-submit">${ICONS.link} Assign</button>
        </div>
      </form>` : `
      <p class="muted" style="margin:0">
        ${!state.patients.length && !state.doctors.length
          ? "Add at least one patient and one doctor first, then you can assign them here."
          : !state.patients.length
            ? "Add a patient first, then you can assign a doctor to them here."
            : "Add a doctor first, then you can assign them to a patient here."}
      </p>
      <div style="display:flex;gap:.6rem;margin-top:.9rem;flex-wrap:wrap">
        ${!state.patients.length ? `<button type="button" class="btn btn-primary btn-sm" id="assign-add-patient">${ICONS.plus} Add patient</button>` : ""}
        ${!state.doctors.length ? `<button type="button" class="btn btn-primary btn-sm" id="assign-add-doctor">${ICONS.plus} Add doctor</button>` : ""}
      </div>`}
    </section>
    <div class="toolbar">
      <div class="search-box">${ICONS.search}
        <input type="search" id="assignment-search" placeholder="Search assignments by patient or doctor…"
               value="${esc(state.assignmentSearch)}" aria-label="Search assignments">
      </div>
    </div>
    <div id="assignment-list"></div>`;

  const addPatient = $("#assign-add-patient", page);
  if (addPatient) addPatient.onclick = () => openPatientForm();
  const addDoctor = $("#assign-add-doctor", page);
  if (addDoctor) addDoctor.onclick = () => openDoctorForm();

  const form = $("#assign-form", page);
  if (form) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const patientId = Number(form.elements.patient_id.value);
      const doctorId = Number(form.elements.doctor_id.value);
      if (!patientId || !doctorId) {
        showFormErrors(form, new ApiError("Select both a patient and a doctor."));
        return;
      }
      if (state.mappings.some((m) => m.patient === patientId && m.doctor === doctorId)) {
        showFormErrors(form, new ApiError(
          "This doctor is already assigned to this patient. Pick a different doctor or patient."));
        return;
      }
      const button = $("#assign-submit", form);
      setBusy(button, true, "Assigning…");
      try {
        const created = await api("/api/mappings/", {
          method: "POST", body: { patient_id: patientId, doctor_id: doctorId },
        });
        state.mappings = [created, ...state.mappings];
        toast(`${created.patient_details.name} is now assigned to Dr. ${created.doctor_details.name}.`);
        render();
      } catch (error) {
        showFormErrors(form, error);
      } finally {
        setBusy(button, false);
      }
    });
  }

  $("#assignment-search", page).addEventListener("input", (event) => {
    state.assignmentSearch = event.target.value;
    drawAssignmentList();
  });
  drawAssignmentList();
}

function drawAssignmentList() {
  const wrap = $("#assignment-list");
  if (!wrap) return;
  const list = filteredMappings();
  if (!state.mappings.length) {
    wrap.innerHTML = emptyState(ICONS.link, "No assignments yet",
      "Use the form above to assign a doctor to one of your patients.");
    return;
  }
  if (!list.length) {
    wrap.innerHTML = emptyState(ICONS.search, "No matches",
      `No assignments match “${state.assignmentSearch}”.`);
    return;
  }
  wrap.innerHTML = `<div class="assign-list">${list.map(assignmentItem).join("")}</div>`;
  $$("[data-remove]", wrap).forEach((btn) => {
    btn.onclick = () => removeAssignment(Number(btn.dataset.remove));
  });
}

async function removeAssignment(mappingId) {
  const mapping = state.mappings.find((m) => m.id === mappingId);
  if (!mapping) return;
  const ok = await confirmDialog({
    title: "Remove assignment?",
    message: `Dr. ${mapping.doctor_details.name} will no longer be assigned to ${mapping.patient_details.name}.`,
    confirmLabel: "Remove",
  });
  if (!ok) return;
  try {
    await api(`/api/mappings/${mappingId}/`, { method: "DELETE" });
    state.mappings = state.mappings.filter((m) => m.id !== mappingId);
    toast("Assignment removed.");
    render();
  } catch (error) {
    toast(error.message, "error");
  }
}

/* ---------------- Init ---------------- */

wireAuth();
$$("#side-nav .nav-item").forEach((btn) => {
  btn.onclick = () => setView(btn.dataset.view);
});

if (state.token && state.user) {
  enterApp();
} else {
  $("#auth-view").hidden = false;
}
