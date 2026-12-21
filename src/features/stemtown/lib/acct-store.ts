import type { AcctOptions } from "./cost-accounting-import";

/* Lưu file kế toán import gần nhất của từng tài khoản (IndexedDB trên trình duyệt).
   Khi gắn hệ thống thật, thay 3 hàm này bằng API lưu file theo user. */
const DB = "stemtown-acct";
const STORE = "files";

export type SavedAcct = { name: string; savedAt: number; opt: AcctOptions; buf: ArrayBuffer };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const rq = indexedDB.open(DB, 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore(STORE);
    rq.onsuccess = () => resolve(rq.result);
    rq.onerror = () => reject(rq.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const rq = fn(db.transaction(STORE, mode).objectStore(STORE));
    rq.onsuccess = () => (db.close(), resolve(rq.result));
    rq.onerror = () => (db.close(), reject(rq.error));
  });
}

export async function loadAcct(userId: string): Promise<SavedAcct | null> {
  try {
    return ((await tx("readonly", (s) => s.get(userId))) as SavedAcct | undefined) ?? null;
  } catch {
    return null;
  }
}
export async function saveAcct(userId: string, v: SavedAcct): Promise<boolean> {
  try {
    await tx("readwrite", (s) => s.put(v, userId));
    return true;
  } catch {
    return false;
  }
}
export async function clearAcct(userId: string): Promise<void> {
  try {
    await tx("readwrite", (s) => s.delete(userId));
  } catch {
    /* bỏ qua */
  }
}
