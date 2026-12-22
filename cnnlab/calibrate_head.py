"""Refit a model's softmax head on the embeddings its SHIPPED (folded, quantised)
weights produce — the head caps.py writes was trained against the float network,
and quantisation moves the embeddings a little.

  python3 cnnlab/calibrate_head.py --dir cnnlab/emnist-digits --tags tiny-d16,base-p25
  python3 cnnlab/calibrate_head.py --dir cnnlab/emnist-digits --tags tiny-d16-qat4,base-qat4 --file .q4.bin

--file is the weights file the option SHIPS (default .bin, the int8 one): a model that ships packed to 4
bits is calibrated on the embeddings of its 4-bit file, which are not quite the int8 file's.

Costs nothing at run time: same head file, same size. Run it after caps.py and
before the scorers (tuning/emnist-set.mjs --score, tuning/emnist-cascade.cjs).

THE TEST SPLIT DECIDES NOTHING HERE. The head is fitted on train rows only; which
of the few learning-rate / weight-decay settings to use — and whether to keep the
trained head instead — is decided on a validation tenth held out of the EMNIST
train rows. The chosen setting is then refitted on every train row. Test accuracy
is printed (and written to <tag>.calib.json) as a report, never read back.

The head as caps.py trained it is kept beside the model as <tag>.head.trained.bin
the first time this runs, and every run starts from that copy, so running twice
gives the same file.
"""
import argparse
import json
import os
import shutil
import struct
import sys
import tempfile

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

GRID = [(lr, wd) for lr in (0.05, 0.2, 0.5) for wd in (1e-4, 1e-3)]
STEPS = 300


def unpack_bits(buf, o, n, bits):
    """export.packbits undone: n `bits`-bit two's-complement fields, LSB first -> int8, and the offset after them."""
    nbytes = (n * bits + 7) // 8
    raw = np.frombuffer(buf, np.uint8, nbytes, o)
    b = np.unpackbits(raw, bitorder='little')[: n * bits].reshape(n, bits).astype(np.int32)
    v = (b << np.arange(bits)).sum(axis=1)
    v[v >= 1 << (bits - 1)] -= 1 << bits
    return v.astype(np.int8), o + nbytes


def as_int8_file(path):
    """The int8 (MRCNN1) bytes of a model file: itself, or a packed n-bit file expanded as cnnjs.expandToInt8 does."""
    buf = open(path, 'rb').read()
    if buf[:6] == b'MRCNN1':
        return buf
    bits = {b'MRCNN3': 3, b'MRCNN4': 4, b'MRCNN5': 5, b'MRCNN6': 6}[buf[:6]]
    out = bytearray(b'MRCNN1' + buf[6:22])
    o = 22
    for _ in range(struct.unpack_from('<I', buf, 18)[0]):
        cout, cin, k, _pool = struct.unpack_from('<IIII', buf, o)
        out += buf[o:o + 16 + 8 * cout]; o += 16 + 8 * cout
        q, o = unpack_bits(buf, o, cout * cin * k * k, bits)
        out += q.tobytes()
    n_out, n_in = struct.unpack_from('<II', buf, o)
    out += buf[o:o + 8 + 8 * n_out]; o += 8 + 8 * n_out
    q, o = unpack_bits(buf, o, n_out * n_in, bits)
    out += q.tobytes()
    assert o == len(buf), path
    return bytes(out)


def arch_from_bin(E, bin_path, key):
    """Register the channel plan the file itself holds (pruned models have no named arch)."""
    buf = open(bin_path, 'rb').read()
    o = 6
    _version, size, dim, n_conv = struct.unpack_from('<IIII', buf, o); o += 16
    stages, cur = [], []
    for _ in range(n_conv):
        cout, cin, k, pool = struct.unpack_from('<IIII', buf, o); o += 16
        o += 8 * cout + cout * cin * k * k
        cur.append(cout)
        if pool:
            stages.append(tuple(cur)); cur = []
    if cur:
        stages.append(tuple(cur))
    E.ARCHES[key] = (size, stages)
    return size, dim


def quantised(w):
    """The head as export.linear_block stores it: int8 per output row."""
    scale = np.maximum(np.abs(w).max(axis=1) / 127.0, 1e-12).astype(np.float32)
    return np.clip(np.round(w / scale[:, None]), -127, 127).astype(np.float32) * scale[:, None]


def accuracy(Z, w, b, y):
    return float(((Z @ quantised(w).T + b).argmax(axis=1) == y).mean() * 100.0) if len(y) else None


def val_accuracy(Z, w, b, y, val, pen_val):
    """The mean of the scans' and the pen strokes' accuracy where a set has both, so neither decides alone."""
    parts = [accuracy(Z[m], w, b, y[m]) for m in (val & ~pen_val, pen_val) if m.any()]
    return sum(parts) / len(parts)


def fit(torch, F, Z, y, w0, b0, lr, wd, device):
    w = torch.tensor(w0, device=device, requires_grad=True)
    b = torch.tensor(b0, device=device, requires_grad=True)
    opt = torch.optim.AdamW([w, b], lr=lr, weight_decay=wd)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=STEPS)
    for _ in range(STEPS):
        opt.zero_grad()
        F.cross_entropy(Z @ w.T + b, y).backward()
        opt.step()
        sched.step()
    return w.detach().cpu().numpy().astype(np.float32), b.detach().cpu().numpy().astype(np.float32)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dir', required=True, help='a caps.py folder: meta.json, images-<size>.f32, <tag>.bin, <tag>.head.bin')
    ap.add_argument('--tags', required=True, help='comma-separated model tags')
    ap.add_argument('--file', default='.bin', help='suffix of the weights file the option ships: .bin (int8) or .q4.bin')
    ap.add_argument('--seed', type=int, default=0)
    ap.add_argument('--final', action='store_true', help="the network was trained with caps.py --final: refit on the held-out writers' rows too")
    ap.add_argument('--copies', type=int, default=14, help='pen rows: how many of the varied copies of each drawing to refit on (tuning/pen-set.mjs)')
    args = ap.parse_args()

    import torch
    import torch.nn as nn
    import torch.nn.functional as F
    import embed as E
    from cnnjs_ref import load_bin_model, _read_linear
    from export import linear_block

    torch.manual_seed(args.seed)
    device = torch.device('mps' if torch.backends.mps.is_available() else 'cpu')
    meta = json.load(open(os.path.join(args.dir, 'meta.json')))
    cells, classes = meta['cells'], meta['classes']
    y_all = np.array([classes.index(c['cls']) for c in cells], dtype=np.int64)
    # never read here: the test split, the held-out writers (unless --final), and pen copies past --copies
    is_test = np.array([c.get('split') == 'test' or (c.get('split') == 'held' and not args.final) for c in cells])
    unused = np.array([c.get('copy', 0) >= args.copies for c in cells])
    is_mine = np.array([c.get('src') == 'mine' for c in cells])
    # validation: a tenth of the EMNIST train rows (the project's own writer's are repeated in train, so a
    # held-out copy would not be held out)
    pool = np.flatnonzero(~is_test & np.array([c.get('src') not in ('mine', 'uji') for c in cells]))
    rng = np.random.default_rng(args.seed)
    val = np.zeros(len(cells), bool)
    val[rng.permutation(pool)[: len(pool) // 10]] = True
    # pen strokes have a validation share of their own: the last tenth of the UJI writers, every copy of theirs
    writer = np.array([c.get('writer') or 0 for c in cells])
    pen_val = (writer >= 55) & ~unused & ~is_test
    val |= pen_val
    tr_all = ~is_test & ~unused
    tr_fit = tr_all & ~val
    te, mine = np.array([c.get('split') == 'test' for c in cells]) & ~is_mine, is_test & is_mine & ~(unused | np.array([c.get('copy', 0) > 0 for c in cells]))

    for tag in [t.strip() for t in args.tags.split(',') if t.strip()]:
        # the shipped weights as int8 bytes in a scratch file (cnnjs_ref reads MRCNN1 from a path)
        with tempfile.NamedTemporaryFile(suffix='.bin', delete=False) as tf:
            tf.write(as_int8_file(os.path.join(args.dir, tag + args.file)))
            bin_path = tf.name
        head_path = os.path.join(args.dir, tag + '.head.bin')
        trained = os.path.join(args.dir, tag + '.head.trained.bin')
        if not os.path.exists(trained):
            shutil.copyfile(head_path, trained)
        key = f'_bin_{tag}'
        size, dim = arch_from_bin(E, bin_path, key)
        net = load_bin_model(torch, nn, bin_path, trained, key, dim, len(classes)).to(device)
        os.unlink(bin_path)
        u8 = os.path.join(args.dir, f'images-{size}.u8')
        X = (np.memmap(u8, np.uint8, 'r') if os.path.exists(u8) else np.memmap(os.path.join(args.dir, f'images-{size}.f32'), np.float32, 'r')).reshape(len(cells), size, size)
        out = []
        with torch.no_grad():
            for i in range(0, len(cells), 1024):
                xb = torch.from_numpy(np.array(X[i:i + 1024])[:, None]).to(device)
                e = F.normalize(net.embed(xb.float() / 255.0 if X.dtype == np.uint8 else xb), dim=1)
                out.append(torch.relu(e).cpu().numpy())
        Z = np.concatenate(out)   # relu(unit embedding): what cnnjs.logits feeds the head
        w0, b0, _ = _read_linear(open(trained, 'rb').read(), 0)
        w0, b0 = w0.astype(np.float32), b0.astype(np.float32)

        Zf, yf = torch.from_numpy(Z[tr_fit]).to(device), torch.from_numpy(y_all[tr_fit]).to(device)
        best = {'lr': None, 'wd': None, 'val': val_accuracy(Z, w0, b0, y_all, val, pen_val)}
        tried = [dict(best)]
        for lr, wd in GRID:
            w, b = fit(torch, F, Zf, yf, w0, b0, lr, wd, device)
            v = val_accuracy(Z, w, b, y_all, val, pen_val)
            tried.append({'lr': lr, 'wd': wd, 'val': v})
            if v > best['val']:
                best = {'lr': lr, 'wd': wd, 'val': v}
        w, b = w0, b0
        if best['lr'] is not None:   # the chosen setting, on every train row
            Za, ya = torch.from_numpy(Z[tr_all]).to(device), torch.from_numpy(y_all[tr_all]).to(device)
            w, b = fit(torch, F, Za, ya, w0, b0, best['lr'], best['wd'], device)
        blk, _ = linear_block(w, b)
        open(head_path, 'wb').write(blk)
        report = {
            'tag': tag, 'file': tag + args.file, 'chosen': best, 'tried': tried, 'trainRows': int(tr_all.sum()), 'valRows': int(val.sum()),
            'test': {'trained': accuracy(Z[te], w0, b0, y_all[te]), 'calibrated': accuracy(Z[te], w, b, y_all[te])},
            'mine': {'trained': accuracy(Z[mine], w0, b0, y_all[mine]), 'calibrated': accuracy(Z[mine], w, b, y_all[mine])},
        }
        json.dump(report, open(os.path.join(args.dir, tag + '.calib.json'), 'w'), indent=1)
        t, m = report['test'], report['mine']
        how = 'kept the trained head' if best['lr'] is None else f"lr {best['lr']} wd {best['wd']}"
        print(f"{args.dir:26s} {tag:18s} val {tried[0]['val']:.2f} -> {best['val']:.2f} ({how})  |  "
              f"test {t['trained']:.2f} -> {t['calibrated']:.2f}"
              + (f"  |  own writer {m['trained']:.1f} -> {m['calibrated']:.1f}" if m['trained'] is not None else ''), flush=True)


if __name__ == '__main__':
    main()
