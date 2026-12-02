// 录音分片即时落盘（IndexedDB）
// 目的：每秒一片写进本地库，页面被杀 / 刷新 / 崩溃也能把已录的部分捞回来。
// 以前分片只存在 JS 内存数组里，页面一重载就全没了。

const DB_NAME = 'pipeqc-rec.v1';
const CHUNKS = 'chunks';
const META = 'meta';

let dbPromise = null;

function openDb() {
  return new Promise((resolve, reject) => {
    let req;
    try { req = indexedDB.open(DB_NAME, 1); } catch (e) { reject(e); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CHUNKS)) {
        const s = db.createObjectStore(CHUNKS, { keyPath: 'id', autoIncrement: true });
        s.createIndex('sid', 'sid', { unique: false });
      }
      if (!db.objectStoreNames.contains(META)) {
        db.createObjectStore(META, { keyPath: 'sid' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function db() {
  if (!dbPromise) {
    dbPromise = openDb().catch(e => { dbPromise = null; throw e; });
  }
  return dbPromise;
}

function run(store, mode, fn) {
  return db().then(d => new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    let out;
    const req = fn(t.objectStore(store));
    if (req) req.onsuccess = () => { out = req.result; };
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

// 写入一片。失败只吞掉，不能因为存储问题把录音主流程打断。
export async function putChunk(sid, seq, blob) {
  try {
    await run(CHUNKS, 'readwrite', s => s.add({ sid, seq, size: blob.size, blob }));
    return true;
  } catch (e) {
    return false;
  }
}

export async function setMeta(sid, patch) {
  try {
    const old = await getMeta(sid);
    const next = Object.assign({ sid }, old || {}, patch);
    await run(META, 'readwrite', s => s.put(next));
    return next;
  } catch (e) {
    return null;
  }
}

export async function getMeta(sid) {
  try {
    return await run(META, 'readonly', s => s.get(sid));
  } catch (e) {
    return null;
  }
}

export async function allMeta() {
  try {
    const rows = await run(META, 'readonly', s => s.getAll());
    return Array.isArray(rows) ? rows : [];
  } catch (e) {
    return [];
  }
}

export async function chunksOf(sid) {
  try {
    const rows = await run(CHUNKS, 'readonly', s => s.index('sid').getAll(IDBKeyRange.only(sid)));
    const list = Array.isArray(rows) ? rows : [];
    list.sort((a, b) => (a.seq || 0) - (b.seq || 0));
    return list;
  } catch (e) {
    return [];
  }
}

export async function bytesOf(sid) {
  const list = await chunksOf(sid);
  return list.reduce((n, r) => n + (r.size || 0), 0);
}

export async function countOf(sid) {
  const list = await chunksOf(sid);
  return list.length;
}

// 未完成的录音：录到一半、还没导出成文件的那些
export async function pendingSessions() {
  const metas = await allMeta();
  const out = [];
  for (const m of metas) {
    if (m.state !== 'recording' && m.state !== 'stopped') continue;
    const bytes = await bytesOf(m.sid);
    if (!bytes) continue;
    out.push(Object.assign({}, m, { bytes }));
  }
  out.sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
  return out;
}

export async function loadSession(sid) {
  const meta = await getMeta(sid);
  const rows = await chunksOf(sid);
  if (!rows.length) return null;
  const type = (meta && meta.mime) || 'audio/mp4';
  const blob = new Blob(rows.map(r => r.blob), { type });
  const startedAt = (meta && meta.startedAt) || 0;
  const endedAt = (meta && meta.endedAt) || 0;
  const duration = startedAt ? Math.max(0, ((endedAt || Date.now()) - startedAt) / 1000) : 0;
  return { blob, type, duration, marks: (meta && meta.marks) || [], meta };
}

export async function dropSession(sid) {
  try {
    const rows = await chunksOf(sid);
    await db().then(d => new Promise((resolve, reject) => {
      const t = d.transaction([CHUNKS, META], 'readwrite');
      const cs = t.objectStore(CHUNKS);
      rows.forEach(r => cs.delete(r.id));
      t.objectStore(META).delete(sid);
      t.oncomplete = resolve;
      t.onerror = () => reject(t.error);
    }));
    return true;
  } catch (e) {
    return false;
  }
}

// 清掉太老的残留（超过 3 天），避免占地方
export async function sweepOld(maxAgeMs) {
  const age = maxAgeMs || 3 * 24 * 3600 * 1000;
  const metas = await allMeta();
  const now = Date.now();
  for (const m of metas) {
    if (!m.startedAt || now - m.startedAt > age) await dropSession(m.sid);
  }
}
