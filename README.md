# RAPIDIN

**Tu pedido, tu precio, tu repartidor.**

RAPIDIN es una plataforma de delivery por ofertas para Camaná, Arequipa (Perú). El cliente publica lo que necesita, los repartidores envían ofertas y el cliente elige cuál aceptar.

## Estado

| Componente | Carpeta | Estado |
|---|---|---|
| Web pública | `web/` | Lista, conectada a Firebase |
| Panel de cliente y Market | `web/` (`#cliente`) | Listo, conectado a Firebase |
| Panel de repartidor y postulación | `web/` (`#repartidor`) | Listo, conectado a Firebase |
| Panel administrativo | `web/` (`#admin`) | Listo, conectado a Firebase |
| Reglas de Firestore | `firestore.rules` | Listas (fase 1, plan Spark) |
| Cloud Functions | — | Fase 2 (plan Blaze) |
| App cliente «Rapidin Delivery» (Flutter) | `apps/rapidin_delivery/` | Pendiente |
| App repartidor «Rapidin Repartidor» (Flutter) | `apps/rapidin_repartidor/` | Pendiente |

## Funciones

Las reglas de negocio están en `web/js/core/api.js` (en la fase 2 pasan a Cloud Functions con los mismos nombres).

### Roles

| Rol | Qué hace |
|---|---|
| Cliente | Compra en el Market, pedido libre, acepta ofertas, paga (efectivo, Yape, Plin, Lemon o Saldo RAPIDIN), sigue en el mapa, califica, billetera y direcciones |
| Repartidor | Postula, se pone disponible, Guía de precios, oferta, avanza estados, confirma pagos, billetera, recargas y retiros |
| Negocio | Recibe pedidos del Market, confirma pagos directos, menú, horario y cobros |
| Administrador | Locales y catálogo, aprobaciones, recargas, retiros, comisiones, reportes, configuración y auditoría |

### Market

- El administrador registra cada local con sus **días y horario de atención** (hora de Lima) y activa «Vende en el Market».
- En **Establecimientos → Catálogo** carga los productos con el **precio del local**, sección, descripción y foto opcional, y puede marcarlos como agotados.
- El cliente solo puede comprar cuando el local está **abierto**. Arma su carrito (un local por pedido), elige dirección y medio de pago y confirma.
- Los repartidores ven los productos y el precio del local **fijo**; solo ofertan su **tarifa de envío**. El cliente compara y elige.
- Los precios se toman siempre del catálogo en el servidor, nunca de lo que envía el navegador.

### Comisión de compra libre

- **6 % del total de la oferta**, con mínimo S/ 1.50 y máximo S/ 6 (editable en Admin → Comisiones).
- Se calcula sobre el total que paga el cliente, así no conviene mover dinero del envío a los productos. Lo que el repartidor ahorre comprando más barato es suyo.
- Market y tienda específica siguen con la tabla por distancia.

### Tema claro / oscuro

- Botón de luna/sol en la barra superior de los paneles y opción Claro / Oscuro / Sistema en el menú del usuario. Se recuerda en el dispositivo. La web pública sigue en tema claro.

### Entrega confirmada por el cliente

- El repartidor toca **«Entregué el pedido»** sin subir foto ni comprobante. El pedido queda en **«Entregado · por confirmar»**.
- El cliente toca **«Sí, lo recibí»** y recién ahí se cierra el pedido y se cobra la comisión. Si responde **«No lo recibí»**, pasa a revisión y el admin decide (confirmar o cancelar).
- Si el cliente no responde en 30 minutos (Configuración: `autoConfirmarMin`), se confirma automáticamente.

### Datos iniciales

- Solo cuentas de prueba (cliente, repartidor, admin) y el primer local real: **Puerto en Llamas by Ala Ruta** (Jr. Puente Grau #281, esquina con Dos de Mayo · -16.624167, -72.712889 · jueves a domingo de 19:00 a 22:30 · 981 157 504) con su carta completa.
- Sin pedidos, reseñas, guía de precios ni solicitudes de ejemplo. La actividad simulada viene apagada.

### Pedir a un local registrado

Al elegir un local con carta se abre su catálogo: ventana flotante centrada en PC y pantalla completa en celular, con categorías para saltar entre secciones. Lo que elijas aparece en **Tu pedido** con cantidades editables; solo queda un campo de **Indicaciones para el repartidor**. El botón «Agregar más productos» vuelve a abrir el catálogo.

### Panel de negocio (rol «negocio»)

1. El dueño crea su cuenta e ingresa a **Registrar mi negocio** (pide sesión). La solicitud llega a **Admin → Negocios nuevos**.
2. Al aprobarla, esa cuenta recibe el rol `negocio` y ve su **Panel de negocio**. Para un local ya existente (por ejemplo Puerto en Llamas), el admin abre **Establecimientos → Editar** y escribe el correo de la cuenta del dueño.
3. En su panel el negocio: confirma pagos y acepta o rechaza pedidos, marca «Pedido listo», edita su menú con fotos y agotados, su horario, abre o cierra por hoy y registra su Yape, Plin o Lemon.

**Pedido a un local con panel:** el cliente paga los productos directo al local (Yape, Plin o Lemon; sin efectivo ni saldo) y toca «Ya pagué» → estado `esperando_local` → el local confirma el pago y acepta → se buscan repartidores, que solo ofertan el envío → entrega normal. Si el local no tiene número de cobro, el pedido sigue el flujo anterior (el repartidor compra).

**Cancelación del cliente:** local con panel → solo mientras el local no acepte. Compra libre o local sin panel → hasta «Camino a recogida» (desde que el repartidor llega al local, ya no).

**Reportes:** el cliente reporta al repartidor y el repartidor al cliente desde el pedido; llegan a **Admin → Reportes** con los contactos de ambos y el botón para suspender la cuenta.

### Pedido en curso: pago, chat y contacto

- **Pago directo sin comprobantes:** el cliente copia el Yape/Plin/Lemon del repartidor, paga y toca **«Ya pagué»**. No envía código ni captura. El repartidor confirma «Sí, recibí el pago» (o «Aún no me llega»).
- **Chat del pedido** entre cliente y repartidor, con respuestas rápidas y contador de no leídos. El administrador lo ve en el detalle del pedido.
- **Llamar y WhatsApp** como botones en todo el sistema.
- **Foto de perfil:** obligatoria para postular como repartidor; se ve en ofertas, pedido y chat.

### Pagos combinados, reemplazo de repartidor y recojo en local
- **Saldo + otro medio**: el cliente puede usar parte (o todo) de su billetera y pagar la diferencia por Yape, Plin, Lemon o efectivo. El saldo se retiene al aprobar la tarifa; lo que falta solo se marca pagado cuando el repartidor lo confirma. Estados de pago: pendiente, parcial, cubierto, verificación, completado, reembolso pendiente, reembolsado, anulado.
- **Tarifa**: el cliente aprueba o rechaza cada propuesta; el local ve la tarifa aprobada y quién recoge.
- **Reemplazo**: un repartidor (o administración) libera el servicio antes de salir del local y el pedido pasa a «Buscando reemplazo» con la misma tarifa; el primero que lo toma, gana. Si el cliente ya pagó al repartidor, se devuelve primero.
- **Recojo en local** (locales con panel): el cliente paga los productos al local, no hay envío ni repartidor; flujo esperando_local → preparando → listo_recojo → entregado. Solo se cancela antes de que el local acepte.
- **Seguimiento**: pantalla en 4 pasos con mapa, repartidor, local, dirección y «Ver orden». El GPS del repartidor se comparte durante la entrega.
- Las operaciones críticas usan transacciones de Firestore; no hay reservas ni cobros duplicados.

### Despliegue de reglas
Publica primero `firestore.rules` (Firebase Console → Firestore → Reglas) y después la web. Las reglas son compatibles con la versión anterior. Conserva las reglas viejas por si necesitas volver atrás. Aún no se probaron en el emulador.

### Market por especialidades y calificaciones

- Cada local tiene hasta 4 especialidades (pollo a la brasa, broaster, chifa, pizzas…) que el admin elige.
- El Market muestra categorías con ícono, ranking «Mejor calificados», orden y filtro de abiertos.
- Al recibir el pedido, el cliente califica al repartidor y al local; la reseña aparece en la página del local.

### Registro de negocios

- En el inicio hay un botón **«¿Tienes un negocio en Camaná?»**, una sección **Para negocios** y enlaces en el menú, el contacto y el pie.
- El dueño llena nombre, rubro, responsable, celular, dirección, horario, **logo y portada** (opcionales) y marca la ubicación. No necesita cuenta.
- La solicitud llega al **panel administrativo → Negocios nuevos** (con contador y aviso en la campana) y el negocio puede enviar el aviso por **WhatsApp al 916 252 754** con un mensaje ya escrito que incluye el enlace de Google Maps del local. El número se cambia en `web/js/config.js` (`adminWhatsapp`).
- Al pulsar **Revisar y aprobar**, se abre el formulario del establecimiento con todos los datos, imágenes y ubicación precargados.
- En producción el aviso por WhatsApp al administrador lo envía una Cloud Function (WhatsApp Business Cloud API), sin depender del usuario.

### Ubicación de locales

Al registrar o editar un local (admin, guía de repartidores y formulario público) hay cuatro formas de marcar la ubicación:
1. **Escribir la dirección**: con Google Maps activo, la busca con la Geocoding API dentro de Camaná y muestra opciones si hay varias. Sin API key, abre Google Maps con esa dirección para copiar el enlace.
2. **Usar mi ubicación** (GPS del celular), ideal estando en el local.
3. **Pegar un enlace largo o coordenadas** copiadas de Google Maps.
4. **Tocar el mapa** para afinar el punto exacto.
Siempre aparece «Confirmar en Google Maps ↗» para verificar el punto.

### Logo y portada

Cada establecimiento puede tener **logo** (cuadrado, se recorta a 256 px) y **portada** (horizontal, 960 × 480 px). Se muestran en el Market del inicio, en el Market del cliente, en la página del local y en el panel. Hoy se guardan reducidas dentro del documento del local; en la fase 2 se suben a Firebase Storage.

### Guía de precios para repartidores

Es distinta del Market y el cliente no la ve. Sirve para cotizar pedidos de **compra libre**:
- El administrador agrega locales en **Guía repartidor** con su teléfono, días y horario, si aceptan pedidos por teléfono y notas, y carga **precios de referencia** por producto. Puede marcar todos los precios como «revisados hoy» después de llamar al local.
- El repartidor busca un producto (por ejemplo «gaseosa 3 L») y ve dónde está más barato, si el local está abierto y su teléfono para pedir y pasar a recoger.
- Al ofertar en una compra libre, la calculadora sugiere productos según lo que pidió el cliente y suma el costo automáticamente.
- En sus entregas de tienda o Market, el repartidor ve el teléfono del local para pedir antes de llegar.

## Estructura de la web

```
web/
├── index.html            Web pública + contenedor de la aplicación
├── css/styles.css        Estilos de la web pública (colores de marca en :root)
├── css/app.css           Estilos de los paneles
├── js/main.js            Web pública: navegación, calculadora, diálogos
├── js/scene3d.js         Escena 3D del inicio (Three.js r128)
├── js/app.js             Aplicación: rutas (#cliente, #repartidor, #admin), sesión, barra lateral
├── js/auth.js            Ingreso, registro y verificación del celular
├── js/config.js          Configuración pública: API key de Google Maps, Map ID, zona
├── js/map.js             Mapas: Google Maps si hay API key; si no, mapa referencial
├── js/location.js        Campo de ubicación: dirección escrita, GPS, enlace de Google Maps o tocar el mapa
├── js/business.js        Formulario público «Registra tu negocio» y aviso por WhatsApp
├── js/ui.js              Utilidades de interfaz
├── js/panels/            cliente.js, repartidor.js, admin.js, common.js
├── js/core/store.js      Elige el backend (Firebase o modo de prueba local) y los datos iniciales
├── js/core/fbstore.js    Conexión con Firebase Auth y Firestore en tiempo real
├── js/core/api.js        Reglas de negocio (fase 2: Cloud Functions)
└── assets/               Logos (ver «Logos»)
```

### Firebase (proyecto `rapidin-87442`)

La web está conectada a Firebase Authentication (correo y contraseña) y Firestore, en el plan gratuito Spark. La configuración está en `web/js/config.js` (no es secreta).

Puesta en marcha (una sola vez):
1. **Authentication → Método de acceso:** habilita *Correo electrónico/contraseña*.
2. **Authentication → Configuración → Dominios autorizados:** agrega `streamsvip.github.io`.
3. **Firestore → Reglas:** pega el contenido de `firestore.rules` y pulsa **Publicar**. Repite cada vez que cambie ese archivo.
4. **Administrador:** tu UID está en `web/js/config.js` (`adminUids`) y en `firestore.rules`. Al ingresar, la web crea sola tu registro en la colección `admins`. Para sumar otro admin, agrega su UID en ambos archivos y vuelve a publicar las reglas.
5. Entra a la web con la cuenta de administrador: en **Resumen** pulsa **Cargar datos iniciales** (comisiones, zonas, Puerto en Llamas y su carta).
6. Si en ese navegador creaste locales con la versión de prueba anterior, el **Resumen** muestra «Locales guardados en este navegador» → **Guardar en Firestore**.

Colecciones: `meta/app` (comisiones, zonas, configuración), `users`, `perfiles` (nombre y foto públicos), `couriers`, `establishments`, `products`, `orders`, `ledger`, `topups`, `withdrawals`, `courierApplications`, `businessApplications`, `proveedores`, `preciosRef`, `auditLog`, `notifications/{uid}/items`.

En Spark los saldos se calculan a partir de las recargas confirmadas, los ajustes y las comisiones de los pedidos entregados; las reglas de `firestore.rules` limitan qué campos puede cambiar cada rol.

**Fase 2 (plan Blaze):** Cloud Functions para comisiones, saldos y asignación de pedidos (cierra los límites de la fase 1: hoy un repartidor podría manipular su propia oferta y los datos de cobro de los repartidores son visibles para usuarios con sesión), verificación del celular por SMS y Storage para fotos, logos y portadas.

## Conectar Google Maps

La web ya está preparada: si `web/js/config.js` tiene una API key, usa Google Maps; si está vacía o la key falla, usa el mapa referencial.

1. En [Google Cloud Console](https://console.cloud.google.com/), usa el mismo proyecto de Firebase (`rapidin-dev`) con la facturación activa.
2. **APIs y servicios → Biblioteca**, habilita:
   - **Maps JavaScript API** (web).
   - **Maps SDK for Android** y **Maps SDK for iOS** (cuando hagamos las apps).
   - **Geocoding API** (para buscar la dirección escrita de un local y ubicarla en el mapa).
   - **Places API (New)** (más adelante, para sugerencias mientras se escribe).
   - **Routes API** (solo la usarán las Cloud Functions para calcular la ruta una vez por pedido).
3. **APIs y servicios → Credenciales → Crear credenciales → Clave de API**. Edítala:
   - **Restricción de aplicación: Sitios web**, agrega `https://streamsvip.github.io/*` y `http://localhost:*/*` (luego tu dominio).
   - **Restricción de API:** solo *Maps JavaScript API* y *Geocoding API* (y *Places API (New)* cuando la usemos).
4. **Google Maps Platform → Administración de mapas → Crear ID de mapa** (tipo JavaScript, vectorial). En **Estilos de mapa** crea un estilo con los colores de RAPIDIN y asócialo a ese ID.
5. **Cuotas:** en *Maps JavaScript API → Cuotas*, pon un límite diario de cargas de mapa (por ejemplo 300 al día) para no salir del uso gratuito mientras pruebas.
6. Pega la key y el Map ID en `web/js/config.js`, sube el cambio a GitHub y listo.

Las vistas reutilizan cada mapa mientras está abierto para no cobrar una carga nueva cada vez que se mueve el repartidor. La vista previa de Claude no puede cargar Google Maps (bloquea scripts externos); pruébalo en GitHub Pages o en tu PC.

## Logos

Copia en `web/assets/` (imágenes cuadradas de 128 × 128 px o más):

| Archivo | Uso |
|---|---|
| `rap.png` | Logo de RAPIDIN |
| `yape.png` | Medio de pago Yape |
| `plin.png` | Medio de pago Plin |
| `lemon.png` | Medio de pago Lemon |
| `wallet.png` | Saldo RAPIDIN |

Si falta alguno, la web muestra una insignia de color con la inicial.

## Ver la web en tu computador

La web usa módulos de JavaScript, así que **no funciona abriendo `index.html` con doble clic**. Hay que servirla:

- **VS Code:** extensión *Live Server* → clic derecho en `web/index.html` → «Open with Live Server».
- **Node.js:** `npx serve web`.
- **Python:** `cd web` y `python -m http.server 8080`, luego abre http://localhost:8080.

## Publicar

- **GitHub Pages:** `.github/workflows/pages.yml` publica la carpeta `web/` en cada cambio a `main`.
- **Firebase Hosting (más adelante):** `firebase.json` ya apunta a `web/` y a `firestore.rules` (`firebase deploy --only firestore:rules` publica las reglas).

## Seguridad

- Nunca subas credenciales al repositorio. `.gitignore` excluye `.env` y claves de servicio.
- La configuración web de Firebase (apiKey, etc.) no es secreta, pero la API key debe quedar restringida por dominio en Google Cloud.
- La contraseña de prueba y los datos simulados existen solo en el modo de prueba local.

## Marca

| Token | Color |
|---|---|
| Naranja principal | `#FF5A1F` |
| Azul noche | `#101C2C` |
| Turquesa | `#20C997` |
| Crema | `#FFF7ED` |
| Blanco | `#FFFFFF` |

Tipografías: Archivo (títulos) y Onest (texto), desde Google Fonts.
