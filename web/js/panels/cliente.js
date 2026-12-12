/* RAPIDIN · Panel del cliente: Market, pedido libre, pedidos, billetera y perfil */
import { CONFIG } from "../config.js";
import * as api from "../core/api.js";
import { roadKm, MAP, isOpen as storeOpen, statusLabel, hoursLabel, is24h, ESPECIALIDADES, espIcon } from "../core/store.js";
import { $, $$, esc, sol, fmtPhone, normPhone, waLink, toast, run, modal, closeModal, confirmModal, formData, num, chip, payChip, left, ago, empty, avatar, stars, firstName, payLogo, payTag, fixBrokenLogos, contactButtons, shrinkImage } from "../ui.js";
import { createPicker, latLngToPos, inZone } from "../map.js";
import { timeline, orderMap, courierMini, orderSummaryRows, itemsList, catOf, catIcon, productThumb, coverStyle, chatShell, chatHandlers, openChat, trackCard, payBreakdown, refundList, ratingTag, tagsLine, storeLogo, catBar, switchCtl } from "./common.js";
import { initHScroll } from "../hscroll.js";
import { openAuth } from "../auth.js";

const mine = (db, uid) => Object.values(db.orders).filter(o => o.clienteId === uid).sort((a, b) => b.creado - a.creado);
const isOpen = o => !["entregado", "cancelado"].includes(o.estado);
const PAGOS = [
  { id: "Efectivo", d: "Pagas al recibir" },
  { id: "Yape", d: "Directo al repartidor" },
  { id: "Plin", d: "Directo al repartidor" },
  { id: "Lemon", d: "Directo al repartidor" },
  { id: "Saldo RAPIDIN", d: "Se descuenta al entregar" },
];

/* =========================================================
   Estado local: carrito del Market y datos de entrega
   ========================================================= */
const CART_KEY = "rapidin.cart";
let cart = (() => { try { return JSON.parse(sessionStorage.getItem(CART_KEY)) || null; } catch (e) { return null; } })() || { tiendaId: null, items: {}, nota: "" };
const saveCart = () => { try { sessionStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (e) { /* solo en memoria */ } };
const cartCount = () => Object.values(cart.items).reduce((s, n) => s + n, 0);
const cartLines = db => Object.entries(cart.items).map(([pid, q]) => ({ p: db.products[pid], q })).filter(l => l.p);
const cartSubtotal = db => cartLines(db).reduce((s, l) => s + l.p.precio * l.q, 0);
function setQty(pid, q) { if (q <= 0) delete cart.items[pid]; else cart.items[pid] = Math.min(30, q); if (!cartCount()) cart.tiendaId = null; saveCart(); }
/** Carrito compartido con la tienda del inicio (se puede armar sin ingresar; para pedir hay que ingresar). */
export const shopCart = {
  store: () => cart.tiendaId,
  qty: (pid, sid) => (cart.tiendaId === sid ? cart.items[pid] || 0 : 0),
  count: cartCount,
  subtotal: db => cartSubtotal(db),
  set(pid, sid, q) { if (cart.tiendaId !== sid) cart = { tiendaId: sid, items: {}, nota: "" }; setQty(pid, q); },
};

/** Entrega y pago: compartidos entre el Market y el pedido libre. */
const deliv = { pos: null, referencia: "", addrId: null, pago: "Efectivo", guardar: false, nombreDir: "", usar: "no", usarMonto: "", recojo: false };
const saldoDe = ctx => api.saldoDisponible(ctx.db.wallets[ctx.uid] || { saldo: 0, retenido: 0 });
/** Cuánto de la billetera pidió usar junto con otro medio de pago. */
const saldoPedido = ctx => (!ctx.db.config.saldoClienteHabilitado || deliv.pago === "Saldo RAPIDIN" || deliv.usar === "no" ? 0 : deliv.usar === "todo" ? saldoDe(ctx) : num(deliv.usarMonto) || 0);
const saldoTexto = ctx => {
  const disp = saldoDe(ctx), v = deliv.usar === "parte" ? Math.min(Math.max(0, num(deliv.usarMonto) || 0), disp) : disp;
  const resto = deliv.pago === "Efectivo" ? "efectivo" : deliv.pago;
  return deliv.usar === "parte" && !v ? "Escribe cuánto quieres usar." : `Se descuentan ${deliv.usar === "parte" ? "" : "hasta "}${sol(v)} de tu saldo al aprobar la tarifa; el resto lo pagas por ${resto}.`;
};
function walletBlock(ctx) {
  const disp = saldoDe(ctx);
  if (!(disp > 0)) return "";
  const on = deliv.usar !== "no", parte = deliv.usar === "parte";
  return `<div class="wallet-use" id="wUse" ${deliv.pago === "Saldo RAPIDIN" ? "hidden" : ""}>
    <label class="wsw"><input type="checkbox" role="switch" data-change="usarSw" ${on ? "checked" : ""}><span class="wsw-track" aria-hidden="true"></span>
      <span class="wsw-t"><b>Pagar con mi saldo</b><small>Tienes ${sol(disp)} disponibles</small></span></label>
    <div class="wsw-more" id="wMore" ${on ? "" : "hidden"}>
      <p class="hint-s" id="wTxt">${esc(saldoTexto(ctx))}</p>
      <div class="wsw-amt" id="wAmt" ${parte ? "" : "hidden"}><span>S/</span><input class="in sm" id="wMonto" data-input="usarMonto" inputmode="decimal" placeholder="0.00" value="${esc(deliv.usarMonto)}" aria-label="Monto de saldo a usar"><button class="link" type="button" data-act="wtodo">Usar todo</button></div>
      <button class="link" type="button" data-act="wparte" id="wLink" ${parte ? "hidden" : ""}>Usar solo una parte</button>
    </div>
  </div>`;
}
const wRefresh = ctx => { const t = $("#wTxt"); if (t) t.textContent = saldoTexto(ctx); };
function initDeliv(user) {
  if (deliv.pos || deliv._init) return;
  deliv._init = true;
  const dirs = user.direcciones || [], d = dirs.find(x => x.principal) || dirs[0];
  if (d) Object.assign(deliv, { pos: d.pos, referencia: d.referencia, addrId: d.id });
  else Object.assign(deliv, { guardar: true, nombreDir: "Casa" });
}

/* ---------- Bloques compartidos (compactos): entrega, pago y barra fija ---------- */
const PIN = '<svg class="ic sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';
const SHORT = { "Saldo RAPIDIN": "Saldo" };
function deliveryBlock(ctx) {
  const dirs = ctx.user.direcciones || [], open = !deliv.addrId;
  return `<section class="qa-card">
    <div class="qa-h"><h3>Entregar en</h3><span class="hint-s" id="dHint"></span></div>
    ${dirs.length ? `<div class="addr-list" role="group" aria-label="Mis direcciones guardadas">${dirs.map(d => `<button type="button" class="addr-card" data-act="addr" data-id="${d.id}" aria-pressed="${deliv.addrId === d.id}"><span class="ac-ic">${PIN}</span><span class="ac-t"><b>${esc(d.nombre)}${d.principal ? "<em>Principal</em>" : ""}</b><small>${esc(d.referencia || "Sin referencia")}</small></span><span class="ac-ck" aria-hidden="true"></span></button>`).join("")}
      <button type="button" class="addr-card add" data-act="addr" data-id="" aria-pressed="${open}"><span class="ac-ic plus">+</span><span class="ac-t"><b>Otra ubicación</b><small>Marcar en el mapa</small></span><span class="ac-ck" aria-hidden="true"></span></button></div>` : ""}
    <div id="dlBox" class="dl-box" ${open ? "" : "hidden"}>
      <div class="dl-tools"><button type="button" class="loc-chip" data-act="gps">${PIN} Usar mi ubicación</button><span class="hint-s">o toca el mapa</span></div>
      <div class="map" id="dMap" style="height:230px" role="img" aria-label="Mapa de Camaná: toca para marcar el punto de entrega"></div>
      ${dirs.length >= 8 ? `<p class="hint-s">Ya tienes 8 direcciones guardadas. Elimina una en Mi perfil para guardar otra.</p>` : `<div id="saveBox" class="save-row"><label class="check"><input type="checkbox" id="dSave" data-change="dsave" ${deliv.guardar ? "checked" : ""}> <span>Guardar esta ubicación para próximos pedidos</span></label>
        <div class="dn-chips" ${deliv.guardar ? "" : "hidden"}>${["Casa", "Trabajo", "Otro"].map(n => `<button type="button" class="pchip" data-act="dchip" data-n="${n}" aria-pressed="${deliv.nombreDir === n}">${n}</button>`).join("")}</div>
        <input class="in sm" id="dName" value="${esc(deliv.nombreDir)}" data-input="dname" placeholder="Nombre: Casa, Trabajo, Casa de mamá…" maxlength="30" ${deliv.guardar ? "" : "disabled"} aria-label="Nombre de la dirección"></div>`}
    </div>
    <input class="in sm qa-ref" id="dRef" value="${esc(deliv.referencia)}" data-input="dref" placeholder="Referencia: casa verde, 2.º piso, frente al parque" aria-label="Referencia de la dirección">
  </section>`;
}
function paymentBlock(ctx, montoRef, { title = "Pago", hint = "Pagas recién al aceptar una oferta", noSaldo = false } = {}) {
  const db = ctx.db, w = db.wallets[ctx.uid] || { saldo: 0, retenido: 0 };
  const opciones = PAGOS.filter(p => p.id !== "Saldo RAPIDIN" || (db.config.saldoClienteHabilitado && !noSaldo));
  if (!opciones.some(p => p.id === deliv.pago)) deliv.pago = "Efectivo";
  const disp = api.saldoDisponible(w);
  return `<section class="qa-card">
    <div class="qa-h"><h3>${esc(title)}</h3><span class="hint-s">${esc(hint)}</span></div>
    <div class="pay-pills" role="radiogroup" aria-label="Medio de pago">${opciones.map(p => `
      <label class="pay-pill"><input type="radio" name="pago" value="${p.id}" data-change="pago" ${deliv.pago === p.id ? "checked" : ""}>${payLogo(p.id, "xs")}<span>${SHORT[p.id] || p.id}${p.id === "Saldo RAPIDIN" ? ` <small>${sol(disp)}</small>` : ""}</span></label>`).join("")}</div>
    <p class="banner warn" id="saldoWarn" style="margin:10px 0 0" ${deliv.pago === "Saldo RAPIDIN" && montoRef != null && disp < montoRef ? "" : "hidden"}>Tu saldo (${sol(disp)}) no alcanza para los productos. Recarga o elige otro medio.</p>
    ${noSaldo ? "" : db.config.saldoClienteHabilitado ? walletBlock(ctx) : ""}
  </section>`;
}
/* Pago de los productos directo al local (locales con Panel de negocio) */
const spay = { tienda: null, metodo: null, pagado: false };
function storePayBlock(ctx, e, monto) {
  const accs = api.storeAccounts(e);
  if (spay.tienda !== e.id) Object.assign(spay, { tienda: e.id, metodo: accs[0]?.tipo || null, pagado: false });
  if (!accs.some(a => a.tipo === spay.metodo)) spay.metodo = accs[0]?.tipo || null;
  return `<section class="qa-card store-pay" id="spBox">
    <div class="qa-h"><h3>1 · Paga tus productos a ${esc(e.nombre)}</h3><b>${sol(monto)}</b></div>
    <p class="hint-s">Envía el monto directo al local. Cuando ${esc(e.nombre)} confirme tu pago, buscamos repartidor. Después de eso ya no se puede cancelar.</p>
    <div role="radiogroup" aria-label="Medio de pago al local" style="display:grid;gap:8px">${accs.map(a => `
      <label class="sp-acc${spay.metodo === a.tipo ? " on" : ""}"><input type="radio" name="spm" value="${a.tipo}" data-change="spm" ${spay.metodo === a.tipo ? "checked" : ""}>${payLogo(a.tipo)}
        <span><b>${esc(a.tipo)} · ${fmtPhone(a.numero)}</b><small>Titular: ${esc(a.titular)}</small></span>
        <button class="btn small ghost-dark" type="button" data-act="copyn" data-n="${esc(a.numero)}">Copiar</button></label>`).join("")}</div>
    <label class="check paid-check"><input type="checkbox" id="spPaid" data-change="spPaid" ${spay.pagado ? "checked" : ""}> <span><b>Ya pagué ${sol(monto)}</b> a ${esc(e.nombre)} por <span id="spM">${esc(spay.metodo || "")}</span>.</span></label>
  </section>`;
}
const spayChanges = {
  spm(el, ctx) { spay.metodo = el.value; document.querySelectorAll(".sp-acc").forEach(x => x.classList.toggle("on", x.querySelector("input").checked)); const m = $("#spM"); if (m) m.textContent = el.value; barRefresh?.(ctx); },
  spPaid(el, ctx) { spay.pagado = el.checked; barRefresh?.(ctx); },
};
const spayActions = { copyn(b) { navigator.clipboard?.writeText(b.dataset.n).then(() => toast("Número copiado."), () => toast(b.dataset.n)); } };
/** Barra fija inferior con el resumen y el botón principal: siempre a la vista. */
function actionBar(label, disabled) {
  return `<div class="qa-bar"><div class="qa-bar-in"><div class="qa-sum" id="qaSum"></div><button class="btn" type="submit" ${disabled ? "disabled" : ""}>${esc(label)}</button></div><p class="err qa-err" id="qaErr" role="alert"></p></div>`;
}
function delivLabel(ctx) {
  const d = (ctx.user.direcciones || []).find(x => x.id === deliv.addrId);
  return d ? d.nombre : deliv.pos ? "Punto en el mapa" : `<span class="warn-t">Falta la entrega</span>`;
}
function setHint() { const h = $("#dHint"); if (h) h.textContent = draft.pickMode === "tienda" ? "Toca el mapa donde está el local" : deliv.pos ? "" : "Marca dónde lo recibes"; }
function mountDelivery(root, ctx, onChange) {
  const el = $("#dMap", root); if (!el) return;
  const db = ctx.db;
  const extra = () => {
    const m = [], shop = onChange?.shop?.();
    if (shop) m.push({ pos: shop, type: "tienda", label: onChange.shopLabel?.() });
    if (deliv.pos) m.push({ pos: deliv.pos, type: "entrega", label: "Entrega" });
    return { markers: m, route: shop && deliv.pos ? [shop, deliv.pos] : null, plaza: db.config.puntoEstrategico.pos };
  };
  const picker = createPicker(el, extra, (p, eng) => {
    if (!p || (eng === "canvas" && p.x < MAP.mar + 0.03)) { toast(p ? "Ese punto cae en el mar. Toca una calle de Camaná." : "Ese punto está fuera de la zona de cobertura de Camaná.", "bad"); return; }
    if (onChange?.picking?.() === "tienda") onChange.pickShop(p);
    else { deliv.pos = p; if (deliv.addrId) { deliv.addrId = null; $$("[data-act=addr]", root).forEach(b => b.setAttribute("aria-pressed", String(!b.dataset.id))); } }
    picker.redraw(); setHint(); onChange?.changed?.();
  });
  if (deliv.pos) picker.focus(deliv.pos, 16);
  setHint();
  return picker;
}
function showMapBox(show) { const box = $("#dlBox"); if (!box) return; box.hidden = !show; if (show) requestAnimationFrame(() => currentPicker?.redraw()); }
const delivActions = {
  addr(b, ctx) {
    const d = (ctx.user.direcciones || []).find(x => x.id === b.dataset.id);
    if (d) Object.assign(deliv, { pos: d.pos, referencia: d.referencia, addrId: d.id }); else Object.assign(deliv, { addrId: null, referencia: "" });
    $$("[data-act=addr]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    $("#dRef").value = deliv.referencia;
    showMapBox(!d || draft.pickMode === "tienda"); currentPicker?.redraw(); if (!d && deliv.pos) currentPicker?.focus(deliv.pos, 16);
    setHint(); barRefresh?.(ctx);
  },
  wparte(b, ctx) { deliv.usar = "parte"; $("#wAmt").hidden = false; b.hidden = true; const m = $("#wMonto"); m.value = deliv.usarMonto = ""; m.focus(); wRefresh(ctx); },
  wtodo(b, ctx) { deliv.usar = "todo"; deliv.usarMonto = ""; $("#wAmt").hidden = true; $("#wLink").hidden = false; wRefresh(ctx); },
  dchip(b) {
    deliv.guardar = true; deliv.nombreDir = b.dataset.n;
    const n = $("#dName"), c = $("#dSave"); n.disabled = false; n.value = b.dataset.n; c.checked = true; $(".dn-chips").hidden = false;
    $$(".dn-chips .pchip").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
  },
  gps(b, ctx) {
    if (!navigator.geolocation) return toast("Este navegador no permite usar tu ubicación.", "bad");
    b.disabled = true;
    navigator.geolocation.getCurrentPosition(g => {
      b.disabled = false;
      const p = latLngToPos({ lat: g.coords.latitude, lng: g.coords.longitude });
      if (!inZone(p)) return toast("Tu ubicación está fuera de la zona de cobertura de Camaná.", "bad");
      Object.assign(deliv, { pos: p, addrId: null }); currentPicker?.redraw(); currentPicker?.focus(p, 17); setHint(); barRefresh?.(ctx);
    }, e => { b.disabled = false; toast(e.code === 1 ? "No diste permiso de ubicación. Toca el mapa para marcar el punto." : "No pudimos obtener tu ubicación. Toca el mapa.", "bad"); }, { enableHighAccuracy: true, timeout: 12000 });
  },
};
const delivChanges = {
  dsave(el) { deliv.guardar = el.checked; const n = $("#dName"), c = $(".dn-chips"); n.disabled = !el.checked; if (c) c.hidden = !el.checked; if (el.checked) n.focus(); },
  pago(el, ctx) { deliv.pago = el.value; const w = $("#wUse"); if (w) w.hidden = el.value === "Saldo RAPIDIN"; wRefresh(ctx); barRefresh?.(ctx); },
  usarSw(el, ctx) { deliv.usar = el.checked ? "todo" : "no"; if (!el.checked) deliv.usarMonto = ""; $("#wMore").hidden = !el.checked; $("#wAmt").hidden = true; $("#wLink").hidden = false; wRefresh(ctx); },
};
const delivInputs = { dref(el) { deliv.referencia = el.value; }, dname(el) { deliv.nombreDir = el.value; }, usarMonto(el, ctx) { deliv.usarMonto = el.value; wRefresh(ctx); } };
let currentPicker = null, barRefresh = null;
function validateDelivery(errEl) {
  if (!deliv.pos) { errEl.textContent = "Marca dónde recibes tu pedido."; showMapBox(true); $("#dlBox")?.scrollIntoView({ behavior: "smooth", block: "center" }); return false; }
  if (deliv.guardar && deliv.nombreDir.trim().length < 2) { errEl.textContent = "Escribe un nombre para guardar la dirección, por ejemplo «Casa»."; $("#dName")?.focus(); return false; }
  return true;
}
function maybeSaveAddress(ctx) {
  if (!deliv.guardar || deliv.addrId) return;
  const id = run(() => api.saveAddress(ctx.uid, { nombre: deliv.nombreDir, pos: deliv.pos, referencia: deliv.referencia }));
  if (id) Object.assign(deliv, { addrId: id, guardar: false, nombreDir: "" });
}

/* =========================================================
   Market: locales con catálogo
   ========================================================= */
const market = {
  title: "Market",
  render(ctx) {
    const live = Object.values(ctx.db.establishments).filter(e => e.activo && e.tiendaVirtual);
    const counts = {}; live.forEach(e => (e.etiquetas || []).forEach(t => (counts[t] = (counts[t] || 0) + 1)));
    const cats = ESPECIALIDADES.filter(([n]) => counts[n]);
    const c = ctx.state.mcat || "", sort = ctx.state.msort || "rec";
    return `<section class="mk-hero">
        <div><span class="mk-eyebrow">Market RAPIDIN · Camaná</span><h2>¿Qué se te antoja hoy?</h2><p>Precios del propio local. Los repartidores solo ofertan el envío.</p></div>
        <label class="mk-search"><span class="sr-only">Buscar</span><input class="in" type="search" placeholder="Busca pollo, pizza, un local o producto" value="${esc(ctx.state.mq || "")}" data-input="mq"></label>
      </section>
      ${catBar(cats.map(([n, ic]) => [n, ic, counts[n]]), c, "mcat", { keep: ctx.state.catScroll })}
      <div class="mk-tools">
        <div class="seg-pro" role="group" aria-label="Ordenar">${[["rec", "Recomendados"], ["rating", "Mejor calificados"], ["rapido", "Más rápidos"]].map(([k, l]) => `<button type="button" data-act="msort" data-s="${k}" aria-pressed="${sort === k}">${l}</button>`).join("")}</div>
        ${switchCtl("mopen", ctx.state.mopen, "Abiertos ahora", live.filter(e => storeOpen(e)).length)}
      </div>
      ${ctx.live("mk", () => storesGrid(ctx))}
      <p class="mk-foot">¿No encuentras lo que buscas? <a class="link" href="#cliente-nuevo">Pide lo que quieras</a> y los repartidores te ofertan.</p>`;
  },
  actions: {
    mcat(b, ctx) { ctx.state.mcat = b.dataset.c; ctx.state.catScroll = b.closest(".hs-track").scrollLeft; ctx.rerender(); },
    msort(b, ctx) { ctx.state.msort = b.dataset.s; ctx.rerender(); },
    store(b, ctx) { ctx.go("#cliente-tienda", { ...ctx.state, store: b.dataset.id }); },
  },
  mount() { initHScroll(); },
  changes: { mopen(el, ctx) { ctx.state.mopen = el.checked; ctx.refresh(); } },
  inputs: { mq(el, ctx) { ctx.state.mq = el.value; ctx.refresh(); } },
};
const norm = t => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
/** Puntaje para «Recomendados»: abierto, calificación con suficientes reseñas y algo de cercanía al centro. */
const recScore = (e, db) => (storeOpen(e) ? 10 : 0) + (e.rating || 0) * Math.min(1, (e.ratingCount || 0) / 30) - roadKm(db.config.puntoEstrategico.pos, e.pos) * 0.15;
function storeCard(e, db, hit = []) {
  const open = storeOpen(e), n = Object.values(db.products).filter(p => p.tiendaId === e.id && p.disponible).length;
  return `<button type="button" class="store-card${open ? "" : " closed"}" data-act="store" data-id="${e.id}">
    <span class="sc-cover${e.portada ? " photo" : ""}" style="${coverStyle(e)}">${e.portada ? "" : `<span class="sc-emoji">${espIcon((e.etiquetas || [])[0])}</span>`}<span class="sc-status ${open ? "on" : ""}">${esc(statusLabel(e))}</span>${e.logo ? `<span class="sc-logo"><img src="${e.logo}" alt="" loading="lazy"></span>` : ""}</span>
    <span class="sc-body${e.logo ? " with-logo" : ""}"><span class="sc-top"><b>${esc(e.nombre)}</b>${ratingTag(e)}</span>
    <span class="sc-meta">${tagsLine(e)}</span>
    <span class="sc-addr">${e.tiempoPrep ? `${e.tiempoPrep}–${e.tiempoPrep + 15} min · ` : ""}${n} productos</span>${hit.length ? `<span class="sc-hit">Tiene: ${hit.map(esc).join(", ")}</span>` : ""}</span>
  </button>`;
}
function storesGrid(ctx) {
  const db = ctx.db, q = norm((ctx.state.mq || "").trim()), c = ctx.state.mcat || "", sort = ctx.state.msort || "rec";
  const prods = Object.values(db.products);
  let list = Object.values(db.establishments).filter(e => e.activo && e.tiendaVirtual && (!c || (e.etiquetas || []).includes(c)) && (!ctx.state.mopen || storeOpen(e)));
  const hits = e => q ? prods.filter(p => p.tiendaId === e.id && norm(p.nombre).includes(q)).slice(0, 2).map(p => p.nombre) : [];
  if (q) list = list.filter(e => norm(`${e.nombre} ${e.categoria} ${(e.etiquetas || []).join(" ")} ${e.descripcion}`).includes(q) || hits(e).length);
  const by = { rec: (a, b) => recScore(b, db) - recScore(a, db), rating: (a, b) => storeOpen(b) - storeOpen(a) || (b.rating || 0) - (a.rating || 0) || b.ratingCount - a.ratingCount, rapido: (a, b) => storeOpen(b) - storeOpen(a) || (a.tiempoPrep || 99) - (b.tiempoPrep || 99) };
  list.sort(by[sort]);
  if (!list.length) return empty("No encontramos locales", q ? `Nada coincide con «${ctx.state.mq}». Prueba otra palabra o usa Compra libre.` : "Aún no hay locales en esta categoría.");
  const top = !q && !c && sort === "rec" ? [...list].filter(e => e.ratingCount >= 20).sort((a, b) => b.rating - a.rating).slice(0, 3) : [];
  return `${top.length ? `<section class="mk-sec"><div class="mk-sec-h"><h3>⭐ Mejor calificados en Camaná</h3><button class="link" type="button" data-act="msort" data-s="rating">Ver ranking</button></div>
      <div class="top-grid">${top.map((e, i) => `<button type="button" class="top-card" data-act="store" data-id="${e.id}"><span class="tc-rank">${i + 1}</span>${storeLogo(e, "lg")}<span class="tc-t"><b>${esc(e.nombre)}</b><small>${tagsLine(e)}</small>${ratingTag(e)}<span class="sc-status ${storeOpen(e) ? "on" : ""}">${esc(statusLabel(e))}</span></span></button>`).join("")}</div></section>` : ""}
    <section class="mk-sec"><div class="mk-sec-h"><h3>${c ? `${espIcon(c)} ${esc(c)}` : q ? "Resultados" : "Todos los locales"} <small>${list.length}</small></h3></div>
    <div class="store-grid">${list.map(e => storeCard(e, db, hits(e))).join("")}</div></section>`;
}

/* ---------- Página del local ---------- */
const tienda = {
  title: "Local", parent: "market", static: true,
  mount() { initHScroll(); },
  render(ctx) {
    const db = ctx.db, e = db.establishments[ctx.state.store];
    if (!e || !e.activo || !e.tiendaVirtual) return empty("Este local no está disponible", "Vuelve al Market para ver los locales abiertos.", `<a class="btn small" href="#cliente-market">Ir al Market</a>`);
    const open = storeOpen(e);
    const prods = Object.values(db.products).filter(p => p.tiendaId === e.id).sort((a, b) => a.orden - b.orden);
    const secciones = [...new Set(prods.map(p => p.seccion))];
    return `<a class="back" href="#cliente-market">← Market</a>
    <section class="store-head sh-pro${e.portada ? " photo" : ""}" style="${coverStyle(e)}">
      <div class="sh-top">
        ${e.logo ? `<span class="sh-ic logo"><img src="${e.logo}" alt="Logo de ${esc(e.nombre)}"></span>` : `<span class="sh-ic">${(e.etiquetas || []).length ? `<span class="sh-emo">${espIcon(e.etiquetas[0])}</span>` : catIcon(e.categoria, "xl")}</span>`}
        <div class="sh-id"><span class="sh-badges"><span class="sc-status ${open ? "on" : ""}">${esc(statusLabel(e))}</span>${ratingTag(e)}</span><h2>${esc(e.nombre)}</h2></div>
      </div>
      ${e.descripcion ? `<p class="sh-desc">${esc(e.descripcion)}</p>` : `<p class="sh-desc">${esc(e.categoria)}</p>`}
      <div class="sh-info">
        <div class="shi shi-wide"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/></svg><span><small>Ubicación</small><b>${esc(e.direccion)}</b></span></div>
        <div class="shi"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span><small>Horario</small><b>${esc(hoursLabel(e))}</b></span></div>
        ${e.tiempoPrep ? `<div class="shi"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11h14a7 7 0 0 1-14 0Z"/><path d="M9 4c0 1.5 1 1.5 1 3M13 4c0 1.5 1 1.5 1 3"/></svg><span><small>Preparación</small><b>~${e.tiempoPrep} min</b></span></div>` : ""}
      </div>
    </section>
    ${open ? "" : `<div class="banner warn">Este local está cerrado ahora. Puedes ver el catálogo, pero solo podrás pedir dentro de su horario (${esc(hoursLabel(e))}).</div>`}
    <div class="grid-2 wide-left store-body">
      <div class="stack">
        ${secciones.length > 1 ? `<nav class="hs sec-nav" aria-label="Secciones del catálogo">
          <button type="button" class="hs-arrow prev" data-hs-dir="-1" aria-label="Secciones anteriores" tabindex="-1"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
          <div class="hs-track">${secciones.map((s, i) => `<a href="#cliente-tienda" data-act="jump" data-s="${i}">${esc(s)}</a>`).join("")}</div>
          <button type="button" class="hs-arrow next" data-hs-dir="1" aria-label="Más secciones" tabindex="-1"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></nav>` : ""}
        ${secciones.map((s, i) => `<section class="card" id="sec-${i}"><h2 class="card-t">${esc(s)}</h2><div class="prod-list">${prods.filter(p => p.seccion === s).map(p => `
          <article class="prod${p.disponible ? "" : " off"}"><button type="button" class="pr-open" data-act="prod" data-id="${p.id}" aria-label="Ver detalle de ${esc(p.nombre)}">${productThumb(p, e.categoria)}
            <span class="pr-main"><b>${esc(p.nombre)}</b>${p.descripcion ? `<span>${esc(p.descripcion)}</span>` : ""}<strong>${sol(p.precio)}</strong></span></button>
            <div class="pr-ctl" data-ctl="${p.id}">${ctlHtml(p, open && p.disponible, e.id)}</div>
          </article>`).join("")}</div></section>`).join("") || empty("Catálogo vacío", "Este local todavía no publicó productos.")}
        <section class="card"><div class="card-head"><h2 class="card-t">Opiniones</h2>${ratingTag(e)}</div>
          ${(e.resenas || []).length ? `<ul class="reviews">${e.resenas.slice(0, 6).map(r => `<li><div><b>${esc(r.por)}</b><span class="rv-st">${"★".repeat(r.estrellas)}<i>${"★".repeat(5 - r.estrellas)}</i></span><small>${ago(r.t)}</small></div><p>${esc(r.texto)}</p></li>`).join("")}</ul>` : `<p class="muted">Aún no hay opiniones escritas. Después de recibir tu pedido podrás calificar este local.</p>`}</section>
      </div>
      <aside class="cart-aside"><section class="card" id="cartBox">${cartHtml(ctx)}</section></aside>
    </div>
    <div class="cart-bar" id="cartBar">${cartBarHtml(ctx)}</div>`;
  },
  actions: {
    add(b, ctx) {
      const pid = b.dataset.id, sid = b.dataset.s;
      const go = () => { if (cart.tiendaId !== sid) { cart = { tiendaId: sid, items: {}, nota: "" }; } setQty(pid, (cart.items[pid] || 0) + 1); refreshCart(ctx); };
      if (cart.tiendaId && cart.tiendaId !== sid && cartCount()) {
        const other = ctx.db.establishments[cart.tiendaId]?.nombre || "otro local";
        return confirmModal("¿Empezar un carrito nuevo?", `Tu carrito tiene productos de ${other}. Cada pedido del Market es de un solo local.`, "Vaciar y agregar", go);
      }
      go();
    },
    inc(b, ctx) { setQty(b.dataset.id, (cart.items[b.dataset.id] || 0) + 1); refreshCart(ctx); },
    dec(b, ctx) { setQty(b.dataset.id, (cart.items[b.dataset.id] || 0) - 1); refreshCart(ctx); },
    prod(b, ctx) { productSheet(ctx, b.dataset.id); },
    checkout(b, ctx) { ctx.go("#cliente-checkout", { ...ctx.state }); },
    jump(b, ev) { document.getElementById(`sec-${b.dataset.s}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); },
  },
};
/** Ficha del producto: todo el detalle antes de agregarlo al carrito. */
function productSheet(ctx, pid) {
  const db = ctx.db, p = db.products[pid], e = p && db.establishments[p.tiendaId]; if (!p || !e) return;
  const buy = storeOpen(e) && p.disponible, enCarrito = cart.tiendaId === e.id ? cart.items[pid] || 0 : 0;
  let qty = 1;
  const total = () => sol(p.precio * qty);
  modal(p.nombre, `<div class="pd">
    <div class="pd-img">${p.img ? `<img src="${p.img}" alt="${esc(p.nombre)}">` : `<span class="ph" style="--cat:${catOf(e.categoria).c}">${catIcon(e.categoria)}</span>`}</div>
    <div class="pd-head"><div><h3>${esc(p.nombre)}</h3>${p.seccion ? `<span class="chip muted">${esc(p.seccion)}</span>` : ""}</div><strong class="pd-price">${sol(p.precio)}</strong></div>
    ${p.descripcion ? `<p class="pd-desc">${esc(p.descripcion)}</p>` : `<p class="pd-desc muted">Este producto no tiene descripción.</p>`}
    <dl class="kv sm"><div><dt>Local</dt><dd>${esc(e.nombre)}</dd></div>${e.tiempoPrep ? `<div><dt>Preparación</dt><dd>~${e.tiempoPrep} min</dd></div>` : ""}<div><dt>Disponibilidad</dt><dd>${p.disponible ? (storeOpen(e) ? "Disponible" : "Local cerrado ahora") : "Agotado"}</dd></div></dl>
    ${enCarrito ? `<p class="hint-s">Ya tienes ${enCarrito} en tu carrito.</p>` : ""}
    <div class="pd-bar">
      <div class="stepper" role="group" aria-label="Cantidad"><button type="button" data-mact="dec" aria-label="Quitar uno" ${buy ? "" : "disabled"}>−</button><b id="pdQ">1</b><button type="button" data-mact="inc" aria-label="Agregar uno" ${buy ? "" : "disabled"}>+</button></div>
      <button class="btn teal" type="button" data-mact="add" ${buy ? "" : "disabled"}>${buy ? `Agregar · <span id="pdT">${total()}</span>` : p.disponible ? "Local cerrado" : "Agotado"}</button>
    </div></div>`, {
    dec: (x, body) => { qty = Math.max(1, qty - 1); $("#pdQ", body).textContent = qty; $("#pdT", body).textContent = total(); },
    inc: (x, body) => { qty = Math.min(30, qty + 1); $("#pdQ", body).textContent = qty; $("#pdT", body).textContent = total(); },
    add: () => {
      const go = () => { if (cart.tiendaId !== e.id) cart = { tiendaId: e.id, items: {}, nota: "" }; setQty(pid, Math.min(30, (cart.items[pid] || 0) + qty)); refreshCart(ctx); closeModal(); toast(`${qty} × ${p.nombre} en tu carrito.`); };
      if (cart.tiendaId && cart.tiendaId !== e.id && cartCount()) return confirmModal("¿Empezar un carrito nuevo?", `Tu carrito tiene productos de ${db.establishments[cart.tiendaId]?.nombre || "otro local"}. Cada pedido del Market es de un solo local.`, "Vaciar y agregar", go);
      go();
    },
  });
}
function ctlHtml(p, canBuy, sid) {
  if (!p.disponible) return `<span class="chip muted">Agotado</span>`;
  const q = cart.tiendaId === sid ? cart.items[p.id] || 0 : 0;
  if (!q) return `<button class="add-btn" type="button" data-act="add" data-id="${p.id}" data-s="${sid}" ${canBuy ? "" : "disabled"} aria-label="Agregar ${esc(p.nombre)}">+</button>`;
  return `<div class="stepper"><button type="button" data-act="dec" data-id="${p.id}" aria-label="Quitar uno">−</button><b>${q}</b><button type="button" data-act="inc" data-id="${p.id}" aria-label="Agregar uno">+</button></div>`;
}
function cartHtml(ctx) {
  const db = ctx.db, lines = cartLines(db), e = db.establishments[cart.tiendaId];
  if (!lines.length) return `<h2 class="card-t">Tu carrito</h2><p class="muted">Agrega productos para armar tu pedido.</p>`;
  return `<h2 class="card-t">Tu carrito</h2><p class="hint-s" style="margin:-8px 0 10px">${esc(e?.nombre || "")}</p>
    <ul class="items">${lines.map(l => `<li><span class="qty">${l.q}×</span><span class="it-name">${esc(l.p.nombre)}</span><b>${sol(l.p.precio * l.q)}</b></li>`).join("")}</ul>
    <div class="items-total"><span>Subtotal</span><b>${sol(cartSubtotal(db))}</b></div>
    <p class="hint-s" style="margin:6px 0 14px">El envío lo ofertan los repartidores. Tú eliges la mejor oferta.</p>
    <button class="btn" type="button" data-act="checkout" style="width:100%;justify-content:center" ${e && storeOpen(e) ? "" : "disabled"}>Continuar</button>`;
}
function cartBarHtml(ctx) {
  const n = cartCount(); if (!n) return "";
  return `<button type="button" class="cart-bar-btn" data-act="checkout"><span class="cb-n">${n}</span><span>Ver carrito</span><b>${sol(cartSubtotal(ctx.db))}</b></button>`;
}
function refreshCart(ctx) {
  const db = ctx.db, e = db.establishments[ctx.state.store];
  $$("[data-ctl]").forEach(el => { const p = db.products[el.dataset.ctl]; if (p) el.innerHTML = ctlHtml(p, storeOpen(e) && p.disponible, e.id); });
  const box = $("#cartBox"); if (box) box.innerHTML = cartHtml(ctx);
  const bar = $("#cartBar"); if (bar) bar.innerHTML = cartBarHtml(ctx);
}

/* ---------- Confirmar pedido del Market ---------- */
const checkout = {
  title: "Confirmar pedido", parent: "market", static: true,
  render(ctx) {
    initDeliv(ctx.user);
    const db = ctx.db, e = db.establishments[cart.tiendaId], lines = cartLines(db);
    if (!e || !lines.length) return empty("Tu carrito está vacío", "Elige un local del Market y agrega productos.", `<a class="btn small" href="#cliente-market">Ir al Market</a>`);
    const open = storeOpen(e), managed = api.storeManaged(e), recojo = managed && deliv.recojo;
    if (!managed) deliv.recojo = false;
    return `<form class="qa" data-form="confirm" novalidate>
      <a class="back" href="#cliente-tienda" data-act="backStore">← Seguir comprando</a>
      <section class="qa-card">
        <div class="co-store">${storeLogoMini(e)}<div><b>${esc(e.nombre)}</b><small class="${open ? "pos" : "warn-t"}">${esc(statusLabel(e))}</small></div></div>
        <div id="coItems">${coItemsHtml(ctx)}</div>
        ${cart.nota ? "" : `<button type="button" class="link add-note" data-act="note">+ Agregar indicaciones</button>`}
        <textarea class="in sm" id="coNota" rows="2" data-input="nota" placeholder="Ej.: Pollo con ají aparte." maxlength="200" ${cart.nota ? "" : "hidden"} aria-label="Indicaciones para el local">${esc(cart.nota || "")}</textarea>
      </section>
      ${managed ? `<section class="qa-card"><div class="qa-h"><h3>¿Cómo recibes tu pedido?</h3></div>
        <div class="seg2" role="radiogroup" aria-label="Cómo recibes tu pedido">
          <label><input type="radio" name="modo" value="delivery" data-change="modo" ${recojo ? "" : "checked"}><span><b>Delivery</b><small>Un repartidor te lo lleva</small></span></label>
          <label><input type="radio" name="modo" value="recojo" data-change="modo" ${recojo ? "checked" : ""}><span><b>Recojo en el local</b><small>Tú vas por él · sin envío</small></span></label>
        </div></section>` : ""}
      ${recojo ? "" : deliveryBlock(ctx)}
      ${managed ? storePayBlock(ctx, e, cartSubtotal(db)) + (recojo ? "" : paymentBlock(ctx, null, { title: "2 · Pago del envío", hint: "Al repartidor que elijas, solo por el envío", noSaldo: true }))
        : paymentBlock(ctx, cartSubtotal(db))}
      <p class="qa-foot">${recojo ? `Pagas tus productos al local y ${esc(e.nombre)} los prepara. Te avisamos cuando estén listos para que pases a recogerlos. Puedes cancelar mientras el local no acepte tu pedido.` : managed ? `Tus productos ya quedan pagados al local. Los repartidores te ofertan solo el envío y eliges el que prefieras. Puedes cancelar mientras ${esc(e.nombre)} no acepte tu pedido.` : "El envío lo ofertan los repartidores en segundos. Eliges uno y recién ahí pagas. Solo él verá tu WhatsApp."}</p>
      ${actionBar(!open ? "Local cerrado" : recojo ? "Enviar pedido para recoger" : managed ? "Enviar pedido al local" : "Pedir ahora", !open)}
    </form>`;
  },
  mount(root, ctx) {
    const e = ctx.db.establishments[cart.tiendaId]; if (!e) return;
    draft.pickMode = "entrega";
    currentPicker = mountDelivery(root, ctx, { shop: () => e.pos, shopLabel: () => e.nombre, changed: () => barRefresh(ctx) });
    barRefresh = c => { const el = $("#qaSum"); if (!el) return; const mg = api.storeManaged(c.db.establishments[cart.tiendaId]), rc = mg && deliv.recojo; el.innerHTML = `<b>${sol(cartSubtotal(c.db))} <small>${mg ? (spay.pagado ? "· pagado al local" : "· falta pagar al local") : "+ envío"}</small></b><span>${cartCount()} producto${cartCount() === 1 ? "" : "s"} · ${rc ? "Recojo en el local · sin envío" : `${delivLabel(c)} · Envío: ${esc(SHORT[deliv.pago] || deliv.pago)}`}</span>`; const w = $("#saldoWarn"); if (w) w.hidden = !(deliv.pago === "Saldo RAPIDIN" && api.saldoDisponible(c.db.wallets[c.uid] || {}) < cartSubtotal(c.db)); };
    barRefresh(ctx);
  },
  actions: {
    ...delivActions,
    ...spayActions,
    backStore(b, ctx) { ctx.go("#cliente-tienda", { ...ctx.state, store: cart.tiendaId }); },
    note(b) { b.remove(); const t = $("#coNota"); t.hidden = false; t.focus(); },
    inc(b, ctx) { setQty(b.dataset.id, (cart.items[b.dataset.id] || 0) + 1); refreshCheckout(ctx); },
    dec(b, ctx) { setQty(b.dataset.id, (cart.items[b.dataset.id] || 0) - 1); if (!cartCount()) return ctx.rerender(); refreshCheckout(ctx); },
  },
  changes: { ...delivChanges, ...spayChanges, modo(el, ctx) { deliv.recojo = el.value === "recojo"; ctx.rerender(); } },
  inputs: { ...delivInputs, nota(el) { cart.nota = el.value; saveCart(); } },
  forms: {
    confirm(f, ctx) {
      const err = $("#qaErr"); err.textContent = "";
      const managed = api.storeManaged(ctx.db.establishments[cart.tiendaId]), recojo = managed && deliv.recojo;
      if (!recojo && !validateDelivery(err)) return;
      const items = Object.entries(cart.items).map(([productId, cantidad]) => ({ productId, cantidad }));
      if (managed && !spay.pagado) { $("#spBox")?.scrollIntoView({ behavior: "smooth", block: "center" }); return (err.textContent = "Paga tus productos al local y marca «Ya pagué»."); }
      const id = run(() => api.createOrder(ctx.uid, { modalidad: "catalogo", tiendaId: cart.tiendaId, items, nota: cart.nota, entrega: { pos: deliv.pos, referencia: deliv.referencia.trim() }, pago: deliv.pago, saldoUsar: managed ? 0 : saldoPedido(ctx), recojo, pagoLocal: managed ? { metodo: spay.metodo, pagado: spay.pagado } : null }), managed ? "Pedido enviado. El local está revisando tu pago." : "Pedido publicado. Ya estamos buscando repartidores.");
      if (!id) return;
      if (!recojo) maybeSaveAddress(ctx);
      deliv.recojo = false;
      cart = { tiendaId: null, items: {}, nota: "" }; saveCart(); Object.assign(spay, { tienda: null, pagado: false });
      ctx.go("#cliente-pedido", { id });
    },
  },
};
const storeLogoMini = e => storeLogo(e);
function coItemsHtml(ctx) {
  return `<ul class="items editable">${cartLines(ctx.db).map(l => `<li><span class="it-name">${esc(l.p.nombre)}<small>${sol(l.p.precio)} c/u</small></span>
    <div class="stepper sm"><button type="button" data-act="dec" data-id="${l.p.id}" aria-label="Quitar uno">−</button><b>${l.q}</b><button type="button" data-act="inc" data-id="${l.p.id}" aria-label="Agregar uno">+</button></div><b>${sol(l.p.precio * l.q)}</b></li>`).join("")}</ul>`;
}
function refreshCheckout(ctx) { $("#coItems").innerHTML = coItemsHtml(ctx); barRefresh?.(ctx); }

/* =========================================================
   Pedido libre o en un local: una sola pantalla corta
   ========================================================= */
const SUGS = [
  ["Bebidas y hielo", "2 gaseosas de 3 L y una bolsa de hielo"],
  ["Farmacia", "De la farmacia: "],
  ["Bodega", "De la bodega: 1 kg de arroz, 1 L de aceite y "],
  ["Llevar un paquete", "Recoger un paquete en  y llevarlo a mi dirección"],
  ["Menú del día", "Un menú del día con "],
];
const draft = { nota: "", shopq: "", shopCat: "", shopAll: false, modalidad: "libre", tiendaId: "", otra: { nombre: "", direccion: "", pos: null }, pickMode: "entrega", descripcion: "" };
const nuevo = {
  title: "Pedir", static: true,
  render(ctx) {
    initDeliv(ctx.user);
    const { db } = ctx;
    const zonaOk = db.zones.camana.activa;
    return `${zonaOk ? "" : `<div class="banner bad">Por ahora RAPIDIN no está recibiendo pedidos en Camaná. Vuelve a intentarlo más tarde.</div>`}
    <form class="qa" data-form="crear" novalidate>
      <section class="qa-card qa-main">
        <h2 class="qa-title" id="qaTitle">¿Qué te traemos?</h2>
        <p class="qa-sub" id="qaSub"></p>
        <div class="seg2" role="radiogroup" aria-label="Dónde comprar">
          <label><input type="radio" name="modalidad" value="libre" data-change="mod" ${draft.modalidad === "libre" ? "checked" : ""}><span><b>Donde convenga</b><small>El repartidor elige dónde comprar</small></span></label>
          <label><input type="radio" name="modalidad" value="tienda" data-change="mod" ${draft.modalidad === "tienda" ? "checked" : ""}><span><b>En un local</b><small>Tú eliges el local</small></span></label>
        </div>
        <div id="tiendaBox" ${draft.modalidad === "tienda" ? "" : "hidden"}>
          <div id="shopFind">
            ${(() => { const cnt = {}; Object.values(ctx.db.establishments).filter(e => e.activo).forEach(e => (e.etiquetas || []).forEach(t => (cnt[t] = (cnt[t] || 0) + 1))); const items = ESPECIALIDADES.filter(([n]) => cnt[n]).map(([n, ic]) => [n, ic]); return items.length ? catBar(items, draft.shopCat || "", "shopCat", { all: "Todos", label: "Categorías de locales" }) : ""; })()}
            <input class="in sm" type="search" id="shopQ" value="${esc(draft.shopq || "")}" data-input="shopq" placeholder="Busca un local: pollería, chifa, farmacia…" aria-label="Buscar local">
          </div>
          <div class="shop-list" id="shopList" role="radiogroup" aria-label="Local">${ctx.live("shops", () => shopListHtml(ctx))}</div>
          <div id="otraBox" ${draft.tiendaId === "otra" ? "" : "hidden"}>
            <div class="two"><input class="in sm" id="nOtraN" value="${esc(draft.otra.nombre)}" data-input="otra" placeholder="Nombre del local" aria-label="Nombre del local">
            <input class="in sm" id="nOtraD" value="${esc(draft.otra.direccion)}" data-input="otra" placeholder="Dirección o referencia" aria-label="Dirección del local"></div>
            <button type="button" class="loc-chip" data-act="pickShop">${PIN} <span id="pickTxt">${draft.otra.pos ? "Local marcado · mover" : "Marcar el local en el mapa"}</span></button>
          </div>
        </div>
        <div id="descBox" class="desc-box">
          <label class="lbl" id="descLbl" for="nDesc" hidden>Tu pedido</label>
          <textarea class="in qa-text" id="nDesc" rows="3" data-input="desc" maxlength="500" placeholder="Ej.: 2 gaseosas de 3 L, una bolsa de hielo y vasos" aria-label="Qué necesitas">${esc(draft.descripcion)}</textarea>
          <div class="sug-row" id="sugRow" aria-label="Ideas rápidas">${SUGS.map(([t, v], i) => `<button type="button" class="sug" data-act="sug" data-i="${i}">${esc(t)}</button>`).join("")}</div>
        </div>
        <div id="itemsBox" class="items-box" hidden></div>
        <div class="f nota-f" id="notaBox" hidden><label for="nNota">Indicaciones para el repartidor <span class="opt">· opcional</span></label>
          <input class="in sm" id="nNota" maxlength="140" data-input="nota" value="${esc(draft.nota || "")}" placeholder="Ej.: Sin ensalada · Pedir boleta · Salsas aparte"></div>
      </section>
      ${deliveryBlock(ctx)}
      ${paymentBlock(ctx, null)}
      <p class="qa-foot">Si algo cambia en tu pedido, el repartidor te pide autorización. ¿Quieres precios fijos? Compra en el <a class="link" href="#cliente-market">Market</a>.</p>
      ${actionBar("Publicar pedido", !zonaOk)}
    </form>`;
  },
  mount(root, ctx) {
    currentPicker = mountDelivery(root, ctx, {
      shop: () => shopPos(ctx.db), shopLabel: () => (draft.tiendaId === "otra" ? draft.otra.nombre || "Local" : ctx.db.establishments[draft.tiendaId]?.nombre),
      picking: () => draft.pickMode, pickShop: p => { draft.otra.pos = p; setPick("entrega"); },
      changed: () => barRefresh(ctx),
    });
    barRefresh = c => {
      const el = $("#qaSum"); if (!el) return;
      if (usesCatalog(c.db)) {
        const lines = pedirLines(c.db), n = lines.reduce((x, l) => x + l.q, 0), sub = lines.reduce((x, l) => x + l.p.precio * l.q, 0);
        el.innerHTML = n ? `<b>${sol(sub)} <small>+ envío</small></b><span>${n} producto${n === 1 ? "" : "s"} · ${delivLabel(c)} · ${esc(SHORT[deliv.pago] || deliv.pago)}</span>` : `<b>Elige del catálogo</b><span>${esc(c.db.establishments[draft.tiendaId].nombre)} · ${delivLabel(c)}</span>`;
        return;
      }
      const t = draft.modalidad === "tienda" ? (draft.tiendaId === "otra" ? draft.otra.nombre || "Otro local" : c.db.establishments[draft.tiendaId]?.nombre || `<span class="warn-t">Elige el local</span>`) : "Donde convenga";
      el.innerHTML = `<b>Precio por ofertas</b><span>${t} · ${delivLabel(c)} · ${esc(SHORT[deliv.pago] || deliv.pago)}</span>`;
    };
    barRefresh(ctx);
    composer(ctx);
    if (!draft.descripcion && draft.modalidad === "libre") setTimeout(() => $("#nDesc")?.focus({ preventScroll: true }), 60);
    initHScroll(root);
  },
  changes: {
    ...delivChanges,
    mod(el, ctx) { draft.modalidad = el.value; $("#tiendaBox").hidden = el.value !== "tienda"; composer(ctx); requestAnimationFrame(() => initHScroll()); if (el.value !== "tienda") setPick("entrega"); currentPicker?.redraw(); barRefresh(ctx); },
  },
  inputs: { ...delivInputs, desc(el) { draft.descripcion = el.value; }, nota(el) { draft.nota = el.value; }, shopq(el, ctx) { draft.shopq = el.value; draft.shopAll = false; paintShops(ctx); }, otra(el, ctx) { draft.otra.nombre = $("#nOtraN").value; draft.otra.direccion = $("#nOtraD").value; barRefresh(ctx); } },
  actions: {
    ...delivActions,
    sug(b) { const t = $("#nDesc"), v = SUGS[+b.dataset.i][1]; t.value = t.value.trim() ? `${t.value.trim()}\n${v}` : v; draft.descripcion = t.value; t.focus(); const k = v.indexOf("  "); const pos = t.value.length - (k >= 0 ? v.length - k - 1 : 0); t.setSelectionRange(pos, pos); },
    shopAll(b, ctx) { draft.shopAll = true; paintShops(ctx); },
    shopCat(b, ctx) { draft.shopCat = b.dataset.c; draft.shopAll = false; b.closest(".hs-track").querySelectorAll(".cat-chip").forEach(x => x.setAttribute("aria-pressed", String(x === b))); paintShops(ctx); },
    shopChange(b, ctx) { draft.tiendaId = ""; paintShops(ctx); $("#otraBox").hidden = true; composer(ctx); requestAnimationFrame(() => initHScroll()); barRefresh(ctx); },
    shop(b, ctx) {
      const est = ctx.db.establishments[b.dataset.id];
      if (est && !storeOpen(est)) return toast(`${est.nombre} está cerrado ahora (${statusLabel(est)}). Podrás pedir dentro de su horario.`, "warn");
      draft.tiendaId = b.dataset.id;
      paintShops(ctx); composer(ctx);
      if (ctx.db.establishments[draft.tiendaId]?.tiendaVirtual) setTimeout(() => openCatalog(ctx), 120);
      $("#otraBox").hidden = draft.tiendaId !== "otra";
      if (draft.tiendaId === "otra") { if (!draft.otra.pos) setPick("tienda"); $("#nOtraN").focus(); } else setPick("entrega");
      currentPicker?.redraw(); barRefresh(ctx);
    },
    pickShop() { setPick(draft.pickMode === "tienda" ? "entrega" : "tienda"); },
    goStore(b, ctx) { ctx.go("#cliente-tienda", { store: b.dataset.id }); },
    catOpen(b, ctx) { openCatalog(ctx); },
    catClose(b, ctx) { closeCatalog(ctx); },
    catDone(b, ctx) { closeCatalog(ctx); paintShops(ctx); $("#itemsBox")?.scrollIntoView({ behavior: "smooth", block: "center" }); },
    csJump(b) { const s = document.getElementById(`cs-${b.dataset.s}`), body = $("#csBody"); if (s && body) body.scrollTo({ top: s.offsetTop - body.offsetTop - 8, behavior: "smooth" }); },
    add(b, ctx) {
      const pid = b.dataset.id, sid = b.dataset.s;
      const go = () => { if (cart.tiendaId !== sid) cart = { tiendaId: sid, items: {}, nota: "" }; setQty(pid, (cart.items[pid] || 0) + 1); refreshPedirCart(ctx); };
      if (cart.tiendaId && cart.tiendaId !== sid && cartCount()) {
        const other = ctx.db.establishments[cart.tiendaId]?.nombre || "otro local";
        return confirmModal("¿Empezar un pedido nuevo?", `Tenías productos de ${other}. Cada pedido es de un solo local.`, "Vaciar y agregar", go);
      }
      go();
    },
    inc(b, ctx) { setQty(b.dataset.id, (cart.items[b.dataset.id] || 0) + 1); refreshPedirCart(ctx); },
    dec(b, ctx) { setQty(b.dataset.id, (cart.items[b.dataset.id] || 0) - 1); refreshPedirCart(ctx); },
  },
  forms: {
    crear(f, ctx) {
      const err = $("#qaErr"); err.textContent = "";
      const db = ctx.db;
      if (draft.modalidad === "tienda" && !draft.tiendaId) { $("#tiendaBox").scrollIntoView({ behavior: "smooth", block: "center" }); return (err.textContent = "Elige el local donde compramos."); }
      if (usesCatalog(db)) {
        const lines = pedirLines(db);
        if (!lines.length) { openCatalog(ctx); return (err.textContent = "Elige al menos un producto del catálogo."); }
        if (api.storeManaged(db.establishments[draft.tiendaId])) {
          // Locales con panel: el pago de los productos va directo al local, en la pantalla de confirmación.
          cart.nota = draft.nota || ""; saveCart();
          return ctx.go("#cliente-checkout");
        }
        if (!validateDelivery(err)) return;
        const id = run(() => api.createOrder(ctx.uid, { modalidad: "catalogo", tiendaId: draft.tiendaId, items: lines.map(l => ({ productId: l.p.id, cantidad: l.q })), nota: draft.nota, entrega: { pos: deliv.pos, referencia: deliv.referencia.trim() }, pago: deliv.pago, saldoUsar: saldoPedido(ctx) }), "Pedido publicado. Ya estamos buscando repartidores.");
        if (!id) return;
        maybeSaveAddress(ctx);
        cart = { tiendaId: null, items: {}, nota: "" }; saveCart();
        Object.assign(draft, { nota: "", shopq: "", shopCat: "", shopAll: false, modalidad: "libre", descripcion: "", tiendaId: "", otra: { nombre: "", direccion: "", pos: null }, pickMode: "entrega" });
        return ctx.go("#cliente-pedido", { id });
      }
      if (draft.descripcion.trim().length < 6) { $("#nDesc").focus(); return (err.textContent = draft.modalidad === "tienda" ? "Escribe tu pedido." : "Cuéntanos qué necesitas con un poco más de detalle."); }
      let tienda = null;
      if (draft.modalidad === "tienda") {
        if (!draft.tiendaId) { $("#tiendaBox").scrollIntoView({ behavior: "smooth", block: "center" }); return (err.textContent = "Elige el local donde compramos."); }
        if (draft.tiendaId === "otra") {
          if (draft.otra.nombre.trim().length < 3 || draft.otra.direccion.trim().length < 4) { $("#nOtraN").focus(); return (err.textContent = "Escribe el nombre y la dirección del local."); }
          if (!draft.otra.pos) { setPick("tienda"); return (err.textContent = "Marca en el mapa dónde está el local."); }
          tienda = { id: null, nombre: draft.otra.nombre.trim(), direccion: draft.otra.direccion.trim(), pos: draft.otra.pos };
        } else { const e = db.establishments[draft.tiendaId]; tienda = { id: e.id, nombre: e.nombre, direccion: e.direccion, pos: e.pos }; }
      }
      if (!validateDelivery(err)) return;
      const id = run(() => api.createOrder(ctx.uid, { modalidad: draft.modalidad, descripcion: draft.descripcion, nota: draft.modalidad === "tienda" ? draft.nota : "", tienda, entrega: { pos: deliv.pos, referencia: deliv.referencia.trim() }, pago: deliv.pago, saldoUsar: saldoPedido(ctx) }), "Pedido publicado. Ya estamos buscando repartidores.");
      if (!id) return;
      maybeSaveAddress(ctx);
      Object.assign(draft, { nota: "", shopq: "", shopCat: "", shopAll: false, modalidad: "libre", descripcion: "", tiendaId: "", otra: { nombre: "", direccion: "", pos: null }, pickMode: "entrega" });
      ctx.go("#cliente-pedido", { id });
    },
  },
};
/** Ajusta los textos del formulario según dónde se compra: compra libre, local elegido u otro local. */
function composer(ctx) {
  const t = $("#qaTitle"); if (!t) return;
  const sel = ctx.db.establishments[draft.tiendaId], tienda = draft.modalidad === "tienda";
  const set = (title, sub, ph, { desc = true, sugs = false, nota = false, lbl = false, items = false } = {}) => {
    t.textContent = title; $("#qaSub").textContent = sub; $("#nDesc").placeholder = ph;
    $("#descBox").hidden = !desc; $("#sugRow").hidden = !sugs; $("#notaBox").hidden = !nota; $("#descLbl").hidden = !lbl;
    const ib = $("#itemsBox"); ib.hidden = !items; if (items) ib.innerHTML = itemsBoxHtml(ctx);
  };
  if (!tienda) set("¿Qué te traemos?", "Escríbelo como se lo dirías a alguien. Los repartidores te mandan su precio y tú eliges.", "Ej.: 2 gaseosas de 3 L, una bolsa de hielo y vasos", { sugs: true });
  else if (!draft.tiendaId) set("¿En qué local compramos?", "Elige el local y luego arma tu pedido.", "", { desc: false });
  else if (draft.tiendaId === "otra") set("Tu pedido en otro local", "Indica el local, márcalo en el mapa y escribe tu pedido.", "Ej.: 1 kg de pan y una torta de chocolate", { nota: true, lbl: true });
  else if (sel.tiendaVirtual) set(`Tu pedido en ${sel.nombre}`, "Elige tus productos del catálogo. Pagas el precio del local y los repartidores te ofertan solo el envío.", "", { desc: false, nota: true, items: true });
  else set(`Tu pedido en ${sel.nombre}`, "Escribe tu pedido y los repartidores te ofertan.", "Ej.: 1/4 de pollo con papas y una gaseosa de 1 L", { nota: true, lbl: true });
}
/** Local con catálogo elegido en «Pedir»: lo que marcó en el catálogo. */
const usesCatalog = db => draft.modalidad === "tienda" && db.establishments[draft.tiendaId]?.tiendaVirtual;
const pedirLines = db => (cart.tiendaId === draft.tiendaId ? cartLines(db) : []);
function itemsBoxHtml(ctx) {
  const db = ctx.db, lines = pedirLines(db);
  if (!lines.length) return `<div class="ib-empty"><b>Aún no eliges productos</b><span>Abre el catálogo y toca + en lo que quieras pedir.</span><button type="button" class="btn small" data-act="catOpen">Abrir catálogo</button></div>`;
  const sub = lines.reduce((s, l) => s + l.p.precio * l.q, 0);
  return `<div class="ib-head"><span class="lbl">Tu pedido · ${lines.reduce((s, l) => s + l.q, 0)} producto${lines.length === 1 && lines[0].q === 1 ? "" : "s"}</span><button type="button" class="link" data-act="catOpen">Agregar o cambiar</button></div>
    <ul class="items editable">${lines.map(l => `<li><span class="it-name">${esc(l.p.nombre)}<small>${sol(l.p.precio)} c/u</small></span>
      <div class="stepper sm"><button type="button" data-act="dec" data-id="${l.p.id}" aria-label="Quitar uno de ${esc(l.p.nombre)}">−</button><b>${l.q}</b><button type="button" data-act="inc" data-id="${l.p.id}" aria-label="Agregar uno de ${esc(l.p.nombre)}">+</button></div><b>${sol(l.p.precio * l.q)}</b></li>`).join("")}</ul>
    <div class="items-total"><span>Subtotal (precio del local)</span><b>${sol(sub)}</b></div>`;
}

/* ---------- Catálogo flotante (computador) o a pantalla completa (celular) ---------- */
function catalogSections(db, e, prods) {
  const open = storeOpen(e), secciones = [...new Set(prods.map(p => p.seccion))];
  return { secciones, html: secciones.map((s, i) => `<div class="cs-sec" id="cs-${i}"><h3>${esc(s)}</h3><div class="prod-list">${prods.filter(p => p.seccion === s).map(p => `
    <article class="prod${p.disponible ? "" : " off"}">${productThumb(p, e.categoria)}
      <div class="pr-main"><b>${esc(p.nombre)}</b>${p.descripcion ? `<span>${esc(p.descripcion)}</span>` : ""}<strong>${sol(p.precio)}</strong></div>
      <div class="pr-ctl" data-ctl="${p.id}">${ctlHtml(p, open && p.disponible, e.id)}</div>
    </article>`).join("")}</div></div>`).join("") };
}
function openCatalog(ctx) {
  const db = ctx.db, e = db.establishments[draft.tiendaId]; if (!e) return;
  closeCatalog();
  const prods = Object.values(db.products).filter(p => p.tiendaId === e.id).sort((a, b) => a.orden - b.orden);
  const { secciones, html } = catalogSections(db, e, prods), open = storeOpen(e);
  const el = document.createElement("div");
  el.className = "cat-sheet"; el.id = "catSheet";
  el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "csT");
  el.innerHTML = `<div class="cs-scrim" data-act="catClose"></div><div class="cs-panel">
    <div class="cs-head">${storeLogo(e, "lg")}<div class="cs-t"><b id="csT">${esc(e.nombre)}</b><small class="${open ? "pos" : "warn-t"}">${esc(statusLabel(e))}${open ? "" : ` · ${esc(hoursLabel(e))}`}</small></div>
      <button type="button" class="cs-x" data-act="catClose" aria-label="Cerrar catálogo"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    ${open ? "" : `<p class="cs-closed">Ahora está cerrado. Puedes ver la carta, pero solo podrás pedir dentro de su horario.</p>`}
    ${secciones.length > 1 ? `<div class="hs cs-nav" role="navigation" aria-label="Secciones">
      <button type="button" class="hs-arrow prev" data-hs-dir="-1" aria-label="Secciones anteriores" tabindex="-1"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
      <div class="hs-track">${secciones.map((s, i) => `<button type="button" data-act="csJump" data-s="${i}">${esc(s)}</button>`).join("")}</div>
      <button type="button" class="hs-arrow next" data-hs-dir="1" aria-label="Más secciones" tabindex="-1"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></div>` : ""}
    <div class="cs-body" id="csBody">${html || `<p class="muted" style="padding:20px">Este local todavía no publicó productos.</p>`}</div>
    <div class="cs-foot" id="csFoot">${catFootHtml(ctx)}</div></div>`;
  $("#app").appendChild(el);
  document.body.classList.add("sheet-on");
  requestAnimationFrame(() => { initHScroll(el); el.querySelector(".add-btn:not(:disabled), .cs-x")?.focus({ preventScroll: true }); });
}
function closeCatalog(ctx) {
  const el = $("#catSheet"); if (!el) return;
  el.remove(); document.body.classList.remove("sheet-on");
  if (ctx) { composer(ctx); barRefresh?.(ctx); }
}
function catFootHtml(ctx) {
  const lines = pedirLines(ctx.db), n = lines.reduce((s, l) => s + l.q, 0), sub = lines.reduce((s, l) => s + l.p.precio * l.q, 0);
  return `<div class="cs-sum">${n ? `<b>${sol(sub)}</b><span>${n} producto${n === 1 ? "" : "s"} · precio del local</span>` : `<b>Tu pedido está vacío</b><span>Toca + para agregar</span>`}</div>
    <button type="button" class="btn" data-act="catDone" ${n ? "" : "disabled"}>${n ? "Listo" : "Agrega productos"}</button>`;
}
function refreshPedirCart(ctx) {
  const db = ctx.db, e = db.establishments[draft.tiendaId];
  $$("#catSheet [data-ctl]").forEach(el => { const p = db.products[el.dataset.ctl]; if (p && e) el.innerHTML = ctlHtml(p, storeOpen(e) && p.disponible, e.id); });
  const f = $("#csFoot"); if (f) f.innerHTML = catFootHtml(ctx);
  const ib = $("#itemsBox"); if (ib && !ib.hidden) ib.innerHTML = itemsBoxHtml(ctx);
  barRefresh?.(ctx);
}
document.addEventListener("keydown", e => { if (e.key === "Escape" && $("#catSheet")) $("#catSheet .cs-x")?.click(); });

/** Redibuja la lista de locales (también se actualiza sola cuando un local abre o cierra). */
function paintShops(ctx) { const el = $("#shopList [data-live=shops]") || $("#shopList"); if (!el) return; const h = shopListHtml(ctx); el.innerHTML = h; el._html = h; }
/** Lista vertical de locales para «En un local»: abiertos y mejor calificados primero, con buscador. */
function shopListHtml(ctx) {
  const db = ctx.db, q = norm((draft.shopq || "").trim());
  let list = Object.values(db.establishments).filter(e => e.activo && (!draft.shopCat || (e.etiquetas || []).includes(draft.shopCat)));
  if (q) list = list.filter(e => norm(`${e.nombre} ${e.categoria} ${(e.etiquetas || []).join(" ")} ${e.descripcion || ""}`).includes(q));
  list.sort((a, b) => (b.id === draft.tiendaId) - (a.id === draft.tiendaId) || storeOpen(b) - storeOpen(a) || (b.rating || 0) - (a.rating || 0));
  const max = draft.shopAll || q ? 99 : 5, more = list.length - max;
  const row = e => { const o = storeOpen(e), sel = draft.tiendaId === e.id;
    return `<button type="button" class="shop-row${sel ? " sel" : ""}${o ? "" : " off"}" data-act="shop" data-id="${e.id}" role="radio" aria-checked="${sel}"${o ? "" : ` disabled aria-disabled="true" title="Cerrado ahora: podrás elegirlo dentro de su horario"`}>
      ${storeLogo(e)}<span class="sr-main"><span class="sr-top"><b>${esc(e.nombre)}</b>${ratingTag(e)}</span><small class="${o ? "pos" : "sr-closed"}">${esc(statusLabel(e))}</small>${e.tiendaVirtual ? `<small>Tiene catálogo</small>` : ""}</span>${o ? `<span class="sr-radio" aria-hidden="true"></span>` : `<span class="sr-badge-off">Cerrado</span>`}</button>`; };
  // Un local cerrado no se puede elegir: si estaba elegido y cerró, se vuelve a la lista.
  if (db.establishments[draft.tiendaId] && !storeOpen(db.establishments[draft.tiendaId])) draft.tiendaId = "";
  const sel = db.establishments[draft.tiendaId];
  const find = $("#shopFind"); if (find) find.hidden = !!sel;
  if (sel) {
    const o = storeOpen(sel);
    return `<div class="sel-store">
      <div class="ss-top">${storeLogo(sel, "lg")}<div class="ss-t"><span class="sr-top"><b>${esc(sel.nombre)}</b>${ratingTag(sel)}</span><small class="${o ? "pos" : "warn-t"}">${esc(statusLabel(sel))}${o ? "" : ` · ${esc(hoursLabel(sel))}`}</small></div>
        <button type="button" class="link ss-change" data-act="shopChange">Cambiar</button></div>
      ${sel.tiendaVirtual ? `<button type="button" class="btn ss-cat" data-act="catOpen"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14l-1.2 12H6.2L5 7Z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg><span><b>${cart.tiendaId === sel.id && cartCount() ? "Agregar más productos" : "Ver catálogo y elegir"}</b><small>Precios del local · los repartidores ofertan solo el envío</small></span><svg class="ic arr" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>` : ""}
    </div>`;
  }
  return `${list.slice(0, max).map(row).join("") || `<p class="muted" style="padding:8px 4px">No encontramos «${esc(draft.shopq)}». Usa «Otro local» y escribe cuál.</p>`}
    ${more > 0 ? `<button type="button" class="link shop-more" data-act="shopAll">Ver ${more} local${more > 1 ? "es" : ""} más</button>` : ""}
    <button type="button" class="shop-row add${draft.tiendaId === "otra" ? " sel" : ""}" data-act="shop" data-id="otra" role="radio" aria-checked="${draft.tiendaId === "otra"}"><span class="cat-badge plus">+</span><span class="sr-main"><b>Otro local</b><small>No está en la lista: escribe cuál y márcalo en el mapa</small></span><span class="sr-radio" aria-hidden="true"></span></button>
`;
}
function shopPos(db) {
  if (draft.modalidad !== "tienda") return null;
  if (draft.tiendaId === "otra") return draft.otra.pos;
  return db.establishments[draft.tiendaId]?.pos || null;
}
function setPick(mode) {
  draft.pickMode = mode;
  const t = $("#pickTxt"); if (t) t.textContent = mode === "tienda" ? "Toca el mapa donde está el local" : draft.otra.pos ? "Local marcado · mover" : "Marcar el local en el mapa";
  $("[data-act=pickShop]")?.setAttribute("aria-pressed", String(mode === "tienda"));
  if (mode === "tienda") { showMapBox(true); $("#dlBox")?.scrollIntoView({ behavior: "smooth", block: "center" }); }
  else if (deliv.addrId) showMapBox(false);
  setHint(); currentPicker?.redraw();
}

const pedidos = {
  title: "Mis pedidos",
  render(ctx) {
    const tab = ctx.state.tab || "curso";
    return `<div class="toolbar">
      <div class="seg-sm" role="tablist">
        <button type="button" role="tab" data-act="tab" data-tab="curso" aria-selected="${tab === "curso"}">En curso</button>
        <button type="button" role="tab" data-act="tab" data-tab="historial" aria-selected="${tab === "historial"}">Historial</button>
      </div>
      <div class="row-btns"><a class="btn small ghost-dark" href="#cliente-nuevo">Pedido libre</a><a class="btn small" href="#cliente-market">Ir al Market</a></div></div>
      ${ctx.live("lista", () => list(ctx, tab))}`;
  },
  actions: { tab(b, ctx) { ctx.state.tab = b.dataset.tab; ctx.rerender(); }, open(b, ctx) { ctx.go("#cliente-pedido", { id: b.dataset.id }); } },
};
function list(ctx, tab) {
  const db = ctx.db, all = mine(db, ctx.uid).filter(o => (tab === "curso" ? isOpen(o) : !isOpen(o)));
  if (!all.length) return tab === "curso" ? empty("No tienes pedidos en curso", "Compra en el Market o haz un pedido libre y recibe ofertas de repartidores de Camaná.", `<a class="btn small" href="#cliente-market">Ir al Market</a>`) : empty("Aún no tienes historial", "Aquí verás tus pedidos entregados y cancelados.");
  return `<div class="cards">${all.map(o => {
    const act = Object.values(o.offers).filter(x => x.estado === "activa").length;
    return `<button type="button" class="order-card" data-act="open" data-id="${o.id}">
      <div class="oc-top"><b>${o.codigo}</b>${chip(o.estado)}</div>
      <p class="oc-desc">${esc(o.descripcion)}</p>
      <div class="oc-meta"><span>${esc(api.MODALIDAD[o.modalidad])}${o.tienda ? ` · ${esc(o.tienda.nombre)}` : ""}</span><span>${ago(o.creado)}</span></div>
      <div class="oc-foot">${o.precioTotal != null ? `<b>${sol(o.precioTotal)}</b>` : act ? `<b class="accent">${act} ${act === 1 ? "oferta" : "ofertas"} para elegir</b>` : `<span class="muted">Esperando ofertas…</span>`}<span class="muted">${esc(o.pago)}</span></div>
    </button>`;
  }).join("")}</div>`;
}

/* ---------- Detalle del pedido ---------- */
const CHAT_C = chatHandlers("cliente");
const pedido = {
  title: "Detalle del pedido", parent: "pedidos",
  render(ctx) {
    const o = ctx.db.orders[ctx.state.id];
    if (!o || o.clienteId !== ctx.uid) return empty("No encontramos este pedido", "Vuelve a tu lista de pedidos.", `<a class="btn small" href="#cliente-pedidos">Mis pedidos</a>`);
    return `<a class="back" href="#cliente-pedidos">← Mis pedidos</a>${ctx.live("det", () => detail(ctx))}${chatShell(ctx, "cliente")}`;
  },
  afterLive: CHAT_C.afterLive,
  forms: CHAT_C.forms,
  actions: {
    ...CHAT_C.actions,
    copy(b) { navigator.clipboard?.writeText(b.dataset.n).then(() => toast("Número copiado. Pégalo en tu app de pago."), () => toast(b.dataset.n)); },
    sort(b, ctx) { ctx.state.sort = b.dataset.sort; ctx.rerender(); },
    accept(b, ctx) {
      const o = ctx.db.orders[ctx.state.id], of = o.offers[b.dataset.id], u = ctx.db.users[of.courierId];
      const disp = saldoDe(ctx), billetera = ctx.db.config.saldoClienteHabilitado && o.pago !== "Saldo RAPIDIN" && !o.gestionado && disp > 0;
      const inicial = Math.min(o.saldoUsar || 0, disp, of.total);
      const texto = usar => o.pago === "Saldo RAPIDIN" ? `Retendremos ${sol(of.total)} de tu saldo y se descontarán al confirmar la entrega.`
        : `${usar ? `Usas ${sol(usar)} de tu saldo. ` : ""}${of.total - usar <= 0 ? "No tienes que pagar nada al repartidor." : o.pago === "Efectivo" ? `Pagarás ${sol(of.total - usar)} en efectivo al recibir.` : `Pagarás ${sol(of.total - usar)} por ${o.pago} a ${firstName(u.nombre)}.`}`;
      modal("Aprobar tarifa", `
        ${courierMini(ctx.db, of.courierId)}
        <dl class="kv" style="margin-top:14px">
          <div><dt>Recoge en</dt><dd>${o.tienda ? `${esc(o.tienda.nombre)}<small>${esc(o.tienda.direccion || "")}</small>` : "Donde convenga comprar"}</dd></div>
          <div><dt>Entrega en</dt><dd>${esc(o.entrega.referencia || "El punto marcado en el mapa")}</dd></div>
          ${of.costoProductos ? `<div><dt>${o.modalidad === "catalogo" ? "Productos (precio del local)" : "Productos (estimado)"}</dt><dd>${sol(of.costoProductos)}</dd></div>` : ""}
          <div><dt>Tarifa de envío</dt><dd><b>${sol(of.tarifa)}</b></dd></div>
          <div><dt>Precio total</dt><dd><b>${sol(of.total)}</b></dd></div>
          <div><dt>Tiempo estimado</dt><dd>${of.tiempo} min</dd></div>
          <div><dt>Pago</dt><dd>${esc(o.pago)}</dd></div>
        </dl>
        ${billetera ? `<div class="f"><label for="acS">Usar saldo de mi billetera (S/) <span class="opt">· tienes ${sol(disp)}</span></label>
          <div class="wallet-row"><input class="in" id="acS" inputmode="decimal" value="${inicial ? inicial.toFixed(2) : ""}" placeholder="0.00"><button class="btn small ghost-dark" type="button" data-mact="all">Usar todo</button></div></div>` : ""}
        <p class="m-text" id="acTxt">${esc(texto(inicial))}</p>
        <p class="hint-s">Al aprobar, las demás ofertas se cierran.</p>
        <div class="m-actions"><button class="btn ghost-dark" type="button" data-mact="no">Rechazar tarifa</button><button class="btn teal" type="button" data-mact="ok">Aprobar y asignar</button></div>`,
        {
          input: (el, body) => { if (el.id === "acS") $("#acTxt", body).textContent = texto(Math.min(Math.max(0, num(el.value) || 0), of.total)); },
          all: (x, body) => { const v = Math.min(disp, of.total); $("#acS", body).value = v.toFixed(2); $("#acTxt", body).textContent = texto(v); },
          no: async () => { if (await run(() => api.rejectOffer(ctx.uid, o.id, of.id), "Rechazaste la tarifa. Seguimos buscando.")) closeModal(); },
          ok: async () => {
            const saldo = billetera ? num($("#acS").value || "0") : undefined;
            if (await run(() => api.acceptOffer(ctx.uid, o.id, of.id, { saldo }), `Aprobaste la tarifa de ${firstName(u.nombre)}.`)) closeModal();
          },
        });
    },
    verOrden(b, ctx) { const o = ctx.db.orders[ctx.state.id]; modal(`Tu orden ${o.codigo}`, `${itemsList(o)}<div style="margin-top:12px">${orderSummaryRows(o)}</div><div class="m-actions"><button class="btn" type="button" data-mclose>Cerrar</button></div>`); },
    reject(b, ctx) { run(() => api.rejectOffer(ctx.uid, ctx.state.id, b.dataset.id), "Rechazaste la tarifa. Seguimos buscando."); },
    reopen(b, ctx) { confirmModal("Pedir ofertas nuevas", "Se anula la tarifa que habías aprobado y los repartidores vuelven a proponer precio. Tendrás que aprobar una nueva.", "Pedir ofertas", () => run(() => api.reopenForOffers(ctx.uid, ctx.state.id), "Publicamos tu pedido otra vez.")); },
    refund(b, ctx) { run(() => api.confirmRefund(ctx.uid, b.dataset.order, b.dataset.id), "Devolución registrada."); },
    paid(b, ctx) { run(() => api.markOrderPaid(ctx.uid, ctx.state.id), "Listo. Avisamos al repartidor para que confirme tu pago."); },
    cancel(b, ctx) {
      const o = ctx.db.orders[ctx.state.id];
      modal("Cancelar pedido", `<form data-mform="c" novalidate>
        <p class="m-text">${o.estado === "esperando_local" ? `Avisaremos a ${esc(o.tienda.nombre)} para que no lo prepare. Si ya le pagaste, el local te devuelve el dinero por el mismo medio.` : o.courierId ? "El repartidor ya fue asignado. Le avisaremos que cancelaste." : "Se cerrarán las ofertas recibidas."}${o.retencion ? " Liberaremos el monto retenido de tu saldo." : ""}</p>
        <div class="f"><label for="cMot">Motivo</label><select class="in" id="cMot" name="m"><option>Ya no lo necesito</option><option>Las ofertas son muy altas</option><option>Demora demasiado</option><option>Me equivoqué en los datos</option><option>Otro motivo</option></select></div>
        <div class="m-actions"><button class="btn ghost-dark" type="button" data-mclose>Volver</button><button class="btn danger" type="submit">Cancelar pedido</button></div></form>`,
        { c: async f => { if (await run(() => api.cancelOrder(ctx.uid, o.id, f.m.value), "Pedido cancelado.")) closeModal(); } });
    },
    async recv(b, ctx) { if (await run(() => api.confirmDelivery(ctx.uid, ctx.state.id, true), "¡Gracias! Pedido cerrado.")) setTimeout(() => $("[data-act=rate]")?.click(), 400); },
    notRecv(b, ctx) {
      modal("¿No recibiste tu pedido?", `<form data-mform="nr" novalidate><p class="m-text">Avisaremos al repartidor y un administrador revisará el caso. También puedes escribirle por el chat.</p>
        <div class="f"><label for="nrT">¿Qué pasó? <span class="opt">· opcional</span></label><textarea class="in" id="nrT" name="t" rows="2" maxlength="200" placeholder="Ej.: Nadie tocó la puerta, estoy en casa."></textarea></div>
        <div class="m-actions"><button class="btn ghost-dark" type="button" data-mclose>Volver</button><button class="btn danger" type="submit">No lo recibí</button></div></form>`,
        { nr: async f => { if (await run(() => api.confirmDelivery(ctx.uid, ctx.state.id, false, f.t.value), "Lo revisaremos y te escribiremos.")) closeModal(); } });
    },
    rate(b, ctx) {
      const o = ctx.db.orders[ctx.state.id], local = o.tienda?.id && ctx.db.establishments[o.tienda.id];
      const stars5 = (n, id) => `<div class="rate" role="radiogroup" aria-label="Calificación">${[1, 2, 3, 4, 5].map(k => `<input type="radio" name="${n}" id="${id}${k}" value="${k}" ${k === 5 ? "checked" : ""}><label for="${id}${k}" title="${k} estrellas">★</label>`).join("")}</div>`;
      modal("Califica tu pedido", `<form data-mform="r" novalidate>
        ${!o.calificacion ? `<div class="rate-block"><div class="person sm">${avatar(o.courierId, ctx.db.users[o.courierId].nombre)}<div><b>${esc(firstName(ctx.db.users[o.courierId].nombre))}</b><span>Repartidor</span></div></div>${stars5("s", "s")}</div>` : ""}
        ${local && !o.calificacionLocal ? `<div class="rate-block"><div class="person sm">${storeLogo(local)}<div><b>${esc(local.nombre)}</b><span>Local</span></div></div>${stars5("l", "l")}</div>` : ""}
        <div class="f"><label for="rCom">Comentario <span class="opt">· opcional${local ? ", se publica en el local" : ""}</span></label><textarea class="in" id="rCom" name="c" rows="2" maxlength="200" placeholder="¿Qué tal estuvo?"></textarea></div>
        <div class="m-actions"><button class="btn ghost-dark" type="button" data-mclose>Después</button><button class="btn" type="submit">Enviar</button></div></form>`,
        { r: f => {
          let okAll = true;
          if (f.s) okAll = !!run(() => api.rateCourier(ctx.uid, o.id, +f.querySelector("input[name=s]:checked").value, f.c.value));
          if (okAll && f.querySelector("input[name=l]")) okAll = !!run(() => api.rateStore(ctx.uid, o.id, +f.querySelector("input[name=l]:checked").value, f.c.value));
          if (okAll) { toast("¡Gracias por calificar!"); closeModal(); }
        } });
    },
    report(b, ctx) { reportModal(ctx, ctx.state.id); },
    change(b, ctx) { run(() => api.approveOrderChange(ctx.uid, ctx.state.id, b.dataset.id, b.dataset.ok === "1"), b.dataset.ok === "1" ? "Cambio aprobado." : "Cambio rechazado."); },
  },
};
export function reportModal(ctx, orderId) {
  const o = ctx.db.orders[orderId], rol = o?.clienteId === ctx.uid ? "cliente" : "repartidor";
  const quien = rol === "cliente" ? (o?.courierId ? "al repartidor" : "el pedido") : "al cliente";
  modal(rol === "cliente" ? "Reportar un problema" : "Reportar al cliente", `<form data-mform="rep" novalidate>
    <p class="m-text">Tu reporte ${rol === "cliente" ? "" : "sobre el cliente "}llega al equipo de RAPIDIN. Revisamos el caso, contactamos a ambas partes y, si corresponde, bloqueamos la cuenta. Te respondemos por notificación.</p>
    <span class="lbl">¿Qué pasó con ${quien}?</span>
    <div class="pick-chips" role="radiogroup" aria-label="Motivo">${api.MOTIVOS_REPORTE[rol].map((m, i) => `<label class="pchip-r"><input type="radio" name="m" value="${esc(m)}" ${i === 0 ? "checked" : ""}><span class="pchip">${esc(m)}</span></label>`).join("")}</div>
    <div class="f"><label for="repT">Cuéntanos el detalle</label><textarea class="in" id="repT" name="t" rows="4" maxlength="500" placeholder="${rol === "cliente" ? "Ej.: El pedido llegó incompleto, faltó la gaseosa." : "Ej.: Llegué a la dirección, llamé 3 veces y no contestó."}"></textarea></div>
    <p class="err" id="repErr" role="alert"></p>
    <div class="m-actions"><button class="btn ghost-dark" type="button" data-mclose>Volver</button><button class="btn" type="submit">Enviar reporte</button></div></form>`,
    { rep: f => { if (run(() => api.reportProblem(ctx.uid, orderId, f.t.value, f.m.value), "Reporte enviado. Lo revisaremos pronto.")) closeModal(); } });
}

function detail(ctx) {
  const db = ctx.db, o = db.orders[ctx.state.id];
  if (!o) return "";
  const offers = Object.values(o.offers).filter(x => x.estado === "activa");
  const sort = ctx.state.sort || "total";
  offers.sort((a, b) => sort === "rating" ? (db.couriers[b.courierId]?.rating || 0) - (db.couriers[a.courierId]?.rating || 0) : a[sort] - b[sort]);
  const canCancel = api.canClientCancel(o);
  const store = o.gestionado ? db.establishments[o.tiendaId] : null;
  const pendingChange = o.cambios.find(c => c.estado === "pendiente");
  const cour = o.courierId ? db.couriers[o.courierId] : null, cu = o.courierId ? db.users[o.courierId] : null;

  let main = "";
  const confirmBox = o.estado === "por_confirmar" ? `<section class="card confirm-card">
      <div class="cc-ic" aria-hidden="true">📦</div>
      <div><h2>¿Recibiste tu pedido?</h2><p>${esc(firstName(cu.nombre))} lo marcó como entregado ${ago(o.entregaMarcada)}. Confírmalo para cerrar el pedido.</p></div>
      <div class="cc-btns"><button class="btn ghost-dark" type="button" data-act="notRecv">No lo recibí</button><button class="btn teal" type="button" data-act="recv">Sí, lo recibí</button></div>
      <small class="muted">Si no respondes en ${db.config.autoConfirmarMin || 30} minutos, lo damos por recibido.</small></section>`
    : o.estado === "en_revision" && o.entregaMarcada ? `<div class="banner warn">Estamos revisando la entrega de este pedido. Te escribiremos pronto; mientras, puedes hablar con ${esc(firstName(cu.nombre))} por el chat.</div>` : "";
  if (o.estado === "esperando_local") {
    main = `<section class="card">
      <div class="wait-local"><span class="radar"></span><div><h2 class="card-t">Esperando a ${esc(o.tienda.nombre)}</h2>
      <p class="muted">Avisaste que pagaste <b>${sol(o.pagoLocal.monto)}</b> por ${esc(o.pagoLocal.metodo)}. El local está revisando tu pago. Cuando lo confirme, empieza a preparar tu pedido${o.recojo ? " y te avisamos para que pases a recogerlo." : " y buscamos repartidor."}</p>
      <p class="hint-s">Puedes cancelar mientras el local no acepte. Si ya pagaste y cancelas, el local te devuelve el dinero por el mismo medio.</p>
      ${store?.telefono ? contactButtons({ tel: store.telefono, wa: store.telefono, nombre: o.tienda.nombre }) : ""}</div></div>
    </section>`;
  } else if (api.OPEN_STATES.includes(o.estado)) {
    main = `${o.gestionado ? `<div class="banner ok"><b>${esc(o.tienda.nombre)} confirmó tu pago</b> y ${o.listoLocal ? "tu pedido ya está listo" : "está preparando tu pedido"}. Ahora elige al repartidor que te lo lleve.</div>` : ""}<section class="card">
      <div class="card-head"><h2 class="card-t">${offers.length ? `${offers.length} ${offers.length === 1 ? "oferta recibida" : "ofertas recibidas"}` : "Buscando repartidores…"}</h2>
      ${offers.length > 1 ? `<div class="seg-sm" role="group" aria-label="Ordenar ofertas">
        <button type="button" data-act="sort" data-sort="total" aria-pressed="${sort === "total"}">Menor precio</button>
        <button type="button" data-act="sort" data-sort="tiempo" aria-pressed="${sort === "tiempo"}">Más rápido</button>
        <button type="button" data-act="sort" data-sort="rating" aria-pressed="${sort === "rating"}">Mejor calificado</button></div>` : ""}</div>
      ${offers.length ? `<div class="offers">${offers.map(of => {
        const c = db.couriers[of.courierId], u = db.users[of.courierId];
        return `<article class="offer-row">
          ${avatar(of.courierId, u.nombre)}
          <div class="or-main"><b>${esc(u.nombre.split(" ").slice(0, 2).join(" "))}</b>
            <span class="meta">${stars(c.rating, c.ratingCount)} · ${c.completados} pedidos · ${of.tiempo} min</span>
            ${of.mensaje ? `<span class="msg">«${esc(of.mensaje)}»</span>` : ""}</div>
          <div class="or-side"><b class="price">${sol(of.total)}</b>
            <span class="meta">${o.gestionado ? "Solo envío · productos ya pagados" : o.modalidad === "catalogo" ? `Local ${sol(of.costoProductos)} + envío <b>${sol(of.tarifa)}</b>` : of.costoProductos ? `Productos ${sol(of.costoProductos)} + envío ${sol(of.tarifa)}` : `Envío ${sol(of.tarifa)}`}</span>
            <span class="meta">Vence en ${left(of.vence)}</span>
            <div class="row-btns"><button class="link danger-t" type="button" data-act="reject" data-id="${of.id}">Rechazar</button><button class="btn small teal" type="button" data-act="accept" data-id="${of.id}">Ver y aprobar</button></div></div>
        </article>`;
      }).join("")}</div>` : `<div class="searching"><span class="radar"></span><div><b>Tu solicitud está publicada</b><p class="muted">Avisamos a los repartidores disponibles en Camaná. Las ofertas aparecerán aquí.</p></div></div>`}
    </section>`;
  } else if (o.recojo) {
    main = `<section class="card"><h2 class="card-t">Recojo en el local</h2>
      <div class="paybox"><small>Productos pagados a ${esc(o.tienda.nombre)}</small><b>${sol(o.pagoLocal.monto)} por ${esc(o.pagoLocal.metodo)}</b><small>${o.estado === "listo_recojo" ? "Muestra tu nombre o el código " + esc(o.codigo) + " al recoger." : o.estado === "entregado" ? "Pedido entregado. ¡Gracias!" : "Sin costo de envío. Te avisamos cuando esté listo."}</small></div>
      ${store?.telefono ? contactButtons({ tel: store.telefono, wa: store.telefono, nombre: o.tienda.nombre }) : ""}</section>`;
  } else if (o.estado === "buscando_reemplazo") {
    main = `<section class="card">
      <div class="searching"><span class="radar"></span><div><b>Buscando otro repartidor</b><p class="muted">Tu repartidor no puede continuar. Mantenemos la tarifa que aprobaste (envío ${sol(o.reemplazo?.tarifa)}, total ${sol(o.precioTotal)}) y no pagas dos veces.</p></div></div>
      ${payBreakdown(o)}
      <button class="link" type="button" data-act="reopen">¿Demora demasiado? Pedir ofertas nuevas</button>
    </section>`;
  } else if (o.courierId && o.estado !== "cancelado") {
    const cuentas = (cour?.cuentasCobro || []).filter(c => c.tipo === o.pago && c.verificada);
    let pago = "";
    const resto = api.porCobrar(o), falta = api.faltaPagar(o);
    if (o.pago !== "Saldo RAPIDIN" && !resto) pago = `<div class="paybox"><small>Saldo RAPIDIN</small><b>Tu saldo cubre todo el pedido</b><small>No le pagues nada más al repartidor.</small></div>`;
    else if (api.METODOS_DIRECTOS.includes(o.pago)) {
      pago = `<div class="paybox">
        <small>Datos de cobro · visibles solo para ti y solo en este pedido</small>
        ${cuentas.length ? cuentas.map(c => `<div class="pb-acc">${payLogo(c.tipo)}<div><b>${esc(c.tipo)}: ${fmtPhone(c.numero)}</b><small>Titular: ${esc(c.titular)}</small></div><button class="btn small ghost-dark" type="button" data-act="copy" data-n="${esc(c.numero)}">Copiar</button></div>`).join("") : `<b>El repartidor no tiene ${esc(o.pago)} verificado. Escríbele por el chat para coordinar.</b>`}
        <div class="pb-row">${payChip(o.estadoPago)}<b class="pb-total">${sol(falta || resto)}</b></div>
        ${["pendiente", "en_revision"].includes(o.estadoPago) && o.estado !== "entregado" && falta ? `<button class="btn paid-btn" type="button" data-act="paid">Ya pagué ${sol(falta)}</button><small>Envía el monto por ${esc(o.pago)} y toca «Ya pagué». Sin captura ni código: ${esc(firstName(cu.nombre))} lo confirma.</small>` : ""}
        ${o.estadoPago === "marcado" ? `<small class="pos">Avisaste que pagaste. Esperando que ${esc(firstName(cu.nombre))} lo confirme.</small>` : ""}
        ${o.estadoPago === "en_revision" ? `<small>${esc(firstName(cu.nombre))} aún no ve tu pago. Revísalo y vuelve a tocar «Ya pagué», o escríbele por el chat.</small>` : ""}
      </div>`;
    } else if (o.pago === "Efectivo") pago = `<div class="paybox"><small>Pago en efectivo</small><b>${falta ? `Paga ${sol(falta)} al recibir` : `Pagaste ${sol(resto)} en efectivo`}</b><div class="pb-row">${payChip(o.estadoPago)}</div></div>`;
    else pago = `<div class="paybox"><small>Saldo RAPIDIN</small><b>${o.estadoPago === "confirmado" ? `${sol(o.precioTotal)} pagados con tu saldo` : `${sol(o.retencion || o.precioTotal)} retenidos de tu saldo`}</b><small>${o.estadoPago === "confirmado" ? "Pago completado." : "Se descuentan al confirmarse la entrega."}</small></div>`;
    pago += payBreakdown(o);
    main = `${o.gestionado && o.estado !== "entregado" ? `<div class="banner ok">Productos pagados a ${esc(o.tienda.nombre)} (${sol(o.pagoLocal.monto)} por ${esc(o.pagoLocal.metodo)}). ${o.listoLocal ? "El local ya tiene listo tu pedido." : "El local está preparando tu pedido."} Al repartidor solo le pagas el envío.</div>` : ""}<section class="card">
      <h2 class="card-t">Tu repartidor</h2>
      ${courierMini(db, o.courierId)}
      ${api.chatOpen(o) ? contactButtons({ tel: o.estado !== "entregado" && cu.telefono, wa: o.estado !== "entregado" && cu.whatsapp, chat: true, nombre: firstName(cu.nombre) }) : ""}
      ${pendingChange ? `<div class="change-box"><b>${esc(firstName(cu.nombre))} propone un cambio</b><p>${esc(pendingChange.motivo)}</p><p>Nuevo total: <b>${sol(pendingChange.nuevoTotal)}</b> <span class="muted">(antes ${sol(pendingChange.anterior)})</span></p>
        <div class="row-btns"><button class="btn small ghost-dark" type="button" data-act="change" data-id="${pendingChange.id}" data-ok="0">Rechazar</button><button class="btn small teal" type="button" data-act="change" data-id="${pendingChange.id}" data-ok="1">Aprobar cambio</button></div></div>` : ""}
      ${pago}
      ${o.estado === "entregado" ? `${o.calificacion ? `<p class="rated">Calificaste a ${esc(firstName(cu.nombre))} con ${"★".repeat(o.calificacion.estrellas)}${o.calificacion.comentario ? ` · «${esc(o.calificacion.comentario)}»` : ""}</p>` : ""}${o.calificacionLocal ? `<p class="rated">Calificaste a ${esc(o.tienda.nombre)} con ${"★".repeat(o.calificacionLocal.estrellas)}</p>` : ""}
        ${!o.calificacion || (o.tienda?.id && !o.calificacionLocal) ? `<button class="btn" type="button" data-act="rate" style="margin-top:14px">Calificar ${o.tienda?.id && !o.calificacionLocal ? (o.calificacion ? `a ${esc(o.tienda.nombre)}` : "el pedido") : `a ${esc(firstName(cu.nombre))}`}</button>` : ""}` : ""}
    </section>`;
  }
  return `
  <div class="det-head"><div><span class="muted">${o.codigo} · ${esc(api.MODALIDAD[o.modalidad])} · ${ago(o.creado)}</span><h2>${o.modalidad === "catalogo" ? `Tu pedido en ${esc(o.tienda.nombre)}` : esc(o.descripcion)}</h2></div>${chip(o.estado)}</div>
  <div class="grid-2">
    <div class="stack">
      ${trackCard(o, db, { uid: ctx.uid })}
      ${confirmBox}
      ${refundList(o, { label: "Ya me devolvieron" })}
      ${main}
      ${o.items ? `<section class="card"><h2 class="card-t">Productos</h2>${itemsList(o)}</section>` : ""}
      <section class="card"><h2 class="card-t">Detalle</h2>${orderSummaryRows(o)}</section>
      <section class="card"><h2 class="card-t">Historial</h2>${timeline(o)}</section>
      <div class="row-btns">
        ${canCancel ? `<button class="btn small ghost-dark" type="button" data-act="cancel">Cancelar pedido</button>` : ""}
        ${o.estado !== "esperando_local" ? `<button class="btn small ghost-dark" type="button" data-act="report">Reportar un problema</button>` : ""}
      </div>
      ${!canCancel && !["entregado", "cancelado"].includes(o.estado) ? `<p class="hint-s">${o.gestionado ? "El local ya aceptó tu pedido, por eso ya no se puede cancelar." : "El repartidor ya está en el local o con tu pedido, por eso ya no se puede cancelar."} Si hay un problema, repórtalo.</p>` : ""}
      ${o.reportes.filter(r => r.por === ctx.uid).map(r => `<div class="banner ${r.estado === "abierto" ? "warn" : "ok"}"><b>Tu reporte:</b> ${esc(r.texto)}${r.respuesta ? `<br><b>Respuesta:</b> ${esc(r.respuesta)}` : " · En revisión"}</div>`).join("")}
    </div>
    <div class="stack det-map">
      <section class="card">${orderMap(o, db)}</section>
    </div>
  </div>`;
}

/* ---------- Billetera ---------- */
const billetera = {
  title: "Billetera",
  render(ctx) {
    if (!ctx.db.config.saldoClienteHabilitado) return empty("El saldo RAPIDIN no está activo", "Por ahora paga tus pedidos en efectivo, Yape, Plin o Lemon.");
    return ctx.live("w", () => {
      const db = ctx.db, w = db.wallets[ctx.uid] || { saldo: 0, retenido: 0 };
      const tops = Object.values(db.topups).filter(t => t.uid === ctx.uid).sort((a, b) => b.creado - a.creado);
      const mov = db.walletLedger.filter(l => l.uid === ctx.uid).slice(0, 30);
      return `<div class="kpis">
        <div class="kpi kpi-main"><small>Saldo disponible</small><b>${sol(api.saldoDisponible(w))}</b><button class="btn small" type="button" data-act="topup">Recargar saldo</button></div>
        <div class="kpi"><small>Retenido en pedidos</small><b>${sol(w.retenido)}</b><span class="muted">Se descuenta al entregarse</span></div>
        <div class="kpi"><small>Recargas por confirmar</small><b>${tops.filter(t => t.estado === "pendiente").length}</b><span class="muted">Se suman al confirmarse</span></div>
      </div>
      <div class="grid-2">
        <section class="card"><h2 class="card-t">Recargas</h2>${tops.length ? `<ul class="rows">${tops.map(t => `<li><div class="row-logo">${payLogo(t.metodo, "sm")}<div><b>${sol(t.monto)} · ${esc(t.metodo)}</b><small>${t.pagador ? `Pagó: ${esc(t.pagador)}` : `Operación ${esc(t.operacion || "")}`} · ${ago(t.creado)}</small></div></div><span class="chip ${t.estado === "confirmada" ? "ok" : t.estado === "rechazada" ? "bad" : "warn"}">${t.estado === "pendiente" ? "Por confirmar" : t.estado === "confirmada" ? "Confirmada" : "No llegó"}</span></li>`).join("")}</ul>` : `<p class="muted">Aún no hiciste recargas.</p>`}</section>
        <section class="card"><h2 class="card-t">Movimientos</h2>${ledgerList(mov)}</section>
      </div>`;
    });
  },
  actions: { topup(b, ctx) { topupModal(ctx); } },
};
export function ledgerList(mov) {
  const L = { reembolso: "Reembolso", recarga: "Recarga", reserva: "Reserva de comisión", liberacion: "Liberación", cobro_comision: "Comisión cobrada", pago_pedido: "Pago de pedido", retencion: "Retención", ajuste: "Ajuste", retiro: "Retiro" };
  if (!mov.length) return `<p class="muted">Sin movimientos todavía.</p>`;
  return `<ul class="rows">${mov.map(l => `<li><div><b>${L[l.tipo] || l.tipo}</b><small>${esc(l.nota || "")} · ${ago(l.t)}</small></div><b class="${l.monto >= 0 ? "pos" : "neg"}">${l.monto >= 0 ? "+" : "−"}${sol(Math.abs(l.monto)).replace("S/ ", "S/ ")}</b></li>`).join("")}</ul>`;
}
export function topupModal(ctx, destino = "tu saldo") {
  const R = CONFIG.recarga || {}; const raw = String(R.numero || CONFIG.adminWhatsapp || "").replace(/\D/g, ""); const numTxt = raw.replace(/(\d{3})(\d{3})(\d{3})/, "$1 $2 $3");
  const metodos = api.METODOS_RECARGA, me = ctx.db.users[ctx.uid] || {};
  modal("Recargar", `<form data-mform="t" novalidate>
    <span class="lbl">¿Con qué pagas?</span>
    <div class="pay-grid three" role="radiogroup" aria-label="Medio de la recarga">${metodos.map((m, i) => `<label class="pay-opt"><input type="radio" name="met" value="${m}" ${i ? "" : "checked"}>${payLogo(m)}<span class="po-t"><b>${m}</b></span></label>`).join("")}</div>
    <div class="topup-pay"><span>Envía por <b id="tMet">${metodos[0]}</b> al</span><strong>${numTxt}</strong>${R.titular ? `<small>A nombre de ${esc(R.titular)}</small>` : ""}<button type="button" class="btn small ghost-dark" id="tCopy">Copiar número</button></div>
    <div class="topup-row">
      <div class="f"><label for="tM">Monto (S/)</label><input class="in" id="tM" name="m" inputmode="decimal" placeholder="20.00"></div>
      <div class="f"><label for="tN">Nombre de quien pagó</label><input class="in" id="tN" name="n" autocomplete="name" value="${esc(me.nombre || "")}" maxlength="60"></div>
    </div>
    <label class="check topup-ok"><input type="checkbox" name="ok" id="tOk"><span>Ya realicé el pago</span></label>
    <p class="muted topup-note">Cuando el pago llegue a RAPIDIN, se confirma y se suma a ${destino}.</p>
    <p class="err" id="tErr" role="alert"></p>
    <div class="m-actions"><button class="btn ghost-dark" type="button" data-mclose>Volver</button><button class="btn" type="submit">Confirmar recarga</button></div></form>`,
    { mount: b => {
        fixBrokenLogos(b);
        b.querySelectorAll("input[name=met]").forEach(r => r.addEventListener("change", () => { $("#tMet", b).textContent = r.value; }));
        $("#tCopy", b).addEventListener("click", async () => { try { await navigator.clipboard.writeText(raw); toast("Número copiado."); } catch (e) { toast(`Número: ${numTxt}`); } });
      },
      t: f => {
        const m = num(f.m.value), err = $("#tErr");
        if (!(m > 0)) return (err.textContent = "Escribe el monto que enviaste.");
        if (!f.ok.checked) return (err.textContent = "Marca «Ya realicé el pago» después de enviar el dinero.");
        if (run(() => api.requestTopup(ctx.uid, { monto: m, metodo: f.querySelector("input[name=met]:checked").value, pagador: f.n.value }), "Recarga registrada. Se sumará a tu saldo apenas se confirme el pago.")) closeModal();
      } });
}

/* ---------- Foto de perfil (se recorta cuadrada y se reduce a 320 px) ---------- */
export const photoPicker = u => `<label class="av-edit" title="Cambiar foto">${avatar(u.uid, u.nombre, "lg")}<input type="file" accept="image/*" data-photo><span class="av-cam" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4V8Z"/><circle cx="12" cy="13" r="3.5"/></svg></span><span class="sr-only">Cambiar foto de perfil</span></label>`;
export const photoBtns = u => `<span class="ph-btns"><label class="link">${u.foto ? "Cambiar foto" : "Subir foto"}<input type="file" accept="image/*" data-photo hidden></label>${u.foto ? `<button class="link danger-t" type="button" data-act="delphoto">Quitar</button>` : ""}</span>`;
export function bindPhoto(root, ctx) {
  root.querySelectorAll("[data-photo]").forEach(inp => inp.addEventListener("change", async () => {
    try { const foto = await shrinkImage(inp.files[0], { w: 320, h: 320, q: 0.82 }); if (run(() => api.updateProfile(ctx.uid, { foto }), "Foto actualizada.")) ctx.rerender(); }
    catch (e) { toast(e.message + " Prueba con otra.", "bad"); }
  }));
}

/* ---------- Perfil ---------- */
export const perfilView = (back) => ({
  title: "Mi perfil", static: true,
  render(ctx) {
    const u = ctx.user;
    return `<form class="card narrow" data-form="perfil" novalidate>
      <div class="person big">${photoPicker(u)}<div><b>${esc(u.nombre)}</b><span>${esc(u.correo)}</span>${photoBtns(u)}</div></div>
      ${api.nameLocked(u)
        ? `<div class="f"><label for="pfN">Nombres y apellidos <span class="ok-pill">Verificado con DNI</span></label><div class="locked-in"><input class="in" id="pfN" value="${esc(u.nombre)}" disabled aria-describedby="pfNh"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></div>
          <span class="hint-s" id="pfNh">Como repartidor, tu nombre real queda fijo para la seguridad de los clientes. Si hay un error, escríbenos y un administrador lo corrige.</span></div>`
        : `<div class="f"><label for="pfN">Nombres y apellidos</label><input class="in" id="pfN" name="nombre" value="${esc(u.nombre)}" autocomplete="name"></div>`}
      <div class="two">
        <div class="f"><label for="pfT">Celular ${u.telefonoVerificado ? `<span class="ok-pill">Verificado</span>` : `<span class="chip warn">Sin verificar</span>`}</label><div class="phone-in"><span>+51</span><input class="in" id="pfT" name="telefono" value="${esc(u.telefono)}" inputmode="numeric" maxlength="11"></div><span class="hint-s">Si lo cambias, te pediremos verificarlo por SMS.</span></div>
        <div class="f"><label for="pfW">WhatsApp</label><div class="phone-in"><span>+51</span><input class="in" id="pfW" name="whatsapp" value="${esc(u.whatsapp)}" inputmode="numeric" maxlength="11"></div></div>
      </div>
      <div class="f"><label for="pfM">Correo</label><input class="in" id="pfM" value="${esc(u.correo)}" disabled></div>
      <p class="err" id="pfErr" role="alert"></p>
      <div class="row-btns"><button class="btn" type="submit">Guardar cambios</button>
      ${!u.telefonoVerificado ? `<button class="btn ghost-dark" type="button" data-act="verify">Verificar celular</button>` : ""}
      ${back || ""}</div>
      <p class="hint-s" style="margin-top:16px">Tu número solo lo ve el repartidor cuya oferta aceptes, y solo durante ese pedido.</p>
    </form>`;
  },
  mount(root, ctx) { bindPhoto(root, ctx); },
  actions: { verify(b, ctx) { openAuth("verify", { uid: ctx.uid }); }, delphoto(b, ctx) { if (run(() => api.updateProfile(ctx.uid, { foto: null }), "Quitaste tu foto.")) ctx.rerender(); } },
  forms: {
    perfil(f, ctx) {
      const err = $("#pfErr"); err.textContent = "";
      const nombre = api.nameLocked(ctx.user) ? ctx.user.nombre : f.nombre.value.trim().replace(/\s+/g, " "), tel = normPhone(f.telefono.value), wa = normPhone(f.whatsapp.value);
      if (nombre.split(" ").length < 2) return (err.textContent = "Escribe tu nombre y al menos un apellido.");
      if (!/^9\d{8}$/.test(tel) || !/^9\d{8}$/.test(wa)) return (err.textContent = "Los números deben tener 9 dígitos y empezar con 9.");
      const changedPhone = tel !== ctx.user.telefono;
      if (run(() => api.updateProfile(ctx.uid, { nombre, telefono: tel, whatsapp: wa }), "Datos guardados.")) { if (changedPhone && !ctx.db.isFb) openAuth("verify", { uid: ctx.uid }); else ctx.rerender(); }
    },
  },
});


export default {
  id: "cliente", label: "Panel de cliente", icon: "box",
  allowed: u => !!u.roles.cliente || (!u.roles.admin && !u.roles.repartidor),
  home: () => "#cliente-market",
  defaultView: (u, db) => (mine(db, u.uid).some(isOpen) ? "pedidos" : "market"),
  resolve() { return null; },
  nav(u, db) {
    const open = mine(db, u.uid).filter(isOpen);
    const offers = open.reduce((s, o) => s + Object.values(o.offers).filter(x => x.estado === "activa").length, 0);
    return [
      { id: "market", label: "Market", short: "Market", icon: "store" },
      { id: "nuevo", label: "Pedir algo", short: "Pedir", icon: "plus" },
      { id: "pedidos", label: "Mis pedidos", short: "Pedidos", icon: "list", badge: offers || (open.length || "") },
      ...(db.config.saldoClienteHabilitado ? [{ id: "billetera", label: "Billetera", short: "Saldo", icon: "wallet" }] : []),
      { id: "perfil", label: "Mi perfil", short: "Perfil", icon: "user" },
    ];
  },
  views: { market, tienda, checkout, nuevo, pedidos, pedido, billetera, perfil: clientePerfil() },
};

/* ---------- Perfil del cliente con direcciones guardadas ---------- */
function addressModal(ctx, id) {
  const dirs = ctx.db.users[ctx.uid].direcciones || [], cur = id ? dirs.find(d => d.id === id) : null;
  let pos = cur?.pos || null, picker = null;
  modal(cur ? "Editar dirección" : "Nueva dirección", `<form data-mform="ad" novalidate>
    <div class="f"><label for="adN">Nombre</label><input class="in" id="adN" name="n" maxlength="30" value="${esc(cur?.nombre || "")}" placeholder="Casa, Trabajo, Casa de mamá…">
      <div class="dn-chips" style="margin-top:8px">${["Casa", "Trabajo", "Otro"].map(n => `<button type="button" class="pchip" data-chip="${n}">${n}</button>`).join("")}</div></div>
    ${cur ? "" : `<div class="f"><label>Ubicación</label><div class="map" id="adMap" style="height:230px" role="img" aria-label="Mapa de Camaná: toca para marcar la dirección"></div><p class="hint-s" id="adH">Toca el mapa para marcar el punto.</p></div>`}
    <div class="f"><label for="adR">Referencia</label><input class="in" id="adR" name="r" maxlength="120" value="${esc(cur?.referencia || "")}" placeholder="Casa verde, 2.º piso, frente al parque"></div>
    <label class="check"><input type="checkbox" name="p" ${cur?.principal || !dirs.length ? "checked" : ""}> <span>Usarla como principal (se propone primero al pedir)</span></label>
    <p class="err" id="adE" role="alert"></p>
    <div class="m-actions"><button class="btn ghost-dark" type="button" data-mclose>Cancelar</button><button class="btn teal" type="submit">${cur ? "Guardar cambios" : "Guardar dirección"}</button></div></form>`, {
    mount(body) {
      body.querySelectorAll("[data-chip]").forEach(x => x.addEventListener("click", () => { body.querySelector("#adN").value = x.dataset.chip; }));
      const el = body.querySelector("#adMap"); if (!el) return;
      requestAnimationFrame(() => {
        picker = createPicker(el, () => ({ markers: pos ? [{ pos, type: "entrega", label: "Aquí" }] : [], plaza: ctx.db.config.puntoEstrategico.pos }), (p, eng) => {
          if (!p || (eng === "canvas" && p.x < MAP.mar + 0.03)) { toast(p ? "Ese punto cae en el mar. Toca una calle de Camaná." : "Ese punto está fuera de la zona de cobertura de Camaná.", "bad"); return; }
          pos = p; picker.redraw(); body.querySelector("#adH").textContent = "Ubicación marcada. Puedes tocar otro punto para moverla.";
        });
      });
    },
    ad: f => {
      const err = $("#adE"); err.textContent = "";
      if (f.n.value.trim().length < 2) { err.textContent = "Escribe un nombre, por ejemplo «Casa»."; return; }
      if (!pos) { err.textContent = "Marca la ubicación en el mapa."; return; }
      const principal = f.p.checked;
      const okr = cur ? run(() => api.updateAddress(ctx.uid, cur.id, { nombre: f.n.value, referencia: f.r.value, principal }), "Dirección actualizada.")
        : run(() => api.saveAddress(ctx.uid, { nombre: f.n.value, pos, referencia: f.r.value, principal }), "Dirección guardada.");
      if (okr) closeModal();
    },
  });
}
function clientePerfil() {
  const base = perfilView(`<a class="btn ghost-dark" href="#repartidor-postulacion">Quiero ser repartidor</a>`);
  return {
    ...base,
    render(ctx) {
      return `<div class="grid-2">${base.render(ctx)}
        <section class="card">${ctx.live("dirs", () => {
          const dirs = ctx.db.users[ctx.uid].direcciones || [];
          return `<div class="card-head"><h2 class="card-t">Mis direcciones</h2>${dirs.length < 8 ? `<button class="btn small" type="button" data-act="adddir">+ Agregar</button>` : ""}</div>
            ${dirs.length ? `<ul class="addr-manage">${dirs.map(d => `<li><span class="ac-ic">${PIN}</span><div class="ac-t"><b>${esc(d.nombre)}${d.principal ? "<em>Principal</em>" : ""}</b><small>${esc(d.referencia || "Sin referencia")}</small></div>
              <div class="am-btns">${d.principal ? "" : `<button class="link" type="button" data-act="defdir" data-id="${d.id}">Principal</button>`}<button class="link" type="button" data-act="editdir" data-id="${d.id}">Editar</button><button class="link danger-t" type="button" data-act="deldir" data-id="${d.id}">Eliminar</button></div></li>`).join("")}</ul>` : `<p class="muted">Aún no guardas direcciones. Agrega tu casa o trabajo y al pedir se propondrá la principal; siempre puedes elegir otra.</p>`}
            <p class="hint-s" style="margin-top:12px">Hasta 8 direcciones. En cada pedido eliges a cuál entregarlo.</p>`;
        })}</section></div>`;
    },
    actions: { ...base.actions,
      adddir(b, ctx) { addressModal(ctx, null); },
      editdir(b, ctx) { addressModal(ctx, b.dataset.id); },
      defdir(b, ctx) { run(() => api.setDefaultAddress(ctx.uid, b.dataset.id), "Dirección principal actualizada."); },
      deldir(b, ctx) { confirmModal("Eliminar dirección", "Ya no aparecerá al hacer pedidos.", "Eliminar", () => { run(() => api.deleteAddress(ctx.uid, b.dataset.id), "Dirección eliminada."); if (deliv.addrId === b.dataset.id) Object.assign(deliv, { addrId: null, _init: false }); }); } },
  };
}
