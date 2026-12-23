// Conexión con Firebase por WebSocket. Se empaqueta en ../firebase.js (ver LEEME.md).
// Antes iba por REST + EventSource, y cada página gastaba una de las seis conexiones
// que el navegador permite por servidor: con varias abiertas, dejaban de responder.
import { initializeApp } from "firebase/app";
import { initializeAuth, signInAnonymously, indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence } from "firebase/auth";
import { getDatabase, ref, onValue, set, update, get, remove, goOffline, goOnline } from "firebase/database";

window.crearFirebase = (apiKey, databaseURL, raiz, nombre) => {
  const app = initializeApp({ apiKey, databaseURL }, nombre);
  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence] });
  const db = getDatabase(app), nodo = sub => ref(db, raiz + sub);
  let dentro = null;
  // Sin red se reintenta; con sesión guardada entra sin preguntar nada.
  const entrar = () => dentro ||= (async () => {
    for (let n = 0; ; n++) {
      try { await auth.authStateReady(); if (!auth.currentUser) await signInAnonymously(auth); return; }
      catch { await new Promise(ok => setTimeout(ok, Math.min(15000, 1000 * 2 ** n))); }
    }
  })();
  return {
    red: si => si ? goOnline(db) : goOffline(db),
    async pedir(metodo, sub, valor) {
      await entrar();
      if (metodo === "GET") return (await get(nodo(sub))).val();
      return metodo === "PATCH" ? update(nodo(sub), valor) : metodo === "PUT" ? set(nodo(sub), valor) : remove(nodo(sub));
    },
    async escuchar(alCambiar, alEstado, alDesfase) {
      await entrar();
      onValue(ref(db, ".info/connected"), s => alEstado(!!s.val()));
      onValue(ref(db, ".info/serverTimeOffset"), s => alDesfase(s.val() || 0));
      const oir = () => onValue(nodo(""), s => { const v = s.val() || {}; Promise.resolve().then(() => alCambiar(v)); },
        () => setTimeout(oir, 5000));
      oir();
    },
  };
};
