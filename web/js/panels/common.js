/* RAPIDIN · piezas compartidas entre paneles */
import * as api from "../core/api.js";
import { ESTADOS, ESTADO_LABEL, MODALIDAD } from "../core/api.js";
import { $, esc, fmtDate, sol, avatar, stars, payTag, run, contactButtons, IC_CHAT } from "../ui.js";
import { espIcon, ESPECIALIDADES } from "../core/store.js";
import { mapBox, posToLatLng } from "../map.js";

const FLOW = ["solicitado", "ofertas_recibidas", "oferta_aceptada", "camino_a_recogida", "en_establecimiento", "pedido_recogido", "camino_a_entrega", "repartidor_cerca", "por_confirmar", "entregado"];

/** Línea de tiempo con la hora de cada estado alcanzado. */
export function timeline(o) {
  const at = {};
  o.events.forEach(e => { at[e.estado] ||= e.t; });
  if (o.estado === "cancelado") {
    const ev = o.events.filter(e => e.estado === "cancelado").pop();
    return `<ol class="timeline">${o.events.filter(e => FLOW.includes(e.estado)).map(e => `<li class="done"><span>${esc(ESTADO_LABEL[e.estado])}</span><time>${fmtDate(e.t)}</time></li>`).join("")}
      <li class="cancel"><span>Cancelado${ev?.nota ? ` · ${esc(ev.nota)}` : ""}</span><time>${ev ? fmtDate(ev.t) : ""}</time></li></ol>`;
  }
  if (o.recojo) {
    const F = ["esperando_local", "preparando", "listo_recojo", "entregado"], k = F.indexOf(o.estado);
    return `<ol class="timeline">${F.map((s, i) => `<li class="${s === o.estado ? (s === "entregado" ? "done" : "now") : i < k ? "done" : ""}"><span>${s === "esperando_local" ? "Esperando al local" : ESTADO_LABEL[s]}</span>${at[s] ? `<time>${fmtDate(at[s])}</time>` : ""}</li>`).join("")}</ol>`;
  }
  const swap = o.estado === "buscando_reemplazo";
  const cur = ESTADOS.indexOf(swap ? "repartidor_asignado" : o.estado);
  return `<ol class="timeline">${FLOW.map(s => {
    const i = ESTADOS.indexOf(s);
    const cls = s === o.estado ? (s === "entregado" ? "done" : "now") : i < cur ? "done" : "";
    const label = s === "en_establecimiento" && o.modalidad === "libre" ? "Comprando tu pedido" : ESTADO_LABEL[s];
    return `<li class="${cls}"><span>${esc(label)}</span>${at[s] ? `<time>${fmtDate(at[s])}</time>` : ""}</li>`;
  }).join("")}${swap ? `<li class="now"><span>${ESTADO_LABEL.buscando_reemplazo}</span></li>` : ""}</ol>`;
}

/** Avance del pedido en 4 pasos: { d: pasos completos, titulo, pasos: [[icono, nombre], ...] } */
export function trackInfo(o, db) {
  const e = o.tienda?.nombre || "el local";
  const pasos = o.recojo ? [["🧾", "Confirmado"], ["🍳", "Preparando"], ["🛍️", "Listo"], ["🏠", "Recogido"]]
    : o.gestionado ? [["🧾", "Confirmado"], ["🍳", "Preparando"], ["🛵", "En camino"], ["🏠", "Entregado"]]
    : [["🧾", "Publicado"], ["🛒", o.modalidad === "libre" ? "Comprando" : "Recogiendo"], ["🛵", "En camino"], ["🏠", "Entregado"]];
  const T = {
    esperando_local: [0, `${e} está revisando tu pago.`],
    preparando: [1, `${e} aceptó tu orden y la está preparando.`],
    listo_recojo: [2, `¡Tu pedido está listo! Pasa a recogerlo a ${e}.`],
    buscando_repartidor: o.gestionado ? [1, `${e} está preparando tu pedido. Elige quién te lo lleva.`] : [0, "Buscando repartidor para tu pedido."],
    ofertas_recibidas: o.gestionado ? [1, "Tienes ofertas de repartidores. Elige una."] : [0, "Tienes ofertas de repartidores. Elige una."],
    buscando_reemplazo: [1, "Buscando otro repartidor con la misma tarifa."],
    oferta_aceptada: [1, "Tu repartidor se prepara para ir por tu pedido."], repartidor_asignado: [1, "Tu repartidor se prepara para ir por tu pedido."],
    camino_a_recogida: [1, `Tu repartidor va en camino a ${o.tienda ? e : "recoger tu pedido"}.`],
    en_establecimiento: [1, o.modalidad === "libre" ? "Tu repartidor está comprando tu pedido." : `Tu repartidor está en ${e}.`],
    pedido_recogido: [2, "Tu repartidor ya tiene tu pedido y sale hacia ti."], camino_a_entrega: [2, "Tu delivery va en camino a tu dirección."], repartidor_cerca: [2, "Tu delivery está muy cerca."],
    por_confirmar: [3, "Tu pedido llegó. Confírmalo con un toque."], en_revision: [3, "Estamos revisando la entrega de tu pedido."],
    entregado: [4, o.recojo ? "Recogiste tu pedido. ¡Buen provecho!" : "Pedido entregado. ¡Buen provecho!"],
  }[o.estado] || [0, "Pedido cancelado."];
  return { d: T[0], titulo: T[1], pasos };
}
/** Tarjeta de seguimiento: estado en 4 pasos, repartidor, local y dirección. */
export function trackCard(o, db, { uid, role = "cliente" } = {}) {
  if (o.estado === "cancelado") return "";
  const { d, titulo, pasos } = trackInfo(o, db);
  const store = o.tiendaId ? db.establishments[o.tiendaId] : null, cu = o.courierId ? db.users[o.courierId] : null;
  const of = o.courierId ? o.offers[o.ofertaAceptadaId] : null;
  const eta = of && d >= 1 && d < 3 ? `~${of.tiempo} min` : "";
  const steps = pasos.map(([ic, n], i) => {
    const st = i < d ? "done" : i === d ? "now" : "";
    return `<li class="trk-s ${st}"><span class="trk-ring"><span class="trk-in" aria-hidden="true">${ic}</span></span><small>${esc(n)}</small>${st === "now" && eta && i === 1 ? `<em>${eta}</em>` : ""}</li>`;
  }).join('<li class="trk-l" aria-hidden="true"></li>');
  const ll = o.tienda?.pos ? posToLatLng(o.tienda.pos) : null;
  return `<section class="card trk">
    <span class="trk-code">${esc(o.codigo)}</span>
    <h2 class="trk-title" role="status">${esc(titulo)}</h2>
    <ol class="trk-steps" aria-label="Avance del pedido">${steps}</ol>
    ${o.courierId && cu && !o.recojo ? `<div class="trk-row"><div class="person">${avatar(o.courierId, cu.nombre)}<div><b>${esc(cu.nombre.split(" ").slice(0, 2).join(" "))}</b><span>Tu repartidor</span></div></div>
      ${api.chatOpen(o) ? contactButtons({ tel: o.estado !== "entregado" && cu.telefono, chat: true, nombre: cu.nombre.split(" ")[0] }) : ""}</div>` : ""}
    ${o.tienda ? `<div class="trk-row">${store ? storeLogo(store) : ""}<div class="trk-store"><b>${esc(o.tienda.nombre)}</b><small>${esc(o.tienda.direccion || "")}</small></div>
      ${o.items ? `<button class="btn small ghost-dark" type="button" data-act="verOrden">Ver orden</button>` : ""}</div>` : ""}
    ${o.recojo ? `<div class="trk-row"><div class="trk-store"><b>Recojo en el local</b><small>Tú vas al local: no pagas envío ni esperas repartidor.</small></div>${ll ? `<a class="btn small teal" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${ll.lat},${ll.lng}">Cómo llegar</a>` : ""}</div>`
      : `<div class="trk-addr"><small>Dirección de entrega</small><b>${esc(o.entrega.referencia || "El punto marcado en el mapa")}</b></div>`}
  </section>`;
}

/** Cuánto cubre el saldo y cuánto falta por fuera. Solo aparece cuando se usa la billetera. */
export function payBreakdown(o) {
  const r = api.resumenPago(o);
  if (o.precioTotal == null || (!r.saldo && !api.usaSaldo(o))) return "";
  return `<dl class="kv sm pay-split"><div><dt>Total</dt><dd>${sol(r.total)}</dd></div><div><dt>Con saldo RAPIDIN</dt><dd>${sol(r.saldo)}</dd></div>
    ${r.externo ? `<div><dt>Por ${esc(o.pago)}</dt><dd><b>${sol(r.externo)}</b>${r.cobrado ? `<small>Recibido: ${sol(r.cobrado)}</small>` : ""}</dd></div>` : ""}
    <div><dt>Estado</dt><dd>${esc(api.RESUMEN_PAGO_LABEL[r.estado])}</dd></div></dl>`;
}
/** Devoluciones de dinero pagado por fuera de la billetera. label = texto del botón según quién mira. */
export function refundList(o, { filter = () => true, label = "" } = {}) {
  return (o.reembolsos || []).filter(filter).map(r => `<div class="banner ${r.estado === "devuelto" ? "ok" : "warn"}">
    <b>${r.estado === "devuelto" ? "Devuelto" : r.estado === "por_verificar" ? "Devolución por verificar" : "Devolución pendiente"}:</b> ${sol(r.monto)} por ${esc(r.metodo)} · ${esc(o.codigo)}
    ${r.estado !== "devuelto" && label ? `<button class="btn small" type="button" data-act="refund" data-id="${r.id}" data-order="${o.id}">${esc(label)}</button>` : ""}</div>`).join("");
}

/** Configuración del mapa de un pedido: recogida, entrega, repartidor y ruta. */
export function orderMap(o, db, { showCourier = true, height = 250 } = {}) {
  const markers = [];
  if (o.recojo) return `${mapBox({ markers: [{ pos: o.tienda.pos, type: "tienda", label: o.tienda.nombre }], route: null, plaza: db.config.puntoEstrategico.pos }, { height, key: `o-${o.id}`, label: `Mapa: ubicación de ${o.tienda.nombre}` })}`;
  const pick = o.tienda?.pos || o.recogida;
  if (pick) markers.push({ pos: pick, type: "tienda", label: o.tienda ? o.tienda.nombre : "Recogida" });
  markers.push({ pos: o.entrega.pos, type: "entrega", label: "Entrega" });
  let route = null;
  if (showCourier && o.tracking?.pos) {
    const target = ["repartidor_asignado", "camino_a_recogida", "en_establecimiento"].includes(o.estado) && pick ? pick : o.entrega.pos;
    markers.push({ pos: o.tracking.pos, type: "repartidor", label: shortFirst(db.users[o.courierId]?.nombre), dir: target.x >= o.tracking.pos.x ? 1 : -1 });
    route = o.estado === "en_establecimiento" ? (pick ? [pick, o.entrega.pos] : null) : [o.tracking.pos, target];
  } else if (pick && !["entregado", "cancelado"].includes(o.estado)) route = [pick, o.entrega.pos];
  return `${mapBox({ markers, route, plaza: db.config.puntoEstrategico.pos }, { height, key: `o-${o.id}`, label: `Mapa del pedido: recogida, entrega${o.tracking ? " y ubicación del repartidor" : ""}` })}
    <div class="map-legend"><span><i class="lgd tienda"></i>Recogida</span><span><i class="lgd entrega"></i>Entrega</span>${showCourier && o.tracking ? `<span><i class="lgd rep"></i>Repartidor</span>` : ""}<span class="lg-note">Mapa referencial</span></div>`;
}
const shortFirst = n => String(n || "").split(" ")[0];

export function courierMini(db, id, extra = "") {
  const u = db.users[id], c = db.couriers[id];
  if (!u) return "";
  const veh = { moto: "Moto", mototaxi: "Mototaxi", bicicleta: "Bicicleta", pie: "A pie" }[c?.vehiculo] || "";
  return `<div class="person">${avatar(id, u.nombre)}<div><b>${esc(u.nombre)}</b><span>${c ? `${stars(c.rating, c.ratingCount)} · ${c.completados} pedidos${veh ? ` · ${veh}` : ""}` : ""}</span></div>${extra}</div>`;
}

export function orderSummaryRows(o) {
  return `<dl class="kv">
    <div><dt>Modalidad</dt><dd>${MODALIDAD[o.modalidad]}</dd></div>
    ${o.tienda ? `<div><dt>Establecimiento</dt><dd>${esc(o.tienda.nombre)}<small>${esc(o.tienda.direccion || "")}</small></dd></div>` : ""}
    ${o.distanciaKm != null ? `<div><dt>Distancia de referencia</dt><dd>${o.distanciaKm.toFixed(1)} km</dd></div>` : ""}
    ${o.nota && !o.items ? `<div><dt>Indicaciones</dt><dd>${esc(o.nota)}</dd></div>` : ""}
    <div><dt>Referencia de entrega</dt><dd>${esc(o.entrega.referencia || "—")}</dd></div>
    <div><dt>Medio de pago</dt><dd>${payTag(o.pago)}</dd></div>
    ${o.precioTotal != null ? `<div><dt>Precio total</dt><dd><b>${sol(o.precioTotal)}</b></dd></div>` : o.saldoUsar ? `<div><dt>Saldo a usar</dt><dd>Hasta ${sol(o.saldoUsar)}</dd></div>` : ""}
    ${api.saldoAplicado(o) && o.pago !== "Saldo RAPIDIN" ? `<div><dt>Con saldo RAPIDIN</dt><dd>${sol(api.saldoAplicado(o))}</dd></div>` : ""}
    <div><dt>Creado</dt><dd>${fmtDate(o.creado)}</dd></div>
  </dl>`;
}
export const vehLabel = v => ({ moto: "Moto", mototaxi: "Mototaxi", bicicleta: "Bicicleta", pie: "A pie" }[v] || v);

/* ---------- Market: productos del pedido, portadas y fichas ---------- */
export function itemsList(o, { compact = false } = {}) {
  if (!o.items?.length) return "";
  const rows = compact ? o.items.slice(0, 4) : o.items;
  return `<ul class="items${compact ? " compact" : ""}">${rows.map(i => `<li><span class="qty">${i.cantidad}×</span><span class="it-name">${esc(i.nombre)}</span><b>${sol(i.total)}</b></li>`).join("")}
    ${compact && o.items.length > 4 ? `<li class="more">y ${o.items.length - 4} más</li>` : ""}</ul>
    ${compact ? "" : `<div class="items-total"><span>Subtotal (precio del local)</span><b>${sol(o.subtotal)}</b></div>`}
    ${o.nota && !compact ? `<p class="hint-s" style="margin-top:8px"><b>Nota:</b> ${esc(o.nota)}</p>` : ""}`;
}
export const CAT = {
  Comida: { c: "#FF5A1F", i: '<path d="M3 11h18a9 9 0 0 1-18 0Z"/><path d="M8 7c0-1.5 1-2 1-3M12 7c0-1.5 1-2 1-3M16 7c0-1.5 1-2 1-3"/>' },
  Mercado: { c: "#16A37A", i: '<path d="M3 9h18l-2 10H5L3 9Z"/><path d="M8 9l4-5 4 5"/>' },
  Farmacia: { c: "#4C6FFF", i: '<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/>' },
  Regalos: { c: "#E0457B", i: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18M12 8c-2-4-6-4-6-1s6 1 6 1Zm0 0c2-4 6-4 6-1s-6 1-6 1Z"/>' },
  Ferretería: { c: "#D08A00", i: '<path d="M14.5 5.5a4 4 0 0 0 4.9 4.9L11 18.8a2 2 0 0 1-2.8-2.8l8.4-8.4"/><path d="M14.5 5.5l2.2-2.2 4 4-2.2 2.2"/>' },
  Mascotas: { c: "#9F5BFF", i: '<circle cx="7" cy="9" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="17" cy="9" r="2"/><path d="M8 17c0-3 2-5 4-5s4 2 4 5c0 2-2 2-4 2s-4 0-4-2Z"/>' },
  Otros: { c: "#0EA5C6", i: '<path d="M3 7l9-4 9 4v10l-9 4-9-4V7Z"/><path d="M3 7l9 4 9-4M12 11v10"/>' },
};
export const catOf = c => CAT[c] || CAT.Otros;
export const catIcon = (c, cls = "") => `<svg class="cat-ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${catOf(c).i}</svg>`;
/** Logo del local o, si no tiene, la insignia de su categoría. cls: "" | "lg" | "xl". */
export function storeLogo(e, cls = "") {
  return e.logo ? `<span class="cat-badge logo ${cls}"><img src="${e.logo}" alt="Logo de ${esc(e.nombre || "")}" loading="lazy"></span>`
    : (e.etiquetas || []).length ? `<span class="cat-badge emo ${cls}" style="--cat:${catOf(e.categoria).c}" aria-hidden="true">${espIcon(e.etiquetas[0])}</span>`
    : `<span class="cat-badge ${cls}" style="--cat:${catOf(e.categoria).c}">${catIcon(e.categoria, cls === "xl" ? "xl" : "")}</span>`;
}
/** Estilo de fondo para portadas: foto del local o degradado de su categoría. */
export const coverStyle = e => `--cat:${catOf(e.categoria).c}${e.portada ? `;background-image:linear-gradient(180deg,rgba(16,28,44,.05),rgba(16,28,44,.55)),url('${e.portada}')` : ""}`;
/** Imagen del producto o, si no tiene, un mosaico con el ícono de la categoría del local. */
export function productThumb(p, cat) {
  return p.img ? `<img class="thumb" src="${p.img}" alt="" loading="lazy">` : `<span class="thumb ph" style="--cat:${catOf(cat).c}">${catIcon(cat)}</span>`;
}

/* =========================================================
   Chat del pedido: botón flotante + panel de mensajes
   ========================================================= */
const QUICK = {
  cliente: [["Ya te pagué", "Ya te envié el {pago}."], ["¿Cuánto falta?", "¿Cuánto falta para que llegues?"], ["Ya salgo", "Ya salgo a recibirlo."], ["Déjalo en la puerta", "Déjalo en la puerta, por favor."]],
  repartidor: [["Estoy afuera", "Ya estoy afuera."], ["Llego en 5 min", "Llego en 5 minutos."], ["¿Ya pagaste?", "¿Ya pudiste enviar el {pago}? Cuando lo envíes, toca «Ya pagué» en tu pedido."], ["No encuentro la dirección", "No encuentro la dirección, ¿me das una referencia?"]],
};
const hhmm = t => new Date(t).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" });
const otherOf = (o, uid) => (uid === o.clienteId ? o.courierId : o.clienteId);
export function chatShell(ctx, role) {
  return `${ctx.live("chatfab", () => {
    const o = ctx.db.orders[ctx.state.id];
    if (!o?.courierId || o.estado === "cancelado") return "";
    const n = api.chatUnread(o, ctx.uid), other = ctx.db.users[otherOf(o, ctx.uid)];
    return `<button class="chat-fab${n ? " has" : ""}" type="button" data-act="chatOpen" aria-label="Abrir chat con ${esc(other?.nombre || "")}${n ? `, ${n} sin leer` : ""}">${IC_CHAT}<span>Chat</span>${n ? `<b class="badge">${n}</b>` : ""}</button>`;
  })}
  <div class="chat-sheet" id="chatSheet" hidden role="dialog" aria-label="Chat del pedido">
    <div class="chat-head">${ctx.live("chathead", () => {
      const o = ctx.db.orders[ctx.state.id]; if (!o?.courierId) return "";
      const id = otherOf(o, ctx.uid), u = ctx.db.users[id];
      return `<div class="person sm">${avatar(id, u.nombre)}<div><b>${esc(u.nombre.split(" ").slice(0, 2).join(" "))}</b><span>${role === "cliente" ? "Tu repartidor" : "Cliente"} · ${o.codigo}</span></div></div>
        ${api.chatOpen(o) ? contactButtons({ tel: u.telefono }) : ""}`;
    })}<button class="x" type="button" data-act="chatClose" aria-label="Cerrar chat"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button></div>
    <div class="chat-body" id="chatBody">${ctx.live("chatmsgs", () => {
      const o = ctx.db.orders[ctx.state.id]; if (!o) return "";
      // Tras un reemplazo, el nuevo repartidor y el cliente empiezan un chat limpio.
      const msgs = (o.chat || []).filter(m => m.t >= (o.chatDesde || 0));
      return `${msgs.length ? msgs.map((m, i) => `${i === 0 || new Date(m.t).toDateString() !== new Date(msgs[i - 1].t).toDateString() ? `<p class="chat-day">${new Date(m.t).toLocaleDateString("es-PE", { day: "numeric", month: "short" })}</p>` : ""}<div class="msg ${m.por === ctx.uid ? "me" : "them"}"><p>${esc(m.texto)}</p><time>${hhmm(m.t)}</time></div>`).join("")
        : `<div class="chat-empty">${IC_CHAT}<p>Coordina la entrega o el pago por aquí. Los mensajes quedan guardados en el pedido.</p></div>`}
        ${api.chatOpen(o) ? "" : `<p class="chat-closed">El chat se cerró al terminar el pedido.</p>`}`;
    })}</div>
    <div class="chat-quick">${QUICK[role].map(([l], i) => `<button type="button" class="sug" data-act="chatQuick" data-q="${i}">${esc(l)}</button>`).join("")}</div>
    <form class="chat-form" data-form="chat" novalidate><input class="in" name="m" id="chatIn" maxlength="300" placeholder="Escribe un mensaje…" autocomplete="off" aria-label="Mensaje"><button class="btn small" type="submit" aria-label="Enviar"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12 20 4l-6 16-3-7-7-1Z"/></svg></button></form>
  </div>`;
}
const scrollChat = () => { const b = $("#chatBody"); if (b) b.scrollTop = b.scrollHeight; };
export function openChat(ctx) {
  const s = $("#chatSheet"); if (!s) return;
  s.hidden = false; document.body.classList.add("chat-on");
  api.markChatRead(ctx.uid, ctx.state.id); requestAnimationFrame(scrollChat);
  if (matchMedia("(pointer:fine)").matches) setTimeout(() => $("#chatIn")?.focus(), 60);
}
export function sendChat(ctx, texto) { return run(() => api.sendChatMessage(ctx.uid, ctx.state.id, texto)); }
export function chatHandlers(role) {
  return {
    actions: {
      chatOpen(b, ctx) { openChat(ctx); },
      chatClose() { const s = $("#chatSheet"); if (s) s.hidden = true; document.body.classList.remove("chat-on"); },
      chatQuick(b, ctx) { const o = ctx.db.orders[ctx.state.id]; if (sendChat(ctx, QUICK[role][+b.dataset.q][1].replace("{pago}", o.pago))) openChat(ctx); },
    },
    forms: { chat(f, ctx) { const v = f.m.value.trim(); if (!v) return; if (sendChat(ctx, v)) { f.m.value = ""; f.m.focus(); } } },
    afterLive(el, key, ctx) { if (key === "chatmsgs") { scrollChat(); if (!$("#chatSheet")?.hidden) api.markChatRead(ctx.uid, ctx.state.id); } },
  };
}

/* =========================================================
   Locales: calificación, especialidades y tarjeta profesional
   ========================================================= */
export const ratingTag = e => e.ratingCount ? `<span class="rt"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"/></svg>${(+e.rating).toFixed(1)} <small>(${e.ratingCount})</small></span>` : `<span class="rt new">Nuevo</span>`;
export const tagsLine = e => (e.etiquetas || []).map(t => `${espIcon(t)} ${esc(t)}`).join(" · ") || esc(e.categoria);

/** Fila horizontal de categorías con flechas. items: [[nombre, emoji, cantidad]]. */
export function catBar(items, active, act, { all = "Todo", keep = 0, label = "Categorías" } = {}) {
  const chip = (n, ic, c) => `<button type="button" class="cat-chip" data-act="${act}" data-c="${esc(n)}" aria-pressed="${active === n}"><span class="cc-ic">${ic}</span><span class="cc-t">${esc(n || all)}${c != null ? `<small>${c}</small>` : ""}</span></button>`;
  return `<div class="hs cat-bar" data-keep="${keep || ""}" role="group" aria-label="${esc(label)}">
    <button type="button" class="hs-arrow prev" data-hs-dir="-1" aria-label="Ver categorías anteriores" tabindex="-1"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
    <div class="hs-track">${chip("", "✨")}${items.map(([n, ic, c]) => chip(n, ic, c)).join("")}</div>
    <button type="button" class="hs-arrow next" data-hs-dir="1" aria-label="Ver más categorías" tabindex="-1"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
  </div>`;
}
/** Interruptor profesional (switch) con etiqueta y contador opcional. */
export const switchCtl = (change, checked, label, count) => `<label class="sw-ctl"><input type="checkbox" role="switch" data-change="${change}" ${checked ? "checked" : ""}><span class="sw-track" aria-hidden="true"><span class="sw-knob"></span></span><span class="sw-txt">${esc(label)}${count != null ? ` <b>${count}</b>` : ""}</span></label>`;

/* ---------- Selector de especialidades (máx. 4), agrupado y con buscador ---------- */
const ESP_GRUPOS = [
  ["Pollos y parrillas", ["Pollo a la brasa", "Pollo al cilindro", "Broaster", "Alitas", "Parrillas"]],
  ["Comida rápida", ["Salchipapas", "Sándwiches", "Hamburguesas", "Pizzas"]],
  ["Restaurantes", ["Chifa", "Cevichería", "Comida criolla", "Menú del día"]],
  ["Dulces, panes y bebidas", ["Postres y tortas", "Panadería", "Juguería", "Cafetería"]],
  ["Tiendas y servicios", ["Bodega", "Minimarket", "Farmacia", "Ferretería", "Florería", "Regalos", "Mascotas"]],
];
export function espPicker(name, selected = [], { categoria = "Comida", max = 4 } = {}) {
  const sel = selected.filter(n => ESPECIALIDADES.some(([x]) => x === n)).slice(0, max);
  const grupos = categoria === "Comida" ? ESP_GRUPOS : [ESP_GRUPOS[4], ...ESP_GRUPOS.slice(0, 4)];
  return `<div class="espx" data-espx data-max="${max}">
    <div class="espx-head"><span class="lbl">Especialidades <span class="opt">· así te encuentran en las categorías del Market</span></span><span class="espx-count"><b>${sel.length}</b>/${max}</span></div>
    <div class="espx-sel" aria-live="polite">${espSelHtml(sel)}</div>
    <details class="espx-pop"><summary><span class="espx-add">+</span> <span class="espx-sum">${sel.length ? "Cambiar especialidades" : "Elegir especialidades"}</span></summary>
      <input class="in sm espx-q" type="search" placeholder="Buscar: pollo, chifa, farmacia…" aria-label="Buscar especialidad">
      ${grupos.map(([g, items]) => `<div class="espx-g"><small>${esc(g)}</small><div class="espx-opts">${items.map(n => `<label data-n="${esc(n.toLowerCase())}"><input type="checkbox" name="${name}" value="${esc(n)}" ${sel.includes(n) ? "checked" : ""} ${!sel.includes(n) && sel.length >= max ? "disabled" : ""}><span>${espIcon(n)} ${esc(n)}</span></label>`).join("")}</div></div>`).join("")}
    </details>
  </div>`;
}
const espSelHtml = sel => sel.length
  ? sel.map(n => `<span class="espx-chip">${espIcon(n)} ${esc(n)}<button type="button" data-espx-del="${esc(n)}" aria-label="Quitar ${esc(n)}">×</button></span>`).join("")
  : `<span class="espx-empty">Sin especialidades. Elige hasta 4.</span>`;
export function bindEspPicker(root) {
  root.querySelectorAll("[data-espx]").forEach(box => {
    if (box._b) return; box._b = true;
    const max = +box.dataset.max || 4, boxes = () => [...box.querySelectorAll("input[type=checkbox]")];
    const sync = () => {
      const sel = boxes().filter(i => i.checked).map(i => i.value);
      boxes().forEach(i => { i.disabled = !i.checked && sel.length >= max; });
      box.querySelector(".espx-sel").innerHTML = espSelHtml(sel);
      box.querySelector(".espx-count b").textContent = sel.length;
      box.querySelector(".espx-sum").textContent = sel.length ? "Cambiar especialidades" : "Elegir especialidades";
    };
    box.addEventListener("change", e => { if (e.target.matches("input[type=checkbox]")) sync(); });
    box.addEventListener("click", e => {
      const d = e.target.closest("[data-espx-del]"); if (!d) return;
      e.preventDefault(); const i = boxes().find(x => x.value === d.dataset.espxDel); if (i) { i.checked = false; sync(); }
    });
    box.querySelector(".espx-q").addEventListener("input", e => {
      const q = e.target.value.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
      box.querySelectorAll(".espx-opts label").forEach(l => { l.hidden = !!q && !l.dataset.n.normalize("NFD").replace(/[̀-ͯ]/g, "").includes(q); });
      box.querySelectorAll(".espx-g").forEach(g => { g.hidden = ![...g.querySelectorAll("label")].some(l => !l.hidden); });
    });
  });
}
