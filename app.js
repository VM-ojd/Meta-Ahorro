import {
  collection,
  addDoc,
  getDocs,
  deleteDoc,
  updateDoc,
  doc,
  getDoc,
  setDoc,
  query,
  orderBy
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { db, BOT_TOKEN, GOAL_AMOUNT, START_DATE, TARGET_DATE } from "./firebase-config.js?v=5";

const tg = window.Telegram?.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
}

let savedPin = localStorage.getItem("meta_ahorro_pin") || "";
let currentPinInput = "";
let pinMode = savedPin ? "unlock" : "create";
let pendingAction = null;

let selectedCompressedBase64 = "";
let currentDailyQuota = 7.19;
let entryType = "deposit";
let editingDocId = null;
let cachedRecords = [];

// ==========================================
// 1. SEGURIDAD Y TECLADO PIN
// ==========================================
function updatePinDots() {
  const dots = document.getElementById("pinDots").children;
  for (let i = 0; i < 4; i++) {
    dots[i].className = i < currentPinInput.length
      ? "w-4 h-4 rounded-full bg-emerald-400 scale-110 transition"
      : "w-4 h-4 rounded-full bg-slate-700 transition";
  }
}

function openPinModal(mode, title, subtitle, actionCallback = null) {
  pinMode = mode;
  pendingAction = actionCallback;
  currentPinInput = "";
  document.getElementById("pinErrorMsg").innerText = "";
  document.getElementById("pinTitle").innerText = title;
  document.getElementById("pinSubtitle").innerText = subtitle;

  const cancelBtn = document.getElementById("pinCancelBtn");
  const spacer = document.getElementById("pinSpacer");
  if (mode === "confirm") {
    cancelBtn.classList.remove("hidden");
    spacer.classList.add("hidden");
  } else {
    cancelBtn.classList.add("hidden");
    spacer.classList.remove("hidden");
  }
  updatePinDots();
  document.getElementById("pinModal").classList.remove("hidden");
}

if (savedPin) {
  openPinModal("unlock", "Ingresa tu PIN", "Desbloquea tu control de ahorro");
} else {
  openPinModal("create", "Crea tu PIN de 4 dígitos", "Marca 4 números para crear tu clave por primera vez");
}

document.querySelectorAll("#pinKeypad [data-num]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    if (currentPinInput.length >= 4) return;
    currentPinInput += btn.getAttribute("data-num");
    updatePinDots();

    if (currentPinInput.length === 4) {
      if (pinMode === "create") {
        savedPin = currentPinInput;
        localStorage.setItem("meta_ahorro_pin", savedPin);
        document.getElementById("pinModal").classList.add("hidden");
        try {
          await setDoc(doc(db, "settings", "security"), { pin: savedPin });
        } catch (e) {}
      } else if (currentPinInput === savedPin) {
        document.getElementById("pinModal").classList.add("hidden");
        if (pendingAction) pendingAction();
      } else {
        document.getElementById("pinErrorMsg").innerText = "PIN incorrecto. Intenta de nuevo.";
        currentPinInput = "";
        updatePinDots();
      }
    }
  });
});

document.getElementById("pinDelBtn").addEventListener("click", () => {
  currentPinInput = currentPinInput.slice(0, -1);
  updatePinDots();
});

document.getElementById("pinCancelBtn").addEventListener("click", () => {
  currentPinInput = "";
  pendingAction = null;
  document.getElementById("pinModal").classList.add("hidden");
});

document.getElementById("lockBtn").addEventListener("click", () => {
  openPinModal("unlock", "App Bloqueada", "Ingresa tu PIN de 4 dígitos");
});

document.getElementById("resetPinBtn").addEventListener("click", () => {
  openPinModal("confirm", "PIN Actual", "Confirma tu PIN actual para cambiarlo", () => {
    openPinModal("create", "Nuevo PIN de 4 dígitos", "Marca los 4 números de tu nueva clave");
  });
});

// ==========================================
// 2. CALCULADORA RÁPIDA BS -> USDT
// ==========================================
let liveRates = {
  paralelo: parseFloat(localStorage.getItem("meta_ahorro_rate_paralelo")) || 0,
  oficial: parseFloat(localStorage.getItem("meta_ahorro_rate_oficial")) || 0
};

async function fetchLiveRates() {
  const statusEl = document.getElementById("rateStatusText");
  if (statusEl) statusEl.innerText = "Actualizando tasa...";
  try {
    const res = await fetch("https://ve.dolarapi.com/v1/dolares");
    const data = await res.json();
    const paraleloObj = data.find((d) => d.fuente === "paralelo");
    const oficialObj = data.find((d) => d.fuente === "oficial");

    if (paraleloObj?.promedio) {
      liveRates.paralelo = Number(paraleloObj.promedio);
      localStorage.setItem("meta_ahorro_rate_paralelo", liveRates.paralelo);
    }
    if (oficialObj?.promedio) {
      liveRates.oficial = Number(oficialObj.promedio);
      localStorage.setItem("meta_ahorro_rate_oficial", liveRates.oficial);
    }

    const rateInput = document.getElementById("rateInput");
    if (!rateInput.value || rateInput.dataset.auto === "true") {
      rateInput.value = (liveRates.paralelo || liveRates.oficial).toFixed(2);
      rateInput.dataset.auto = "true";
    }

    if (statusEl) {
      statusEl.innerText = `USDT: ${liveRates.paralelo.toFixed(2)} • BCV: ${liveRates.oficial.toFixed(2)}`;
    }
    updateCalc();
  } catch (e) {
    const fallback = localStorage.getItem("meta_ahorro_last_rate") || "";
    if (fallback) document.getElementById("rateInput").value = fallback;
    if (statusEl) statusEl.innerText = "Tasa guardada (toca para editar)";
    updateCalc();
  }
}

document.getElementById("toggleCalcBtn").addEventListener("click", () => {
  const box = document.getElementById("p2pCalcBox");
  const arrow = document.getElementById("calcArrow");
  box.classList.toggle("hidden");
  arrow.innerText = box.classList.contains("hidden") ? "▼" : "▲";
  if (!box.classList.contains("hidden") && !liveRates.paralelo) {
    fetchLiveRates();
  }
});

document.getElementById("useParaleloBtn")?.addEventListener("click", () => {
  if (liveRates.paralelo > 0) {
    const rateInput = document.getElementById("rateInput");
    rateInput.value = liveRates.paralelo.toFixed(2);
    rateInput.dataset.auto = "true";
    updateCalc();
  }
});

document.getElementById("useBcvBtn")?.addEventListener("click", () => {
  if (liveRates.oficial > 0) {
    const rateInput = document.getElementById("rateInput");
    rateInput.value = liveRates.oficial.toFixed(2);
    rateInput.dataset.auto = "true";
    updateCalc();
  }
});

document.getElementById("refreshRateBtn")?.addEventListener("click", fetchLiveRates);

function updateCalc() {
  const bs = parseFloat(document.getElementById("bsInput").value) || 0;
  const rate = parseFloat(document.getElementById("rateInput").value) || 0;
  if (rate > 0) localStorage.setItem("meta_ahorro_last_rate", rate);
  const usdt = rate > 0 ? bs / rate : 0;
  document.getElementById("calcUsdtResult").innerText = `$${usdt.toFixed(2)}`;
  return usdt;
}

document.getElementById("bsInput").addEventListener("input", updateCalc);
document.getElementById("rateInput").addEventListener("input", (e) => {
  e.target.dataset.auto = "false";
  updateCalc();
});

document.getElementById("applyCalcBtn").addEventListener("click", () => {
  const usdt = updateCalc();
  if (usdt > 0) {
    document.getElementById("amountInput").value = usdt.toFixed(2);
    const bs = document.getElementById("bsInput").value;
    const rate = document.getElementById("rateInput").value;
    if (!document.getElementById("noteInput").value) {
      document.getElementById("noteInput").value = `P2P ${bs} Bs @ ${rate}`;
    }
  }
});

fetchLiveRates();

// ==========================================
// 3. FORMULARIO, CAPTURES Y CRUD FIRESTORE
// ==========================================
function setEntryType(type) {
  entryType = type;
  const depBtn = document.getElementById("typeDepositBtn");
  const earnBtn = document.getElementById("typeEarnBtn");
  if (type === "deposit") {
    depBtn.className = "py-1.5 text-xs font-bold rounded-lg bg-emerald-500 text-slate-950";
    earnBtn.className = "py-1.5 text-xs font-bold rounded-lg text-slate-400";
    document.getElementById("noteInput").placeholder = "Ej: P2P Binance";
  } else {
    earnBtn.className = "py-1.5 text-xs font-bold rounded-lg bg-teal-400 text-slate-950";
    depBtn.className = "py-1.5 text-xs font-bold rounded-lg text-slate-400";
    document.getElementById("noteInput").placeholder = "Ej: Interés Simple Earn";
  }
}

document.getElementById("typeDepositBtn").addEventListener("click", () => setEntryType("deposit"));
document.getElementById("typeEarnBtn").addEventListener("click", () => setEntryType("earn"));

document.getElementById("receiptInput").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;
  document.getElementById("fileLabel").innerText = file.name;

  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const MAX_WIDTH = 650;
      const scale = MAX_WIDTH / img.width;
      canvas.width = MAX_WIDTH;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      selectedCompressedBase64 = canvas.toDataURL("image/jpeg", 0.65);

      const preview = document.getElementById("previewImg");
      preview.src = selectedCompressedBase64;
      preview.classList.remove("hidden");
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
});

document.getElementById("fillQuotaBtn").addEventListener("click", () => {
  document.getElementById("amountInput").value = currentDailyQuota.toFixed(2);
});

document.getElementById("cancelEditBtn").addEventListener("click", resetForm);

function resetForm() {
  editingDocId = null;
  document.getElementById("formTitle").innerText = "Registrar Movimiento";
  document.getElementById("saveBtn").innerText = "Guardar con PIN";
  document.getElementById("cancelEditBtn").classList.add("hidden");
  document.getElementById("amountInput").value = "";
  document.getElementById("noteInput").value = "";
  document.getElementById("fileLabel").innerText = "Subir captura de pantalla de Binance";
  document.getElementById("previewImg").classList.add("hidden");
  selectedCompressedBase64 = "";
  setEntryType("deposit");
}

document.getElementById("saveBtn").addEventListener("click", () => {
  const val = parseFloat(document.getElementById("amountInput").value);
  if (isNaN(val) || val <= 0) return alert("Ingresa un monto válido mayor a 0");
  const label = editingDocId ? "Actualizar Registro" : "Confirmar Movimiento";
  openPinModal("confirm", label, `Ingresa tu PIN para guardar $${val.toFixed(2)}`, executeSaveOrUpdate);
});

async function executeSaveOrUpdate() {
  const btn = document.getElementById("saveBtn");
  btn.disabled = true;
  btn.innerText = "Guardando...";

  const amount = parseFloat(document.getElementById("amountInput").value);
  const defaultNote = entryType === "earn" ? "Rendimiento Binance Earn" : "Aporte Binance";
  const note = document.getElementById("noteInput").value.trim() || defaultNote;

  try {
    if (editingDocId) {
      const updatePayload = { amount, note, type: entryType };
      if (selectedCompressedBase64) updatePayload.receipt = selectedCompressedBase64;
      await updateDoc(doc(db, "deposits", editingDocId), updatePayload);
    } else {
      await addDoc(collection(db, "deposits"), {
        amount,
        note,
        type: entryType,
        receipt: selectedCompressedBase64 || "",
        createdAt: new Date().toISOString()
      });

      const chatId = tg?.initDataUnsafe?.user?.id;
      if (chatId) {
        sendTelegramReceipt(chatId, amount, note, selectedCompressedBase64, entryType);
      }
    }

    resetForm();
    await loadData();
  } catch (e) {
    alert("Error al guardar: " + e.message);
  } finally {
    btn.disabled = false;
    btn.innerText = editingDocId ? "Actualizar con PIN" : "Guardar con PIN";
  }
}

async function sendTelegramReceipt(chatId, amount, note, base64Img, type) {
  const tag = type === "earn" ? "📈 *Rendimiento Earn Registrado*" : "✅ *Aporte Registrado*";
  try {
    if (base64Img) {
      const res = await fetch(base64Img);
      const blob = await res.blob();
      const formData = new FormData();
      formData.append("chat_id", chatId);
      formData.append("photo", blob, "binance_capture.jpg");
      formData.append("caption", `${tag}\n💵 Monto: *$${amount.toFixed(2)}*\n📝 Nota: ${note}`);
      formData.append("parse_mode", "Markdown");
      await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendPhoto`, { method: "POST", body: formData });
    } else {
      await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: `${tag}\n💵 Monto: *$${amount.toFixed(2)}*\n📝 Nota: ${note}`,
          parse_mode: "Markdown"
        })
      });
    }
  } catch (e) {}
}

// ==========================================
// 4. EXPORTAR EXCEL NATIVO (SIN LIBRERÍAS EXTERNAS)
// ==========================================
document.getElementById("exportExcelBtn").addEventListener("click", async () => {
  if (!cachedRecords.length) return alert("Aún no hay registros para exportar.");

  const btn = document.getElementById("exportExcelBtn");
  const originalText = btn.innerText;
  btn.disabled = true;
  btn.innerText = "⏳...";

  try {
    let totalUsd = 0;
    const rowsHtml = cachedRecords.map((r) => {
      const amt = Number(r.amount || 0);
      totalUsd += amt;
      const fecha = new Date(r.createdAt).toLocaleString("es-VE");
      const tipo = r.type === "earn" ? "Binance Earn" : "Aporte Propio";
      const capture = r.receipt ? "Si" : "No";
      return `<tr><td>${fecha}</td><td>${tipo}</td><td>${amt.toFixed(2)}</td><td>${r.note}</td><td>${capture}</td></tr>`;
    }).join("");

    const excelHtml = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="UTF-8"></head>
      <body>
        <table border="1">
          <thead>
            <tr style="background-color:#10b981;color:#ffffff;font-weight:bold;">
              <th>Fecha</th>
              <th>Tipo</th>
              <th>Monto (USD)</th>
              <th>Nota</th>
              <th>Tiene Capture</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
            <tr style="font-weight:bold;background-color:#e2e8f0;">
              <td colspan="2">TOTAL ACUMULADO</td>
              <td>${totalUsd.toFixed(2)}</td>
              <td colspan="2">Meta: $8,000.00 (Enero 2030)</td>
            </tr>
          </tbody>
        </table>
      </body>
      </html>
    `;

    const fileName = `Respaldo_Meta_Ahorro_${new Date().toISOString().slice(0, 10)}.xls`;
    const blob = new Blob(["\ufeff", excelHtml], { type: "application/vnd.ms-excel;charset=utf-8;" });
    const chatId = tg?.initDataUnsafe?.user?.id;

    if (chatId) {
      const formData = new FormData();
      formData.append("chat_id", chatId);
      formData.append("document", blob, fileName);
      formData.append("caption", `📊 *Respaldo Excel Actualizado*\n💵 Total: *$${totalUsd.toFixed(2)}*\n📋 Registros: ${cachedRecords.length}`);
      formData.append("parse_mode", "Markdown");

      const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendDocument`, {
        method: "POST",
        body: formData
      });
      const data = await res.json();

      if (data.ok) {
        alert("✅ ¡Listo! Te envié el archivo Excel directo a tu chat con el bot.");
      } else {
        throw new Error(data.description || "No se pudo enviar a Telegram");
      }
    } else {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    }
  } catch (e) {
    alert("Error al exportar Excel: " + e.message);
  } finally {
    btn.disabled = false;
    btn.innerText = originalText;
  }
});

// ==========================================
// 5. HISTORIAL, RACHA Y RECÁLCULO
// ==========================================
window.viewReceipt = (src) => {
  document.getElementById("modalFullImg").src = src;
  document.getElementById("imgModal").classList.remove("hidden");
  document.getElementById("imgModal").classList.add("flex");
};

window.startEdit = (id) => {
  const rec = cachedRecords.find((r) => r.id === id);
  if (!rec) return;
  editingDocId = id;
  setEntryType(rec.type || "deposit");
  document.getElementById("amountInput").value = rec.amount;
  document.getElementById("noteInput").value = rec.note;
  document.getElementById("formTitle").innerText = "✏️ Editando Registro";
  document.getElementById("saveBtn").innerText = "Actualizar con PIN";
  document.getElementById("cancelEditBtn").classList.remove("hidden");
  if (rec.receipt) {
    const preview = document.getElementById("previewImg");
    preview.src = rec.receipt;
    preview.classList.remove("hidden");
    document.getElementById("fileLabel").innerText = "Cambiar captura (opcional)";
  }
  window.scrollTo({ top: 280, behavior: "smooth" });
};

window.requestDelete = (id) => {
  openPinModal("confirm", "Eliminar Registro", "Confirma con tu PIN para borrar", async () => {
    await deleteDoc(doc(db, "deposits", id));
    await loadData();
  });
};

function calculateStreak(records) {
  if (!records.length) return 0;
  const uniqueDays = [...new Set(records.map((r) => new Date(r.createdAt).toISOString().slice(0, 10)))].sort().reverse();
  let streak = 0;
  const checkDate = new Date();
  const todayStr = checkDate.toISOString().slice(0, 10);
  const yesterday = new Date(checkDate);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().slice(0, 10);

  if (uniqueDays[0] !== todayStr && uniqueDays[0] !== yesterdayStr) return 0;
  const cursor = new Date(uniqueDays[0] + "T00:00:00");

  for (const dayStr of uniqueDays) {
    const expectedStr = cursor.toISOString().slice(0, 10);
    if (dayStr === expectedStr) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

async function loadData() {
  const q = query(collection(db, "deposits"), orderBy("createdAt", "desc"));
  const snapshot = await getDocs(q);

  let totalSaved = 0;
  let principalSaved = 0;
  let earnSaved = 0;
  cachedRecords = [];

  const listEl = document.getElementById("historyList");
  listEl.innerHTML = "";

  snapshot.forEach((docSnap) => {
    const data = { id: docSnap.id, ...docSnap.data() };
    cachedRecords.push(data);
    const amt = Number(data.amount || 0);
    totalSaved += amt;
    if (data.type === "earn") earnSaved += amt;
    else principalSaved += amt;

    const dateStr = new Date(data.createdAt).toLocaleDateString("es-VE", { day: "2-digit", month: "short", year: "numeric" });
    const isEarn = data.type === "earn";

    const item = document.createElement("div");
    item.className = "bg-slate-900/90 border border-slate-800 rounded-xl p-3 flex items-center justify-between";
    item.innerHTML = `
      <div class="flex items-center gap-3">
        ${data.receipt
          ? `<img src="${data.receipt}" onclick="viewReceipt('${data.receipt}')" class="w-11 h-11 object-cover rounded-lg border border-emerald-500/40 cursor-pointer" />`
          : `<div class="w-11 h-11 rounded-lg bg-slate-800 flex items-center justify-center text-slate-500 text-xs">${isEarn ? "📈" : "💵"}</div>`
        }
        <div>
          <div class="flex items-center gap-1.5">
            <span class="text-sm font-bold ${isEarn ? "text-teal-300" : "text-emerald-400"}">+$${amt.toFixed(2)}</span>
            ${isEarn ? `<span class="text-[9px] bg-teal-500/20 text-teal-300 px-1.5 py-0.5 rounded">EARN</span>` : ""}
          </div>
          <div class="text-[11px] text-slate-300">${data.note}</div>
          <div class="text-[10px] text-slate-500">${dateStr}</div>
        </div>
      </div>
      <div class="flex flex-col gap-1">
        <button onclick="startEdit('${docSnap.id}')" class="text-[11px] text-sky-400 px-2 py-0.5 rounded bg-sky-500/10">Editar</button>
        <button onclick="requestDelete('${docSnap.id}')" class="text-[11px] text-rose-400 px-2 py-0.5 rounded bg-rose-500/10">Borrar</button>
      </div>
    `;
    listEl.appendChild(item);
  });

  document.getElementById("txCountBadge").innerText = `${cachedRecords.length} registros`;
  document.getElementById("streakCount").innerText = calculateStreak(cachedRecords);

  if (snapshot.empty) {
    listEl.innerHTML = `<p class="text-xs text-slate-500 text-center py-4">Aún no hay aportes registrados. ¡Empieza hoy!</p>`;
  }

  const now = new Date();
  const msPerDay = 1000 * 60 * 60 * 24;
  const totalDays = Math.max(1, Math.ceil((TARGET_DATE - START_DATE) / msPerDay));
  const daysLeft = Math.max(1, Math.ceil((TARGET_DATE - now) / msPerDay));
  const daysElapsed = Math.max(0, totalDays - daysLeft);

  const remaining = Math.max(0, GOAL_AMOUNT - totalSaved);
  currentDailyQuota = remaining / daysLeft;
  const weeklyQuota = currentDailyQuota * 7;
  const monthlyQuota = currentDailyQuota * 30;
  const pct = Math.min(100, (totalSaved / GOAL_AMOUNT) * 100);

  const nextMilestone = Math.min(8000, (Math.floor(totalSaved / 1000) + 1) * 1000);
  document.getElementById("nextMilestoneBadge").innerText = totalSaved >= 8000 ? "🏆 ¡Meta lograda!" : `Próximo hito: $${nextMilestone.toLocaleString()}`;

  const baseDaily = GOAL_AMOUNT / totalDays;
  const expectedByNow = baseDaily * daysElapsed;
  const diff = totalSaved - expectedByNow;

  document.getElementById("daysLeftText").innerText = daysLeft;
  document.getElementById("totalSaved").innerText = totalSaved.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  document.getElementById("principalSaved").innerText = principalSaved.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  document.getElementById("earnSaved").innerText = earnSaved.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  document.getElementById("remainingAmount").innerText = remaining.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  document.getElementById("progressBar").style.width = `${pct}%`;
  document.getElementById("progressPct").innerText = `${pct.toFixed(2)}% completado`;

  document.getElementById("dailyQuota").innerText = currentDailyQuota.toFixed(2);
  document.getElementById("weeklyQuota").innerText = weeklyQuota.toFixed(2);
  document.getElementById("monthlyQuota").innerText = monthlyQuota.toFixed(2);

  const statusBanner = document.getElementById("statusBanner");
  const statusText = document.getElementById("statusText");
  const statusDiff = document.getElementById("statusDiff");

  if (diff >= 0) {
    statusBanner.className = "card p-3.5 text-xs flex items-center justify-between border-l-4 border-emerald-500";
    statusText.innerText = "Vas por encima de la meta (cuota rebajada):";
    statusDiff.className = "font-bold text-emerald-400";
    statusDiff.innerText = `+$${diff.toFixed(2)}`;
  } else {
    statusBanner.className = "card p-3.5 text-xs flex items-center justify-between border-l-4 border-amber-500";
    statusText.innerText = "Déficit repartido en los días restantes:";
    statusDiff.className = "font-bold text-amber-400";
    statusDiff.innerText = `-$${Math.abs(diff).toFixed(2)}`;
  }
}

async function initCloud() {
  try {
    const configSnap = await getDoc(doc(db, "settings", "security"));
    if (configSnap.exists() && configSnap.data().pin) {
      savedPin = configSnap.data().pin;
      localStorage.setItem("meta_ahorro_pin", savedPin);
    } else if (savedPin) {
      await setDoc(doc(db, "settings", "security"), { pin: savedPin });
    }
    await loadData();
  } catch (e) {
    document.getElementById("historyList").innerHTML = `<p class="text-xs text-rose-400 text-center py-3">Error de conexión con Firestore.</p>`;
  }
}

initCloud();
