/* JetFill — docStore.js  (ES module, imported by background.js)
 *
 * Stores the user's resume file and certificates locally in IndexedDB. We use
 * IndexedDB rather than chrome.storage so the files can be megabytes, not
 * kilobytes, and remain on the user's device.
 *
 * Schema (object store "docs"):
 *   { id, kind: "resume" | "cert", name, type, size, blob, addedAt }
 */

const DB_NAME = "jetfill-docs";
const STORE = "docs";

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function genId() {
  return "doc_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
}

export async function addDoc({ name, type, blob, kind }) {
  const db = await openDB();
  const doc = {
    id: genId(), name, type,
    kind: kind || "cert", size: blob.size, blob, addedAt: Date.now()
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(doc);
    tx.oncomplete = () => resolve(doc.id);
    tx.onerror = () => reject(tx.error);
  });
}

// List entries WITHOUT the blob — small payload for UI listings.
export async function listDocs() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => {
      const items = (req.result || []).map(({ blob, ...rest }) => rest);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

// All docs WITH blobs — used at fill time.
export async function getAllWithBlobs() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteDoc(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// "Resume" is single-slot — replace any existing one.
export async function setResumeFile({ name, type, blob }) {
  const all = await getAllWithBlobs();
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    all.filter((d) => d.kind === "resume").forEach((d) => store.delete(d.id));
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  return addDoc({ name, type, blob, kind: "resume" });
}
