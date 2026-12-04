/* IndexedDB – dữ liệu trên máy (chạy được khi mất mạng)
 *  kv       : phiên đăng nhập, danh mục (master), cài đặt máy
 *  hosos    : hồ sơ ca đang làm trên máy
 *  records  : kết quả từng mục (Pass/Fail/NIL)
 *  findings : phát hiện + ảnh đã nén chờ gửi
 *  cache    : ảnh tải từ máy chủ để xem lại
 */
(function () {
  'use strict';
  const NAME = 'vaeco_atvsld_sag';
  const VER = 1;
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('hosos')) db.createObjectStore('hosos', { keyPath: 'hoso_id' });
        if (!db.objectStoreNames.contains('records')) {
          const s = db.createObjectStore('records', { keyPath: 'record_id' });
          s.createIndex('hoso', 'hoso_id');
        }
        if (!db.objectStoreNames.contains('findings')) {
          const s = db.createObjectStore('findings', { keyPath: 'finding_id' });
          s.createIndex('hoso', 'hoso_id');
        }
        if (!db.objectStoreNames.contains('cache')) db.createObjectStore('cache', { keyPath: 'key' });
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { db.close(); location.reload(); };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    });
    return dbp;
  }

  async function run(store, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      let out;
      const r = fn(s);
      if (r && 'onsuccess' in r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('Giao dịch bị hủy'));
    });
  }

  window.DB = {
    open,
    get: (st, k) => run(st, 'readonly', (s) => s.get(k)),
    put: (st, v) => run(st, 'readwrite', (s) => s.put(v)),
    del: (st, k) => run(st, 'readwrite', (s) => s.delete(k)),
    all: (st) => run(st, 'readonly', (s) => s.getAll()),
    byIndex: (st, idx, v) => run(st, 'readonly', (s) => s.index(idx).getAll(v)),
    clear: (st) => run(st, 'readwrite', (s) => s.clear()),
    putMany: (st, rows) => run(st, 'readwrite', (s) => { rows.forEach((r) => s.put(r)); }),
    kvGet: async (k) => { const r = await run('kv', 'readonly', (s) => s.get(k)); return r ? r.value : undefined; },
    kvSet: (k, v) => run('kv', 'readwrite', (s) => s.put({ key: k, value: v })),
  };
})();
