/* lib/nhac_ca.js – Nhắc theo ca khi app đang mở (v4.14): âm thanh riêng + rung + thẻ báo trên đầu màn hình.
 *  D vào ca · C đến lượt buổi chiều (chỉ SAG, 5 giờ sau khi vào ca) · K còn 60 phút hết ca · R còn 30 phút hết ca (đỏ, tiếng gấp).
 *  App tự tính giờ từ phân công của mình nên chạy được cả khi mất mạng và khi máy chủ chưa gửi loại nhắc này.
 *  App đã đóng: máy chủ gửi thông báo đẩy (shiftReminder, 90_cai_dat.gs). Trình duyệt không cho thông báo đẩy dùng âm thanh riêng, máy tự kêu tiếng của máy.
 *  Hai đường trùng nhau thì chỉ kêu một lần: khóa "<ngày>|<loại>" ở localStorage, sw.js hỏi app trước khi hiện thông báo. */
'use strict';

const NHAC = {
  ORDER: 'DCKR', // trùng giờ thì chỉ báo loại đứng sau
  SOUND: { go: './js/am-thanh/go.mp3', gap: './js/am-thanh/gap.mp3' },
  LATE: 10 * 60000, // mở app trễ hơn mốc quá 10 phút thì thôi (riêng R báo đến lúc hết ca)
  buf: {}, ctx: null, src: null, wait: null, hideT: 0, busy: false,

  /** Các mốc nhắc của một phân công: [{ kind, at, to }] (ms). startedAt: cho mã ca không có giờ. */
  marks(asg, startedAt) {
    const w = phaseWindow(asg, startedAt), out = [];
    const day0 = w.open.D, end = w.span ? day0 + w.span[1] * 60000 : null;
    const add = (kind, at, to) => { if (at && (!end || at < end) && at < w.close) out.push({ kind, at, to: Math.min(to, end || to, w.close) }); };
    if (w.span) add('D', day0 + w.span[0] * 60000, day0 + w.span[0] * 60000 + this.LATE);
    if (asg.branch === 'SAG') add('C', w.open.K, w.open.K + this.LATE);
    if (end) {
      add('K', end - 60 * 60000, end - 60 * 60000 + this.LATE);
      add('R', end - 30 * 60000, end);
    }
    return out;
  },
  text(kind, list, now) {
    const a = list[0], brs = ['SAG', 'ATVSLD'].filter((b) => list.some((x) => x.branch === b)).map((b) => BR[b]).join(' & ');
    const body = `Ca ${a.work_code} · ${fmtDate(a.shift_date)}`;
    if (kind === 'K' || kind === 'R') {
      const w = phaseWindow(a), left = Math.max(1, Math.ceil((w.open.D + w.span[1] * 60000 - now) / 60000));
      return { title: `Còn ${left} phút hết ca`, body: `${kind === 'R' ? 'Chưa nộp' : 'Kiểm tra lại'} checklist ${brs}. Làm nốt và ký xác nhận.` };
    }
    if (kind === 'C') return { title: 'Đến lượt 2 của checklist SAG', body: `Chấm phần ${BUOI.C} · ${body}` };
    return { title: `Đã vào ca, mở checklist ${brs}`, body };
  },

  done(key) { try { return !!JSON.parse(localStorage.getItem('nhac_da') || '{}')[key]; } catch (e) { return false; } },
  mark(keys) {
    let o = {};
    try { o = JSON.parse(localStorage.getItem('nhac_da') || '{}'); } catch (e) { o = {}; }
    const now = Date.now();
    Object.keys(o).forEach((k) => { if (now - o[k] > 3 * 864e5) delete o[k]; });
    keys.forEach((k) => { o[k] = now; });
    try { localStorage.setItem('nhac_da', JSON.stringify(o)); } catch (e) { /* bỏ qua */ }
  },

  /** Quét 10 giây một lần: có mốc vừa đến thì báo. */
  async check() {
    if (this.busy || !S.token || !S.user) return;
    this.busy = true;
    try {
      const now = Date.now(), by = {};
      for (const a of S.master.my || []) {
        if (Math.abs(new Date(a.shift_date + 'T12:00:00').getTime() - now) > 2 * 864e5) continue;
        const p = shiftSpan(a.work_code) ? null : await DB.get('phieus', a.asg_id);
        this.marks(a, (p && p.started_at) || a.started_at).forEach((m) => {
          if (now < m.at || now >= m.to) return;
          const d = (by[a.shift_date] = by[a.shift_date] || {});
          (d[m.kind] = d[m.kind] || []).push(a);
        });
      }
      for (const date of Object.keys(by).sort()) {
        const kinds = [...this.ORDER].filter((k) => by[date][k]);
        const fresh = kinds.filter((k) => !this.done(date + '|' + k));
        if (!fresh.length) continue;
        const kind = fresh[fresh.length - 1];
        const list = [];
        for (const a of by[date][kind]) { const p = await DB.get('phieus', a.asg_id); if (((p && p.status) || a.status) !== 'submitted') list.push(a); }
        if (!list.length) continue;
        if (this.done(date + '|' + kind)) continue; // tab khác vừa báo
        this.mark(kinds.map((k) => date + '|' + k));
        this.fire(Object.assign({ kind, date }, this.text(kind, list, now)));
      }
    } catch (e) { /* lần quét sau thử lại */ } finally { this.busy = false; }
  },

  /** Thông báo đẩy tới lúc app đang mở (sw.js hỏi qua). Trả true nếu app đã báo rồi hoặc báo ngay bây giờ. */
  fromPush(d) {
    if (!S.token || !S.user || !d || !this.ORDER.includes(d.kind) || !d.date) return false;
    const key = d.date + '|' + d.kind;
    if (!this.done(key)) { this.mark([key]); this.fire(d, true); }
    return true;
  },

  async fire(d, pushed) {
    this.show(d);
    if (navigator.vibrate) { try { navigator.vibrate([60, 80, 60]); } catch (e) { /* bỏ qua */ } }
    const heard = await this.play(d.kind === 'R' ? 'gap' : 'go');
    if (document.hidden && !pushed) this.notify(d, heard);
  },
  /** App đang chạy nền (chưa bị máy đóng): hiện thêm thông báo của máy. Cùng tag với máy chủ nên không hiện hai cái. */
  async notify(d, heard) {
    try {
      if (WEB_DOI.on || !('Notification' in window) || Notification.permission !== 'granted') return;
      const reg = await PUSH.reg();
      if (reg) reg.active.postMessage({ type: 'nhac', d: Object.assign({ tag: `nhac-${d.date}-${d.kind}`, url: './?date=' + d.date }, d), silent: heard });
    } catch (e) { /* bỏ qua */ }
  },

  /* ---------- âm thanh ---------- */
  /** Trình duyệt chỉ cho phát tiếng sau khi người dùng đã chạm vào trang: mở khóa ở lần chạm đầu. */
  unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!this.ctx) { this.ctx = new AC(); Object.keys(this.SOUND).forEach((k) => this.load(k)); }
    const go = () => { const w = this.wait; this.wait = null; if (w && Date.now() - w.at < 120000 && !$('#nhacCa').hidden) this.play(w.name); };
    if (this.ctx.state === 'running') go(); else this.ctx.resume().then(go).catch(() => {});
  },
  async load(k) {
    if (this.buf[k]) return this.buf[k];
    const b = await (await fetch(this.SOUND[k])).arrayBuffer();
    return (this.buf[k] = await new Promise((ok, no) => this.ctx.decodeAudioData(b, ok, no)));
  },
  /** true = đã kêu */
  async play(name) {
    this.stop();
    if ((typeof NGHE !== 'undefined' && NGHE.rec) || $('.mic-wrap.on')) return false; // đang ghi âm finding: không chen tiếng vào
    try {
      if (this.ctx && this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 400))]);
      if (!this.ctx || this.ctx.state !== 'running') { this.wait = { name, at: Date.now() }; return false; }
      const s = this.ctx.createBufferSource();
      s.buffer = await this.load(name);
      s.connect(this.ctx.destination);
      s.start();
      this.src = s;
      return true;
    } catch (e) { return false; }
  },
  stop() { if (this.src) { try { this.src.stop(); } catch (e) { /* đã hết */ } this.src = null; } },

  /* ---------- thẻ báo ---------- */
  show(d) {
    const el = $('#nhacCa'), red = d.kind === 'R';
    el.className = 'nhac-ca' + (red ? ' red' : '');
    el.innerHTML = `<div class="nc-ic" aria-hidden="true"><svg viewBox="0 0 24 24">${red || d.kind === 'K' ? '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>' : '<rect x="5" y="4.5" width="14" height="16" rx="2.5"/><path d="M9 4.5h6M8.8 13l2.3 2.3 4.3-4.6"/>'}</svg></div>
      <div class="nc-tx"><b>${esc(d.title)}</b><span>${esc(d.body)}</span></div>
      <button class="nc-x" type="button" aria-label="Đóng">✕</button>
      <button class="nc-go" type="button">Mở checklist</button>`;
    el.hidden = false;
    $('.nc-x', el).addEventListener('click', () => this.hide());
    $('.nc-go', el).addEventListener('click', () => { this.hide(); openDateFromPush(d.date); });
    clearTimeout(this.hideT);
    this.sticky = red;
    this.arm();
  },
  /** Thẻ xanh tự ẩn sau 20 giây người dùng nhìn thấy; thẻ đỏ giữ đến khi bấm. */
  arm() { clearTimeout(this.hideT); if (!this.sticky && !document.hidden) this.hideT = setTimeout(() => this.hide(), 20000); },
  hide() { clearTimeout(this.hideT); this.stop(); this.wait = null; $('#nhacCa').hidden = true; },

  start() {
    ['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, () => this.unlock(), { capture: true, passive: true }));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { this.check(); if (!$('#nhacCa').hidden) this.arm(); } });
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (ev) => {
        if (ev.data && ev.data.type === 'nhac' && ev.ports[0]) ev.ports[0].postMessage({ ok: this.fromPush(ev.data.d), seen: !document.hidden });
      });
    }
    setInterval(() => this.check(), 10000);
  },
};
