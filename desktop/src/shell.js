const $ = (id) => document.getElementById(id);
const api = window.shellApi;
let inSetup = false;
let dragging = false;

api.onState((s) => {
  $("setup").hidden = !s.setup;
  $("bar").hidden = s.setup;
  $("divider").hidden = s.setup || !s.whatsapp;
  $("divider").style.left = `${s.dividerX}px`;
  $("toggle").textContent = s.whatsapp ? "Esconder WhatsApp" : "Mostrar WhatsApp";
  $("update").hidden = !s.updateReady;
  if (s.setup && !inSetup) {
    $("address").value = s.address;
    $("error").textContent = "";
    $("cancel").hidden = !s.address;
    $("address").focus();
  }
  inSetup = s.setup;
});

document.querySelector("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const ok = await api.saveAddress($("address").value);
  $("error").textContent = ok ? "" : "Use um endereço do Fornum, como sualoja.fornum.com.br ou fornum.vercel.app (sempre com https).";
});
$("cancel").addEventListener("click", () => api.cancelSetup());
$("toggle").addEventListener("click", () => api.toggleWhatsApp());
$("update").addEventListener("click", () => api.installUpdate());

const divider = $("divider");
const stop = () => {
  if (!dragging) return;
  dragging = false;
  divider.classList.remove("on");
  document.body.classList.remove("dragging");
  api.dragEnd();
};
divider.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  dragging = true;
  divider.setPointerCapture(e.pointerId);
  divider.classList.add("on");
  document.body.classList.add("dragging");
  api.dragStart();
});
divider.addEventListener("pointermove", (e) => { if (dragging) api.dragMove(e.clientX); });
divider.addEventListener("pointerup", stop);
divider.addEventListener("lostpointercapture", stop);
window.addEventListener("blur", stop);
divider.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft") api.nudge(-24);
  if (e.key === "ArrowRight") api.nudge(24);
});

api.ready();
