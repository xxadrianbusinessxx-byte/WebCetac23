// test-instalar-app.mjs — suite del módulo puro de la guía de instalación de la app de pase de lista (2026-11-28).
//
// QUÉ MIDE: qué guía le toca a cada navegador (iPhone, iPad que se presenta
//   como Mac, Android, computadora, ya instalada) y que cada guía traiga sus
//   pasos y la otra plataforma.
// QUÉ ESCRIBE: nada.
// CÓMO SE EJECUTA: node scripts/test-instalar-app.mjs
import {
  NOMBRE_PLATAFORMA,
  PASOS_INSTALACION,
  otraPlataforma,
  plataformaDe,
} from "../lib/navegacion/instalar-app-puro.ts";

let pasos = 0;
let fallos = 0;
function ok(cond, msg) {
  if (cond) {
    pasos++;
    console.log(`  OK ${msg}`);
  } else {
    fallos++;
    console.log(`  FALLO ${msg}`);
  }
}
const seccion = (t) => console.log(`\n${t}`);

const UA = {
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  iphoneChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0 Mobile/15E148 Safari/604.1",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  android: "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
};
const p = (userAgent, maxTouchPoints = 0, standalone = false) => plataformaDe({ userAgent, maxTouchPoints, standalone });

seccion("Qué guía le toca");
ok(p(UA.iphone, 5) === "ios", "iPhone con Safari → ios");
ok(p(UA.iphoneChrome, 5) === "ios", "iPhone con Chrome → ios (también usa Compartir)");
ok(p(UA.ipad, 5) === "ios", "iPad que se presenta como Mac, con pantalla táctil → ios");
ok(p(UA.ipad, 0) === "escritorio", "una Mac de verdad (sin táctil) → escritorio");
ok(p(UA.android, 5) === "android", "Android → android");
ok(p(UA.windows, 0) === "escritorio", "Windows → escritorio");
ok(p("", 0) === "escritorio", "sin agente de usuario → escritorio");
ok(p(UA.android, 5, true) === "instalada", "ya corre como app → instalada (se va directo a la app)");
ok(p(UA.iphone, 5, true) === "instalada", "en iPhone instalada → instalada");

seccion("Pasos de cada guía");
ok(PASOS_INSTALACION.ios.some((s) => s.includes("Safari")) && PASOS_INSTALACION.ios.some((s) => s.includes("Agregar a inicio")), "iPhone: Safari y «Agregar a inicio»");
ok(PASOS_INSTALACION.android.some((s) => s.includes("Chrome")) && PASOS_INSTALACION.android.some((s) => s.includes("Instalar app")), "Android: Chrome e «Instalar app»");
ok([...PASOS_INSTALACION.ios, ...PASOS_INSTALACION.android].filter((s) => s.includes("cuenta de profesor")).length === 2, "las dos guías terminan entrando con la cuenta de profesor");
ok(otraPlataforma("ios") === "android" && otraPlataforma("android") === "ios", "la otra guía de cada teléfono");
ok(Boolean(NOMBRE_PLATAFORMA.ios && NOMBRE_PLATAFORMA.android), "nombre visible de cada plataforma");

console.log(`\nResultado: ${pasos} pasadas, ${fallos} fallidas`);
if (fallos > 0) process.exit(1);
