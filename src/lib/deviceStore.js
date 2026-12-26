// A small key-value store on this device (IndexedDB), for study data that has to work without a connection.
const DB_NAME = "hyper-tutor-offline";
const STORE = "records";

let opening = null;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      // The browser can close the database, for example when the student clears site data.
      request.result.onclose = () => { opening = null; };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

/** Runs `work` in one transaction and resolves with the value of the request it returns, once everything is saved. */
async function run(mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = work(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}

export const readRecord = (key) => run("readonly", (store) => store.get(key));

export const writeRecord = (key, value) => run("readwrite", (store) => { store.put(value, key); });

/** Changes one record without losing a change that another tab makes at the same time. */
export const updateRecord = (key, change) =>
  run("readwrite", (store) => {
    const request = store.get(key);
    request.onsuccess = () => store.put(change(request.result), key);
  });

export const deleteRecords = (shouldDelete) =>
  run("readwrite", (store) => {
    const request = store.getAllKeys();
    request.onsuccess = () => request.result.filter(shouldDelete).forEach((key) => store.delete(key));
  });
