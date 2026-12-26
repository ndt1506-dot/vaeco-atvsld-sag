"""Tạo js/lib/ngu_canh.bin: bảng tần suất chuỗi 2-3 chữ tiếng Việt cho bộ nghe trên máy (js/lib/nghe_may.js, lớp NguCanh).

Chỉ chạy lại khi muốn đổi nguồn chữ, thêm câu kiểu finding hoặc đổi dung lượng; sửa app bình thường thì không cần.

    pip install numpy
    python3 tools/tao_ngu_canh.py <thư mục tạm>     (khoảng 2,5 GB đĩa, 8 GB bộ nhớ, 10 phút trên máy 4 nhân)

Ba nguồn chữ, trộn theo khối lượng NANG:
  - bài viết trên web: mC4 tiếng Việt (huggingface.co/datasets/allenai/c4, giấy phép ODC-BY 1.0), 8 file;
  - riêng các bài về an toàn lao động, bảo dưỡng, nhà xưởng, lọc theo TU_KHOA từ 22 file của cùng kho;
  - câu kiểu finding ghép từ tools/cau_finding.txt và chữ trong checklist của app (js/core/hang_muc.js).
File kết quả chỉ có tần suất chữ, không có bài viết. Chạy xong thì sửa dòng NGU_CANH trong js/lib/nghe_worker.js theo số script in ra
(máy đã cài tự tải lại đúng file này), rồi chạy: node tests/nghe_may.test.js
"""
import collections
import gzip
import hashlib
import itertools
import json
import os
import random
import re
import struct
import subprocess
import sys
import unicodedata
from multiprocessing import Pool

import numpy as np

GOC = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
URL = 'https://huggingface.co/datasets/allenai/c4/resolve/1588ec454efa1a09f29cd18ddd04fe05fc8653a2/multilingual/c4-vi.tfrecord-%05d-of-01024.json.gz'
MOI_BAI = list(range(0, 680, 97))
CHU_DE = MOI_BAI + list(range(776, 1000, 97)) + list(range(50, 1024, 97))
NANG = {'web': 1, 'chu_de': 1, 'finding': 1}   # tổng số chữ của mỗi nguồn sau khi quy đổi, so với nguồn web
BOT = {'web': (1, 1), 'chu_de': (1, 3), 'finding': (1, 1)}  # bỏ chuỗi 2 / 3 chữ gặp ít hơn mức này trong từng nguồn
SO_TU_KHOA = 3                      # bài có từ 3 từ khóa khác nhau trở lên là đúng chủ đề
TU_KHOA = re.compile(
    'an toàn lao động|bảo hộ lao động|vệ sinh lao động|vệ sinh công nghiệp|tai nạn lao động|nhà xưởng|phân xưởng|khu vực làm việc'
    '|nơi làm việc|giẻ lau|bình chữa cháy|phòng cháy|bảo dưỡng|bảo trì|kỹ thuật viên|tàu bay|sửa chữa|dầu mỡ|dầu nhớt|thủy lực|tua vít'
    '|cờ lê|mỏ lết|thang nâng|xe nâng|cầu trục|rò rỉ|han gỉ|rỉ sét|ổ cắm|dây điện|hóa chất|găng tay|mũ bảo hộ|kính bảo hộ|dụng cụ'
    '|trơn trượt|thiết bị điện|bám bẩn|bụi bẩn')
TU_THEM = 'sag fod apu gse ppe vaeco hangar dock panel airbus boeing viber zalo'.split()  # chữ không phải âm tiết tiếng Việt
MIN_2, MIN_3 = 5, 8                 # bỏ chuỗi 2 / 3 chữ hiếm hơn mức này (sau khi trộn)
GIU_2, GIU_3 = 80, 300              # bỏ chuỗi mà suy từ chuỗi ngắn hơn cũng ra gần đúng (số càng lớn, file càng nhỏ)
LUI_2, LUI_3 = 1.2, 0.9             # giống nghe_may.js
B = 1 << 13                         # số chữ tối đa trong danh sách
RANH, LA = 0, 1                     # số hiệu của ranh giới câu, chữ lạ

CO_DAU = re.compile('[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]')
TACH = re.compile(r'[^\W\d_]+|\d+|[.!?;:\n()"…•|]')
KIEU_CU = dict(x.split() for x in 'oà òa,oá óa,oả ỏa,oã õa,oạ ọa,oè òe,oé óe,oẻ ỏe,oẽ õe,oẹ ọe,uỳ ùy,uý úy,uỷ ủy,uỹ ũy,uỵ ụy'.split(','))
AM_TIET = re.compile(
    '^(ngh|ng|nh|kh|gh|gi|ph|th|tr|ch|qu|[bcdđghklmnprstvx])?'
    '(oa|oă|oe|uâ|uê|uơ|uya|uyê|uy|iê|ia|yê|ya|uô|ua|ươ|ưa|oo|[aăâeêioôơuưy])(ch|ng|nh|[cmnptiyou])?$')


def dau_cu(w):
    """Đặt dấu kiểu cũ như trong app: hoá -> hóa (giữ quý)."""
    e = w[-2:]
    return w[:-2] + KIEU_CU[e] if e in KIEU_CU and not (e[0] == 'u' and w[-3:-2] == 'q') else w


def la_am_tiet(w):
    d = unicodedata.normalize('NFD', w)
    thanh = [c for c in d if c in '\u0300\u0301\u0303\u0309\u0323']
    khong_thanh = unicodedata.normalize('NFC', ''.join(c for c in d if c not in thanh))
    return len(thanh) <= 1 and bool(AM_TIET.match(khong_thanh))


# ---------- đọc chữ ----------
def doc_bai(path, toi_da=None):
    """Các bài có dấu tiếng Việt, chữ thường."""
    with gzip.open(path, 'rt', encoding='utf8') as f:
        for dong in itertools.islice(f, toi_da):
            t = unicodedata.normalize('NFC', json.loads(dong)['text']).lower()
            if len(CO_DAU.findall(t[:3000])) >= 0.12 * min(len(t), 3000):
                yield t


def cau_finding():
    """Câu ghép từ cau_finding.txt + các dòng checklist trong app."""
    with open(os.path.join(GOC, 'tools', 'cau_finding.txt'), encoding='utf8') as f:
        manh = re.split(r'\[(.+?)\]\n', re.sub(r'#.*\n', '', f.read()))[1:]
    vat, tinh_trang, cho, mo_dau = ([x for x in re.split(r'[|\n]', s) if x] for s in manh[1::2])
    r = random.Random(1)
    cau = []
    for v in vat:
        for t in tinh_trang:
            cau.append(f'{v} {t}')
            if r.random() < 0.3:
                cau.append(f'{v} {t} {r.choice(cho)}')
        for m in mo_dau:
            cau += [f'{m} {v}', f'{m} {v} {r.choice(tinh_trang)}', f'{m} {v} {r.choice(cho)}']
        cau += [f'{v} {c} {r.choice(tinh_trang)}' for c in cho if r.random() < 0.3]
    with open(os.path.join(GOC, 'js', 'core', 'hang_muc.js'), encoding='utf8') as f:
        cau += [x for x in re.findall(r"'([^'\n]{12,})'", f.read()) if CO_DAU.search(x)] * 10
    return [unicodedata.normalize('NFC', c).lower() for c in cau]


# ---------- danh sách chữ ----------
def dem_chu(path):
    c = collections.Counter()
    for t in doc_bai(path, 16000):
        c.update(w for w in TACH.findall(t) if w[0].isalpha())
    return c


def lap_danh_sach(cac_dem):
    c = collections.Counter()
    for x in cac_dem:
        for w, n in x.items():
            c[dau_cu(w)] += n
    them = {dau_cu(w) for t in cau_finding() for w in TACH.findall(t) if w[0].isalpha()} | set(TU_THEM)
    chu = [w for w, n in c.items() if (la_am_tiet(w) and n >= 12) or (re.fullmatch('[a-z]{2,}', w) and n >= 350) or w in them]
    chu += them - set(chu)
    assert len(chu) + 2 <= B
    return sorted(chu, key=lambda w: (-c[w], w))


# ---------- đếm ----------
def gom(khoa, so):
    """Cộng số lần của các khóa trùng nhau."""
    s = np.argsort(khoa, kind='stable')
    khoa, so = khoa[s], so[s]
    i = np.flatnonzero(np.r_[True, khoa[1:] != khoa[:-1]])
    return khoa[i], np.add.reduceat(so, i)


def cong(a, b):
    return b if a is None else gom(np.r_[a[0], b[0]], np.r_[a[1], b[1]])


def dem_chuoi(cac_bai):
    """[(chuỗi 2 chữ, số lần), (chuỗi 3 chữ, số lần)]"""
    a = np.concatenate(cac_bai).astype(np.int64)
    x, y, z = a[:-2], a[1:-1], a[2:]
    hai = (a[:-1] * B + a[1:])[(a[:-1] != RANH) | (a[1:] != RANH)]
    ba = ((x * B + y) * B + z)[(y > LA) & (x != LA) & (z != LA)]
    return [np.unique(k, return_counts=True) for k in (hai, ba)]


class MaChu(dict):
    """chữ -> số hiệu; số 0-10 đọc thành chữ, dấu câu là ranh giới"""

    def __init__(self, chu):
        self.goc = {w: i + 2 for i, w in enumerate(chu)}
        self.goc.update({str(i): self.goc[w] for i, w in enumerate('không một hai ba bốn năm sáu bảy tám chín mười'.split())})
        self.goc.update({c: RANH for c in '.!?;:\n()"…•|'})

    def __missing__(self, w):
        v = self[w] = self.goc.get(dau_cu(w), LA)
        return v

    def bai(self, t):
        return np.fromiter(map(self.__getitem__, TACH.findall('\n' + t + '\n')), dtype=np.int32)


def dem_file(viec):
    path, chu, moi_bai = viec
    ma, web, chu_de = MaChu(chu), [], []
    for t in doc_bai(path):
        dung = len(set(TU_KHOA.findall(t))) >= SO_TU_KHOA
        if moi_bai or dung:
            a = ma.bai(t)
            if moi_bai:
                web.append(a)
            if dung:
                chu_de.append(a)
    return {'web': dem_chuoi(web) if moi_bai else None, 'chu_de': dem_chuoi(chu_de)}


def tron(dem, bac):
    """Trộn ba nguồn theo NANG; bac 0 = chuỗi 2 chữ, 1 = chuỗi 3 chữ."""
    chuan = dem['web'][0][1].sum()
    u, c = [], []
    for ten, nang in NANG.items():
        k = dem[ten][bac][1] >= BOT[ten][bac]
        u.append(dem[ten][bac][0][k])
        c.append(dem[ten][bac][1][k] * (nang * chuan / dem[ten][0][1].sum()))
    return gom(np.concatenate(u), np.concatenate(c))


# ---------- đóng gói ----------
def dong_goi(dem, chu):
    n = len(chu) + 2
    u2, c2 = tron(dem, 0)
    u3, c3 = tron(dem, 1)
    truoc, rieng = np.bincount(u2 // B, c2, n), np.bincount(u2 % B, c2, n)
    l1 = -np.log(np.maximum(rieng, 1) / rieng[2:].sum())
    k = (c2 >= MIN_2) & (u2 // B != LA) & (u2 % B != LA)
    u2, c2 = u2[k], c2[k]
    l2 = -np.log(c2 / truoc[u2 // B])

    def vi_tri(khoa):
        i = np.minimum(np.searchsorted(u2, khoa), len(u2) - 1)
        return i, u2[i] == khoa
    i, co = vi_tri(u3 // B)
    k = co & (c3 >= MIN_3)
    u3, c3, i = u3[k], c3[k], i[k]
    l3 = -np.log(np.minimum(1, c3 / c2[i]))
    j, co = vi_tri(u3 % (B * B))
    lui = np.where(co, l2[j], LUI_2 + l1[u3 % B]) + LUI_3
    k = c3 * np.abs(lui - l3) >= GIU_3
    u3, l3, i = u3[k], l3[k], i[k]
    can = np.zeros(len(u2), bool)   # chuỗi 2 chữ làm ngữ cảnh cho chuỗi 3 chữ thì phải giữ
    can[i] = True
    k = can | (c2 * np.abs(LUI_2 + l1[u2 % B] - l2) >= GIU_2)
    i = (np.cumsum(k) - 1)[i]
    u2, l2 = u2[k], l2[k]

    def le4(x):
        b = x.tobytes()
        return b + b'\0' * (-len(b) % 4)

    def nen(gia):
        return np.clip(np.round(gia * 14), 0, 255).astype(np.uint8)
    chu_b = '\n'.join(['', ''] + chu).encode()
    print('chữ:', len(chu), ' chuỗi 2 chữ:', len(u2), ' chuỗi 3 chữ:', len(u3))
    return struct.pack('<5I', 0x334D4C56, n, len(u2), len(u3), len(chu_b)) + b''.join([
        np.searchsorted(u2 // B, np.arange(n + 1)).astype(np.uint32).tobytes(),
        np.searchsorted(i, np.arange(len(u2) + 1)).astype(np.uint32).tobytes(),
        le4((u2 % B).astype(np.uint16)), le4((u3 % B).astype(np.uint16)), le4(nen(l1)), le4(nen(l2)), le4(nen(l3)), chu_b])


def main():
    tam = sys.argv[1]
    os.makedirs(tam, exist_ok=True)
    path = {i: os.path.join(tam, 'c4-vi-%05d.json.gz' % i) for i in CHU_DE}
    for i, p in path.items():
        if not os.path.exists(p):
            subprocess.run(['curl', '-fsSL', '--retry', '3', '-o', p + '.tmp', URL % i], check=True)
            os.replace(p + '.tmp', p)
    dem = {'web': [None, None], 'chu_de': [None, None]}
    with Pool(3, maxtasksperchild=1) as pool:
        chu = lap_danh_sach(pool.imap(dem_chu, [path[i] for i in MOI_BAI[:4]]))
        for kq in pool.imap(dem_file, [(path[i], chu, i in MOI_BAI) for i in CHU_DE]):
            for ten, bang in kq.items():
                if bang:
                    dem[ten] = [cong(a, b) for a, b in zip(dem[ten], bang)]
    ma = MaChu(chu)
    dem['finding'] = dem_chuoi([ma.bai(t) for t in cau_finding()])
    b = gzip.compress(dong_goi(dem, chu), 9, mtime=0)
    with open(os.path.join(GOC, 'js', 'lib', 'ngu_canh.bin'), 'wb') as f:
        f.write(b)
    print(f"const NGU_CANH = file(new URL('ngu_canh.bin', import.meta.url).href, {len(b)}, '{hashlib.sha256(b).hexdigest()}');")


if __name__ == '__main__':
    main()
