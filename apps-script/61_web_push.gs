/* 61_web_push.gs – Mã hóa Web Push (RFC 8291) và khóa VAPID (RFC 8292). Ít khi phải sửa. */

/* ============================ THÔNG BÁO ĐẨY (Web Push · RFC 8291 + VAPID RFC 8292) ============================ */
/* Máy chủ tự mã hóa và ký thông báo bằng JavaScript thuần (không cần dịch vụ ngoài).
 * Khóa VAPID tạo 1 lần, cất trong Script Properties (không nằm trong mã nguồn). */

const PUSH_HOSTS = /^https:\/\/([a-z0-9-]+\.)*(googleapis\.com|mozilla\.com|mozilla\.org|push\.apple\.com|notify\.windows\.com)\//i;
const PUSH_TTL = 24 * 3600;
const PUSH_MORNING_HOUR = 7;

/* ---------- byte, base64url, UTF-8 ---------- */
function u8_(a) { return Array.prototype.map.call(a, (b) => (b + 256) % 256); }
function s8_(a) { return a.map((b) => (b > 127 ? b - 256 : b)); }
function b64u_(bytes) { return Utilities.base64EncodeWebSafe(s8_(bytes)).replace(/=+$/, ''); }
function unb64u_(s) { s = String(s || '').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); while (s.length % 4) s += '='; return u8_(Utilities.base64DecodeWebSafe(s)); }
function utf8_(str) {
  const out = [];
  for (const ch of String(str)) {
    let c = ch.codePointAt(0);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}
function sha256_(bytes) { return u8_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s8_(bytes))); }
function hmac_(key, data) { return u8_(Utilities.computeHmacSha256Signature(s8_(data), s8_(key))); }
function bytesToBig_(b) { let h = '0x'; b.forEach((x) => { h += (x < 16 ? '0' : '') + x.toString(16); }); return BigInt(b.length ? h : '0x0'); }
function bigToBytes_(n, len) { let h = n.toString(16); while (h.length < len * 2) h = '0' + h; const o = []; for (let i = 0; i < len; i++) o.push(parseInt(h.substr(i * 2, 2), 16)); return o; }

/* ---------- Đường cong P-256 (BigInt, tọa độ Jacobian) ---------- */
let EC_ = null;
function ec_() {
  if (EC_) return EC_;
  if (typeof BigInt !== 'function') throw new Error('Máy chủ không hỗ trợ BigInt – không gửi được thông báo');
  const B = (h) => BigInt('0x' + h);
  EC_ = {
    p: B('ffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
    n: B('ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
    b: B('5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b'),
    gx: B('6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
    gy: B('4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5'),
    Z: BigInt(0), O: BigInt(1), T2: BigInt(2), T3: BigInt(3), T4: BigInt(4), T8: BigInt(8),
  };
  return EC_;
}
function mod_(a, m) { const r = a % m; return r < ec_().Z ? r + m : r; }
function powMod_(b, e, m) {
  const E = ec_(); let r = E.O; b = mod_(b, m);
  while (e > E.Z) { if (e & E.O) r = (r * b) % m; b = (b * b) % m; e >>= E.O; }
  return r;
}
function invMod_(a, m) { return powMod_(a, m - ec_().T2, m); }
function jDouble_(P) {
  const E = ec_(), p = E.p;
  if (!P || P[1] === E.Z) return null;
  const [X, Y, Zc] = P;
  const delta = (Zc * Zc) % p, gamma = (Y * Y) % p, beta = (X * gamma) % p;
  const alpha = (E.T3 * mod_(X - delta, p) * ((X + delta) % p)) % p;
  const X3 = mod_(alpha * alpha - E.T8 * beta, p);
  const Z3 = mod_((Y + Zc) * (Y + Zc) - gamma - delta, p);
  const Y3 = mod_(alpha * mod_(E.T4 * beta - X3, p) - E.T8 * ((gamma * gamma) % p), p);
  return [X3, Y3, Z3];
}
function jAdd_(P, Q) {
  const E = ec_(), p = E.p;
  if (!P) return Q; if (!Q) return P;
  const [X1, Y1, Z1] = P, [X2, Y2, Z2] = Q;
  const Z1Z1 = (Z1 * Z1) % p, Z2Z2 = (Z2 * Z2) % p;
  const U1 = (X1 * Z2Z2) % p, U2 = (X2 * Z1Z1) % p;
  const S1 = (Y1 * Z2 % p) * Z2Z2 % p, S2 = (Y2 * Z1 % p) * Z1Z1 % p;
  const H = mod_(U2 - U1, p), r = mod_(E.T2 * (S2 - S1), p);
  if (H === E.Z) return r === E.Z ? jDouble_(P) : null;
  const I = (E.T4 * H * H) % p, J = (H * I) % p, V = (U1 * I) % p;
  const X3 = mod_(r * r - J - E.T2 * V, p);
  const Y3 = mod_(r * mod_(V - X3, p) - E.T2 * S1 * J, p);
  const Z3 = mod_(((Z1 + Z2) * (Z1 + Z2) - Z1Z1 - Z2Z2) * H, p);
  return [X3, Y3, Z3];
}
function ecMul_(k, P) {
  const E = ec_();
  let R = null; const bits = k.toString(2);
  const J = [P[0], P[1], E.O];
  for (let i = 0; i < bits.length; i++) { R = jDouble_(R); if (bits.charAt(i) === '1') R = jAdd_(R, J); }
  if (!R) throw new Error('Điểm vô cực');
  const zi = invMod_(R[2], E.p), zi2 = (zi * zi) % E.p;
  return [(R[0] * zi2) % E.p, (R[1] * ((zi2 * zi) % E.p)) % E.p];
}
function ecPoint_(bytes) {
  const E = ec_();
  if (bytes.length !== 65 || bytes[0] !== 4) throw new Error('Khóa thiết bị không hợp lệ');
  const x = bytesToBig_(bytes.slice(1, 33)), y = bytesToBig_(bytes.slice(33));
  const lhs = (y * y) % E.p, rhs = mod_(x * x % E.p * x - E.T3 * x + E.b, E.p);
  if (lhs !== rhs) throw new Error('Khóa thiết bị không nằm trên đường cong P-256');
  return [x, y];
}
function ecEncode_(P) { return [4].concat(bigToBytes_(P[0], 32), bigToBytes_(P[1], 32)); }
function ecKeygen_() {
  const E = ec_();
  let d = E.Z;
  while (d === E.Z || d >= E.n) d = bytesToBig_(randBytes_(32));
  return { d: d, pub: ecEncode_(ecMul_(d, [E.gx, E.gy])) };
}
/** ECDSA P-256 + SHA-256, k tất định theo RFC 6979. Trả về r||s (64 byte). */
function ecdsaSign_(msg, d) {
  const E = ec_(), n = E.n;
  const h = sha256_(msg), e = mod_(bytesToBig_(h), n);
  const x = bigToBytes_(d, 32), h1 = bigToBytes_(e, 32);
  let V = new Array(32).fill(1), K = new Array(32).fill(0);
  K = hmac_(K, V.concat([0], x, h1)); V = hmac_(K, V);
  K = hmac_(K, V.concat([1], x, h1)); V = hmac_(K, V);
  for (;;) {
    V = hmac_(K, V);
    const k = bytesToBig_(V);
    if (k > E.Z && k < n) {
      const r = mod_(ecMul_(k, [E.gx, E.gy])[0], n);
      if (r !== E.Z) {
        const s = (invMod_(k, n) * ((e + r * d) % n)) % n;
        if (s !== E.Z) return bigToBytes_(r, 32).concat(bigToBytes_(s, 32));
      }
    }
    K = hmac_(K, V.concat([0])); V = hmac_(K, V);
  }
}

/* ---------- AES-128-GCM (chỉ mã hóa) ---------- */
let AES_ = null;
function aesTables_() {
  if (AES_) return AES_;
  const sbox = new Array(256), x2 = (a) => ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff;
  let p = 1, q = 1;
  do {
    p = p ^ ((p << 1) & 0xff) ^ (p & 0x80 ? 0x1b : 0);
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xff; if (q & 0x80) q ^= 0x09;
    const s = q ^ ((q << 1) | (q >> 7)) & 0xff ^ ((q << 2) | (q >> 6)) & 0xff ^ ((q << 3) | (q >> 5)) & 0xff ^ ((q << 4) | (q >> 4)) & 0xff;
    sbox[p] = (s ^ 0x63) & 0xff;
  } while (p !== 1);
  sbox[0] = 0x63;
  AES_ = { sbox: sbox, x2: x2 };
  return AES_;
}
function aesExpand_(key) {
  const { sbox } = aesTables_();
  const w = key.slice(); let rcon = 1;
  for (let i = 16; i < 176; i += 4) {
    let t = w.slice(i - 4, i);
    if (i % 16 === 0) { t = [sbox[t[1]] ^ rcon, sbox[t[2]], sbox[t[3]], sbox[t[0]]]; rcon = ((rcon << 1) ^ (rcon & 0x80 ? 0x1b : 0)) & 0xff; }
    for (let j = 0; j < 4; j++) w.push(w[i - 16 + j] ^ t[j]);
  }
  return w;
}
function aesBlock_(w, inp) {
  const { sbox, x2 } = aesTables_();
  let s = inp.map((b, i) => b ^ w[i]);
  for (let r = 1; r <= 10; r++) {
    s = s.map((b) => sbox[b]);
    s = [s[0], s[5], s[10], s[15], s[4], s[9], s[14], s[3], s[8], s[13], s[2], s[7], s[12], s[1], s[6], s[11]];
    if (r < 10) {
      const m = [];
      for (let c = 0; c < 4; c++) {
        const a0 = s[4 * c], a1 = s[4 * c + 1], a2 = s[4 * c + 2], a3 = s[4 * c + 3];
        m.push(x2(a0) ^ x2(a1) ^ a1 ^ a2 ^ a3, a0 ^ x2(a1) ^ x2(a2) ^ a2 ^ a3, a0 ^ a1 ^ x2(a2) ^ x2(a3) ^ a3, x2(a0) ^ a0 ^ a1 ^ a2 ^ x2(a3));
      }
      s = m;
    }
    s = s.map((b, i) => b ^ w[16 * r + i]);
  }
  return s;
}
function gfMul_(X, Y) {
  const E = ec_();
  const R = BigInt('0xe1000000000000000000000000000000');
  let Z = E.Z, V = Y;
  for (let i = 127; i >= 0; i--) {
    if ((X >> BigInt(i)) & E.O) Z ^= V;
    V = (V & E.O) ? (V >> E.O) ^ R : V >> E.O;
  }
  return Z;
}
function aesGcm_(key, iv, plain) {
  const w = aesExpand_(key);
  const H = bytesToBig_(aesBlock_(w, new Array(16).fill(0)));
  const ctr = (i) => iv.concat(bigToBytes_(BigInt(i), 4));
  const out = [];
  for (let off = 0, i = 2; off < plain.length; off += 16, i++) {
    const ks = aesBlock_(w, ctr(i));
    plain.slice(off, off + 16).forEach((b, j) => out.push(b ^ ks[j]));
  }
  let S = ec_().Z;
  for (let off = 0; off < out.length; off += 16) {
    const blk = out.slice(off, off + 16); while (blk.length < 16) blk.push(0);
    S = gfMul_(S ^ bytesToBig_(blk), H);
  }
  S = gfMul_(S ^ bytesToBig_(bigToBytes_(ec_().Z, 8).concat(bigToBytes_(BigInt(out.length * 8), 8))), H);
  const ek0 = aesBlock_(w, ctr(1));
  const tag = bigToBytes_(S, 16).map((b, j) => b ^ ek0[j]);
  return out.concat(tag);
}

/* ---------- Mã hóa nội dung thông báo (aes128gcm, RFC 8291) ---------- */
function hkdf_(salt, ikm, info, len) { const prk = hmac_(salt, ikm); return hmac_(prk, info.concat([1])).slice(0, len); }
function pushEncrypt_(sub, plainBytes) {
  const ua = unb64u_(sub.p256dh), auth = unb64u_(sub.auth);
  const uaPt = ecPoint_(ua);
  const as = ecKeygen_();
  const shared = bigToBytes_(ecMul_(as.d, uaPt)[0], 32);
  const ikm = hkdf_(auth, shared, utf8_('WebPush: info').concat([0], ua, as.pub), 32);
  const salt = randBytes_(16);
  const cek = hkdf_(salt, ikm, utf8_('Content-Encoding: aes128gcm').concat([0]), 16);
  const nonce = hkdf_(salt, ikm, utf8_('Content-Encoding: nonce').concat([0]), 12);
  const body = aesGcm_(cek, nonce, plainBytes.concat([2]));
  return salt.concat([0, 0, 16, 0], [65], as.pub, body);
}

/* ---------- Khóa VAPID ---------- */
function vapid_() {
  const P = props_();
  let d = P.getProperty('PUSH_VAPID_D'), pub = P.getProperty('PUSH_VAPID_PUB');
  if (!d || !pub) {
    const k = ecKeygen_();
    d = k.d.toString(16); pub = b64u_(k.pub);
    P.setProperty('PUSH_VAPID_D', d); P.setProperty('PUSH_VAPID_PUB', pub);
  }
  return { d: BigInt('0x' + d), pub: pub };
}
function vapidHeader_(endpoint, keys, cache) {
  const aud = endpoint.match(/^https:\/\/[^/]+/)[0];
  if (cache[aud]) return cache[aud];
  const enc = (o) => b64u_(utf8_(JSON.stringify(o)));
  const sub = String(setting_('push_contact') || 'https://vaeco-atvsld-sag.netlify.app');
  const unsigned = enc({ typ: 'JWT', alg: 'ES256' }) + '.' + enc({ aud: aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: sub });
  const jwt = unsigned + '.' + b64u_(ecdsaSign_(utf8_(unsigned), keys.d));
  cache[aud] = 'vapid t=' + jwt + ', k=' + keys.pub;
  return cache[aud];
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_61_web_push_() { return '4.2.0'; }
