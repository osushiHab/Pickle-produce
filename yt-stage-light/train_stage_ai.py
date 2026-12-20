#!/usr/bin/env python3
"""
train_stage_ai.py — YT Stage Light のための軽量ニューラルAI（2隠れ層MLP）学習スクリプト
=====================================================================================

楽曲特徴量（8次元）:
  [bpm(normalized), energy, brightness, rock, electronic, acoustic, pop, dramatic]

から、ステージ設計の連続パラメータ15個と、分類3グループ
（ステージ形状5 / LED画面形状6 / グルーヴ4）の確率を推論するMLPを、
NumPyのみ・手書きbackprop（Adam）で学習する。

重要（正直な開示）:
  学習データは「ルールベースの演出設計（teacher）」から生成した合成教師データです。
  実在の楽曲データセットや人間のラベリングに基づくものではありません。
  したがってこのモデルは「演出設計のルールを滑らかに近似・補間し、入力に対して
  連続的で一貫した設計案を返す軽量モデル」であり、実曲の正解ラベルを学習した
  モデルではない。README・UIにも同様に明記する。

出力:
  - stage_ai_weights.json  : 重み・正規化範囲・クラス定義・学習メタ
  - stage_ai_weights.js    : 上記を ESM export したもの（アプリが直接import）
  - training_log.json      : loss曲線・精度・設定
  - stage_ai_test_vectors.json : Python推論の期待値（JS順伝播との一致検証用, 誤差<1e-6）
  - stage_ai_archetypes.json   : 代表プロンプト特徴での推論結果（動作確認用）
"""
import json
import math
import os
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SEED = 20261220
rng = np.random.default_rng(SEED)

INPUT_NAMES = ["bpm", "energy", "brightness", "rock", "electronic", "acoustic", "pop", "dramatic"]

CONTINUOUS = [
    # key, min, max, integer?, label(JP)
    ("headCount", 4.0, 16.0, True, "ムービングヘッド基数"),
    ("spreadWidth", 10.0, 30.0, False, "配置幅(m)"),
    ("rigHeight", 8.5, 18.0, False, "リグ高さ(m)"),
    ("arcRadius", 0.0, 14.0, False, "円弧半径(m)"),
    ("elevation", 6.0, 40.0, False, "仰角(deg)"),
    ("laserRays", 0.0, 96.0, True, "レーザー本数"),
    ("strobeDensity", 0.02, 1.0, False, "ストロボ密度"),
    ("blinderCount", 0.0, 12.0, True, "ブラインダー数"),
    ("ledWidth", 16.0, 34.0, False, "LED画面サイズ(m)"),
    ("ledCurvature", 0.0, 1.0, False, "LED曲率"),
    ("fogDensity", 0.004, 0.022, False, "フォグ濃度"),
    ("penlightAmp", 0.12, 0.9, False, "ペンライト揺れ振幅"),
    ("hue", 0.0, 360.0, False, "色相H(deg)"),
    ("saturation", 0.45, 1.0, False, "彩度S"),
    ("contrast", 0.65, 1.4, False, "コントラスト"),
]
N_CONT = len(CONTINUOUS)  # 15

CLASS_GROUPS = [
    ("stage", ["arena", "club", "festival", "theater", "cyber"]),
    ("screen", ["curved_wide", "triptych", "ring_halo", "arch_wings", "framed_proscenium", "floating_diamonds"]),
    ("groove", ["standard", "half", "double", "swing"]),
]
GROUP_SIZES = [len(g[1]) for g in CLASS_GROUPS]  # 5, 6, 4
N_OUT = N_CONT + sum(GROUP_SIZES)  # 30

HIDDEN = [32, 24]  # 2隠れ層


# ------------------------------------------------------------------ teacher (rule-based design)
def _clip01(x):
    return np.clip(x, 0.0, 1.0)


def softmax_rows(z):
    z = z - np.max(z, axis=-1, keepdims=True)
    e = np.exp(z)
    return e / np.sum(e, axis=-1, keepdims=True)


def sigmoid(x):
    return 1.0 / (1.0 + np.exp(-x))


def teacher_stage_logits(f):
    """f: (...,8) -> logits (...,5) for arena, club, festival, theater, cyber"""
    bpm, en, br, rk, el, ac, pp, dr = [f[..., i] for i in range(8)]
    theater = (
        2.7 * ac + 1.1 * (1 - en) + 1.0 * (1 - br) + 0.8 * (1 - rk) + 0.7 * (1 - el)
        + 0.5 * (1 - pp) - 1.2 * np.abs(bpm - 0.2) - 0.9 * dr * el
    )
    club = (
        2.1 * rk + 1.9 * el + 1.3 * en + 0.7 * dr + 0.5 * (1 - np.abs(bpm - 0.45) * 2.5)
        - 2.0 * ac - 2.1 * pp - 1.5 * br + 0.6 * (1 - en) * rk
    )
    festival = (
        2.1 * en + 1.7 * br + 1.1 * rk + 0.9 * el + 0.5 * bpm + 0.35 * dr + 0.5 * pp
        - 1.5 * ac - 0.9 * pp * (1 - br) - 1.3 * (1 - br) - 0.5 * np.abs(en - 0.9)
    )
    cyber = (
        2.5 * el + 1.55 * dr + 1.35 * (1 - br) + 0.85 * (1 - pp) + 0.4 * en
        - 1.6 * ac - 1.05 * rk - 0.75 * pp - 0.55 * np.abs(br - 0.25) - 0.35 * np.abs(bpm - 0.5)
    )
    arena = (
        2.35 * pp + 1.3 * br + 1.35 * en + 0.95 * dr + 0.75 * ac + 0.45 * bpm + 0.2 * rk
        - 1.55 * (1 - pp) - 0.4 * el * (1 - br) * 2
    )
    return np.stack([arena, club, festival, theater, cyber], axis=-1)


def teacher_screen_logits(f):
    bpm, en, br, rk, el, ac, pp, dr = [f[..., i] for i in range(8)]
    curved = (
        2.25 * pp + 1.25 * br + 1.05 * en + 0.65 * ac + 0.5 * dr - 0.7 * el * (1 - br)
        - 0.35 * rk
    )
    triptych = (
        2.9 * rk + 1.25 * el + 0.9 * en - 1.5 * pp - 1.5 * ac - 0.5 * br - 0.35 * dr
    )
    ring = (
        1.85 * el + 1.35 * pp + 1.05 * en + 0.9 * br + 0.2 * dr - 1.4 * rk - 1.05 * ac
        - 0.5 * (1 - br) * el
    )
    arch = (
        1.9 * en + 0.9 * rk + 1.7 * br + 0.9 * el + 0.5 * dr - 1.5 * ac - 0.8 * pp
        - 2.2 * np.maximum(0, 0.5 - br)
    )
    framed = (
        2.55 * ac + 1.2 * (1 - en) + 1.0 * (1 - br) + 0.6 * pp - 1.5 * rk - 1.25 * el
        - 0.3 * dr * en
    )
    diamonds = (
        2.2 * el + 1.6 * dr + 1.25 * (1 - br) + 0.6 * (1 - pp) + 0.5 * bpm
        - 1.5 * ac - 1.05 * rk - 0.25 * pp
    )
    return np.stack([curved, triptych, ring, arch, framed, diamonds], axis=-1)


def teacher_groove_logits(f):
    bpm, en, br, rk, el, ac, pp, dr = [f[..., i] for i in range(8)]
    standard = 0.70 + 0.80 * en + 0.4 * rk - 0.3 * ac + 0.2 * br
    double = 0.30 + 5.0 * (bpm - 0.78) + 0.42 * en + 0.30 * el + 0.1 * rk
    half = (
        0.15 + 2.1 * dr * el + 1.2 * (1 - en) * (1 - bpm) - 1.6 * np.maximum(0, bpm - 0.6)
        - 0.4 - 0.7 * pp
    )
    swing = (
        -0.10 + 1.6 * (pp + ac) + 1.2 * (1 - np.abs(bpm - 0.42) * 4) - 1.6 * rk - 1.2 * el
        - 2.4 * np.maximum(0, en - 0.75)
    )
    return np.stack([standard, half, double, swing], axis=-1)


def teacher_continuous_norm(f):
    """Returns normalized targets in [0,1] for the 15 continuous outputs."""
    bpm, en, br, rk, el, ac, pp, dr = [f[..., i] for i in range(8)]
    sp = softmax_rows(teacher_stage_logits(f) * 1.15)
    scp = softmax_rows(teacher_screen_logits(f) * 1.15)
    arena_p, club_p, fest_p, theater_p, cyber_p = [sp[..., i] for i in range(5)]
    curved_p = scp[..., 0]
    framed_p = scp[..., 4]

    out = {}
    out["headCount"] = _clip01(
        0.14 + 0.58 * en + 0.22 * pp + 0.2 * dr + 0.08 * br - 0.2 * ac
        + 0.22 * (fest_p + arena_p * 0.6 - club_p * 0.8 - theater_p * 0.9)
    )
    out["spreadWidth"] = _clip01(
        0.12 + 0.32 * en + 0.22 * pp + 0.16 * br + 0.14 * rk + 0.12 * el - 0.16 * ac
        + 0.24 * (fest_p + arena_p * 0.4 - club_p * 0.9 - theater_p * 0.55)
    )
    out["rigHeight"] = _clip01(
        0.1 + 0.30 * en + 0.22 * dr + 0.12 * pp - 0.16 * ac
        + 0.24 * (fest_p + 0.5 * arena_p - 0.95 * club_p - 0.5 * theater_p)
    )
    out["arcRadius"] = _clip01(
        0.05 + 0.45 * pp + 0.22 * en + 0.2 * br
        + 0.4 * (arena_p + 0.9 * fest_p - 0.85 * club_p - 0.8 * theater_p - 0.35 * cyber_p)
    )
    out["elevation"] = _clip01(
        0.22 + 0.35 * dr + 0.22 * en + 0.12 * rk - 0.22 * ac
        + 0.18 * (cyber_p - 0.55 * theater_p)
    )
    out["laserRays"] = _clip01(
        0.05 + 0.52 * el + 0.34 * en + 0.22 * rk + 0.14 * dr + 0.18 * pp - 0.38 * ac
        + 0.12 * (fest_p + cyber_p - 0.5 * theater_p)
    )
    out["strobeDensity"] = _clip01(
        0.07 + 0.38 * en + 0.25 * el + 0.25 * rk - 0.40 * ac + 0.15 * dr - 0.08 * pp
        + 0.06 * (cyber_p + fest_p - theater_p)
    )
    out["blinderCount"] = _clip01(
        0.10 + 0.5 * en + 0.2 * pp + 0.18 * rk - 0.38 * ac + 0.15 * dr
        + 0.08 * (fest_p + arena_p - theater_p - 0.5 * cyber_p)
    )
    out["ledWidth"] = _clip01(
        0.16 + 0.35 * pp + 0.25 * en + 0.18 * br + 0.15 * ac - 0.1 * rk
        + 0.16 * (fest_p + arena_p - 0.7 * club_p) + 0.08 * curved_p
    )
    out["ledCurvature"] = _clip01(
        0.06 + 0.42 * pp + 0.2 * br + 0.15 * en - 0.25 * el - 0.2 * rk + 0.1 * ac
        + 0.35 * (arena_p + 0.5 * fest_p - 0.8 * club_p - 0.7 * cyber_p - 0.4 * theater_p)
        + 0.16 * curved_p - 0.2 * framed_p
    )
    out["fogDensity"] = _clip01(
        0.12 + 0.3 * dr + 0.28 * el + 0.15 * en - 0.15 * br + 0.1 * rk - 0.05 * pp
        + 0.08 * (cyber_p + fest_p - 0.3 * theater_p)
    )
    out["penlightAmp"] = _clip01(
        0.12 + 0.5 * en + 0.32 * pp + 0.15 * rk + 0.1 * dr - 0.3 * ac - 0.15 * theater_p
    )
    # Hue: circular weighted mean of mood hues
    w_pop = 2.0 * pp + 0.6 * br + 0.3 * arena_p
    w_elec = 1.8 * el + 0.5 * (1 - br)
    w_rock = 1.8 * rk + 0.3 * fest_p
    w_acou = 1.45 * ac + 0.4 * dr + 0.3 * theater_p
    w_cyber = 1.5 * el * (1 - br) + 0.9 * dr * (1 - pp) * el
    hx = (
        w_pop * np.cos(np.deg2rad(320)) + w_elec * np.cos(np.deg2rad(192))
        + w_rock * np.cos(np.deg2rad(6)) + w_acou * np.cos(np.deg2rad(36))
        + w_cyber * np.cos(np.deg2rad(276))
    )
    hy = (
        w_pop * np.sin(np.deg2rad(320)) + w_elec * np.sin(np.deg2rad(192))
        + w_rock * np.sin(np.deg2rad(6)) + w_acou * np.sin(np.deg2rad(36))
        + w_cyber * np.sin(np.deg2rad(276))
    )
    out["hue"] = ((np.rad2deg(np.arctan2(hy, hx)) + 360.0) % 360.0) / 360.0
    out["saturation"] = _clip01(
        0.12 + 0.55 * pp + 0.35 * en + 0.3 * el + 0.15 * br - 0.35 * ac + 0.1 * rk
    )
    out["contrast"] = _clip01(
        0.1 + 0.5 * dr + 0.3 * rk + 0.2 * el - 0.25 * ac + 0.1 * en
    )
    keys = [c[0] for c in CONTINUOUS]
    return np.stack([out[k] for k in keys], axis=-1)


def denorm_continuous(norm):
    """normalized (...,15) -> physical values"""
    low = np.array([c[1] for c in CONTINUOUS])
    high = np.array([c[2] for c in CONTINUOUS])
    return low + norm * (high - low)


def teacher_targets(f):
    c = teacher_continuous_norm(f)
    s = softmax_rows(teacher_stage_logits(f) * 1.15)
    sc = softmax_rows(teacher_screen_logits(f) * 1.15)
    g = softmax_rows(teacher_groove_logits(f) * 1.15)
    return np.concatenate([c, s, sc, g], axis=-1)


# ------------------------------------------------------------------ dataset
ARCHETYPES = {
    # 星街すいせい×TAKU INOUE系 華やか疾走ブラス＆ストリングス・ポップ
    "pop_star": [0.90, 0.90, 0.88, 0.20, 0.42, 0.58, 0.95, 0.80],
    "idol": [0.59, 0.85, 0.90, 0.10, 0.45, 0.15, 0.98, 0.55],
    "ballad": [0.10, 0.30, 0.45, 0.10, 0.15, 0.75, 0.55, 0.65],
    "acoustic": [0.15, 0.28, 0.50, 0.05, 0.05, 0.95, 0.45, 0.60],
    "rock_fest": [0.66, 0.95, 0.65, 0.95, 0.35, 0.10, 0.30, 0.75],
    "club_rock": [0.42, 0.78, 0.32, 0.88, 0.40, 0.08, 0.18, 0.50],
    "cyber": [0.47, 0.80, 0.35, 0.15, 0.95, 0.05, 0.25, 0.70],
    "dubstep": [0.57, 0.80, 0.20, 0.30, 0.95, 0.05, 0.15, 0.95],
    "electro": [0.51, 0.90, 0.70, 0.15, 0.85, 0.05, 0.50, 0.60],
    "citypop": [0.33, 0.55, 0.62, 0.15, 0.35, 0.50, 0.65, 0.40],
    "hiphop": [0.24, 0.72, 0.35, 0.25, 0.65, 0.10, 0.40, 0.55],
    "theater_orch": [0.20, 0.45, 0.55, 0.05, 0.05, 0.85, 0.50, 0.85],
    "festival_pop": [0.68, 0.92, 0.92, 0.25, 0.55, 0.20, 0.80, 0.65],
    "edm_pop": [0.55, 0.90, 0.80, 0.10, 0.90, 0.05, 0.75, 0.60],
}


def make_dataset(n_total=5200):
    keys = list(ARCHETYPES.keys())
    xs = []
    n_cluster = int(n_total * 0.68)
    per = n_cluster // len(keys)
    for k in keys:
        base = np.array(ARCHETYPES[k], dtype=np.float64)
        pts = base[None, :] + rng.normal(0, 0.12, size=(per, 8))
        # 各次元の一部を独立に少し揺らす（境界の学習のため）
        mask = rng.random((per, 8)) < 0.35
        pts = np.where(mask, rng.uniform(0, 1, size=(per, 8)) * 0.45 + pts * 0.55, pts)
        xs.append(_clip01(pts))
    n_uniform = n_total - n_cluster
    xs.append(rng.uniform(0, 1, size=(n_uniform, 8)))
    X = np.concatenate(xs, axis=0)
    # 入力を完全にランダムな値で少し汚す（ノイズに頑健に）
    X = _clip01(X + rng.normal(0, 0.018, size=X.shape))
    Y = teacher_targets(X)
    # 教師の連続出力にも学習データ由来の僅かな揺らぎ
    idx_perm = rng.permutation(len(X))
    X, Y = X[idx_perm], Y[idx_perm]
    n_val = int(len(X) * 0.14)
    return X[n_val:], Y[n_val:], X[:n_val], Y[:n_val]


# ------------------------------------------------------------------ MLP (NumPy, handwritten backprop)
class MLP:
    def __init__(self, sizes):
        self.sizes = sizes
        self.W = []
        self.b = []
        self.mW, self.vW, self.mb, self.vb = [], [], [], []
        for i in range(len(sizes) - 1):
            fan_in, fan_out = sizes[i], sizes[i + 1]
            scale = math.sqrt(2.0 / (fan_in + fan_out))
            self.W.append(rng.normal(0, scale, size=(fan_in, fan_out)))
            self.b.append(np.zeros(fan_out))
            self.mW.append(np.zeros((fan_in, fan_out)))
            self.vW.append(np.zeros((fan_in, fan_out)))
            self.mb.append(np.zeros(fan_out))
            self.vb.append(np.zeros(fan_out))
        self.t = 0

    def forward(self, X):
        z1 = X @ self.W[0] + self.b[0]
        a1 = np.tanh(z1)
        z2 = a1 @ self.W[1] + self.b[1]
        a2 = np.tanh(z2)
        z3 = a2 @ self.W[2] + self.b[2]
        return z3, (X, a1, a2)

    def predict(self, X):
        z3, _ = self.forward(X)
        c = sigmoid(z3[:, :N_CONT])
        s = softmax_rows(z3[:, N_CONT:N_CONT + 5])
        sc = softmax_rows(z3[:, N_CONT + 5:N_CONT + 11])
        g = softmax_rows(z3[:, N_CONT + 11:N_CONT + 15])
        return np.concatenate([c, s, sc, g], axis=-1)

    def loss_and_grads(self, X, Y, w_cont=1.2, w_cls=1.0):
        B = X.shape[0]
        z3, (X_, a1, a2) = self.forward(X)
        c = sigmoid(z3[:, :N_CONT])
        stage = softmax_rows(z3[:, N_CONT:N_CONT + 5])
        screen = softmax_rows(z3[:, N_CONT + 5:N_CONT + 11])
        groove = softmax_rows(z3[:, N_CONT + 11:N_CONT + 15])

        yc = Y[:, :N_CONT]
        ys = Y[:, N_CONT:N_CONT + 5]
        ysc = Y[:, N_CONT + 5:N_CONT + 11]
        yg = Y[:, N_CONT + 11:N_CONT + 15]

        eps = 1e-12
        mse = np.mean(np.sum((c - yc) ** 2, axis=1))
        ce_s = -np.mean(np.sum(ys * np.log(stage + eps), axis=1))
        ce_sc = -np.mean(np.sum(ysc * np.log(screen + eps), axis=1))
        ce_g = -np.mean(np.sum(yg * np.log(groove + eps), axis=1))
        loss = w_cont * mse + w_cls * (ce_s + ce_sc + ce_g)

        # grads wrt z3
        dz_c = (2.0 * w_cont / B) * (c - yc) * c * (1 - c)
        dz_s = (w_cls / B) * (stage - ys)
        dz_sc = (w_cls / B) * (screen - ysc)
        dz_g = (w_cls / B) * (groove - yg)
        dz3 = np.concatenate([dz_c, dz_s, dz_sc, dz_g], axis=1)

        gradsW = [None] * 3
        gradsb = [None] * 3
        gradsW[2] = a2.T @ dz3
        gradsb[2] = dz3.sum(axis=0)
        da2 = dz3 @ self.W[2].T
        dz2 = da2 * (1 - a2 ** 2)
        gradsW[1] = a1.T @ dz2
        gradsb[1] = dz2.sum(axis=0)
        da1 = dz2 @ self.W[1].T
        dz1 = da1 * (1 - a1 ** 2)
        gradsW[0] = X.T @ dz1
        gradsb[0] = dz1.sum(axis=0)
        return loss, gradsW, gradsb, (mse, ce_s, ce_sc, ce_g)

    def adam_step(self, gradsW, gradsb, lr=0.006, beta1=0.9, beta2=0.999, eps=1e-8):
        self.t += 1
        for i in range(3):
            self.mW[i] = beta1 * self.mW[i] + (1 - beta1) * gradsW[i]
            self.vW[i] = beta2 * self.vW[i] + (1 - beta2) * (gradsW[i] ** 2)
            self.mb[i] = beta1 * self.mb[i] + (1 - beta1) * gradsb[i]
            self.vb[i] = beta2 * self.vb[i] + (1 - beta2) * (gradsb[i] ** 2)
            mWh = self.mW[i] / (1 - beta1 ** self.t)
            vWh = self.vW[i] / (1 - beta2 ** self.t)
            mbh = self.mb[i] / (1 - beta1 ** self.t)
            vbh = self.vb[i] / (1 - beta2 ** self.t)
            self.W[i] -= lr * mWh / (np.sqrt(vWh) + eps)
            self.b[i] -= lr * mbh / (np.sqrt(vbh) + eps)

    def state_dict(self):
        return [{"W": self.W[i].tolist(), "b": self.b[i].tolist()} for i in range(3)]


def evaluate(model, X, Y):
    pred = model.predict(X)
    B = len(X)
    z3, _ = model.forward(X)
    c = sigmoid(z3[:, :N_CONT])
    ys = Y[:, N_CONT:N_CONT + 5]
    ysc = Y[:, N_CONT + 5:N_CONT + 11]
    yg = Y[:, N_CONT + 11:N_CONT + 15]
    probs = [
        softmax_rows(z3[:, N_CONT:N_CONT + 5]),
        softmax_rows(z3[:, N_CONT + 5:N_CONT + 11]),
        softmax_rows(z3[:, N_CONT + 11:N_CONT + 15]),
    ]
    accs = [
        float(np.mean(np.argmax(probs[0], axis=1) == np.argmax(ys, axis=1))),
        float(np.mean(np.argmax(probs[1], axis=1) == np.argmax(ysc, axis=1))),
        float(np.mean(np.argmax(probs[2], axis=1) == np.argmax(yg, axis=1))),
    ]
    mse = float(np.mean((c - Y[:, :N_CONT]) ** 2))
    # loss
    eps = 1e-12
    ce = float(
        -np.mean(np.sum(ys * np.log(probs[0] + eps), axis=1))
        - np.mean(np.sum(ysc * np.log(probs[1] + eps), axis=1))
        - np.mean(np.sum(yg * np.log(probs[2] + eps), axis=1))
    )
    return {"mseCont": mse, "ceCls": ce, "accStage": accs[0], "accScreen": accs[1], "accGroove": accs[2]}


def physical_from_norm(norm_vec):
    out = {}
    for i, (key, lo, hi, is_int, _) in enumerate(CONTINUOUS):
        v = lo + float(norm_vec[i]) * (hi - lo)
        if is_int:
            v = int(round(v))
        out[key] = round(v, 4)
    return out


def decode_prediction(pred_row):
    norm = pred_row[:N_CONT]
    stage_p = pred_row[N_CONT:N_CONT + 5]
    screen_p = pred_row[N_CONT + 5:N_CONT + 11]
    groove_p = pred_row[N_CONT + 11:N_CONT + 15]
    return {
        "continuousNorm": [round(float(v), 8) for v in norm],
        "physical": physical_from_norm(norm),
        "stage": {CLASS_GROUPS[0][1][i]: round(float(stage_p[i]), 6) for i in range(5)},
        "screen": {CLASS_GROUPS[1][1][i]: round(float(screen_p[i]), 6) for i in range(6)},
        "groove": {CLASS_GROUPS[2][1][i]: round(float(groove_p[i]), 6) for i in range(4)},
        "top": {
            "stage": CLASS_GROUPS[0][1][int(np.argmax(stage_p))],
            "screen": CLASS_GROUPS[1][1][int(np.argmax(screen_p))],
            "groove": CLASS_GROUPS[2][1][int(np.argmax(groove_p))],
        },
    }


def main():
    t0 = time.time()
    Xtr, Ytr, Xva, Yva = make_dataset(5200)
    print(f"dataset: train={len(Xtr)} val={len(Xva)} dims in={Xtr.shape[1]} out={Ytr.shape[1]}")

    sizes = [8, HIDDEN[0], HIDDEN[1], N_OUT]
    model = MLP(sizes)

    epochs = 360
    batch_size = 96
    lr = 0.007
    history = []
    init_eval = evaluate(model, Xva, Yva)
    print("initial val:", {k: round(v, 4) for k, v in init_eval.items()})

    n_tr = len(Xtr)
    for ep in range(1, epochs + 1):
        perm = rng.permutation(n_tr)
        lr_ep = lr * (0.5 * (1 + math.cos(math.pi * ep / epochs)) * 0.85 + 0.15)  # cosine decay
        ep_loss = 0.0
        n_batches = 0
        for s in range(0, n_tr, batch_size):
            idx = perm[s:s + batch_size]
            loss, gW, gb, _ = model.loss_and_grads(Xtr[idx], Ytr[idx])
            model.adam_step(gW, gb, lr=lr_ep)
            ep_loss += loss
            n_batches += 1
        if ep % 6 == 0 or ep == 1 or ep == epochs:
            ev = evaluate(model, Xva, Yva)
            rec = {
                "epoch": ep,
                "trainLoss": round(ep_loss / n_batches, 6),
                **{k: round(v, 6) for k, v in ev.items()},
            }
            history.append(rec)
            if ep % 60 == 0 or ep in (1, epochs):
                print(f"ep {ep:3d} loss={rec['trainLoss']:.4f} valMSE={ev['mseCont']:.5f} "
                      f"acc stage/screen/groove={ev['accStage']:.3f}/{ev['accScreen']:.3f}/{ev['accGroove']:.3f}")

    final_ev = evaluate(model, Xva, Yva)
    print("final val:", {k: round(v, 5) for k, v in final_ev.items()})
    print(f"train time {time.time() - t0:.1f}s")

    # ---------------- save weights
    weights_meta = {
        "name": "YT Stage Light · Stage Design MLP",
        "version": "1.0.0",
        "createdAt": "2026-12-20",
        "arch": {"layers": sizes, "hiddenActivation": "tanh", "continuousActivation": "sigmoid",
                 "classificationActivation": "softmax"},
        "inputNames": INPUT_NAMES,
        "continuous": [
            {"key": k, "min": lo, "max": hi, "int": is_int, "label": jp}
            for (k, lo, hi, is_int, jp) in CONTINUOUS
        ],
        "classGroups": [{"key": g, "classes": cls} for (g, cls) in CLASS_GROUPS],
        "weightLayout": "outputs = [15 continuous sigmoid | 5 stage softmax | 6 screen softmax | 4 groove softmax]",
        "training": {
            "dataset": "rule-based synthetic teacher data (synthetic, NOT real-song labels)",
            "samples": int(len(Xtr) + len(Xva)),
            "trainSamples": int(len(Xtr)),
            "valSamples": int(len(Xva)),
            "epochs": epochs,
            "batchSize": batch_size,
            "optimizer": "Adam (handwritten backprop, NumPy)",
            "finalVal": {k: round(v, 6) for k, v in final_ev.items()},
        },
        "weights": model.state_dict(),
    }
    with open(os.path.join(HERE, "stage_ai_weights.json"), "w", encoding="utf-8") as fp:
        json.dump(weights_meta, fp, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(HERE, "stage_ai_weights.js"), "w", encoding="utf-8") as fp:
        fp.write("// AUTO-GENERATED by train_stage_ai.py — DO NOT EDIT BY HAND.\n")
        fp.write("// Synthetic rule-based teacher data was used to train this 2-hidden-layer MLP.\n")
        fp.write("export const STAGE_AI_WEIGHTS = ")
        json.dump(weights_meta, fp, ensure_ascii=False, separators=(",", ":"))
        fp.write(";\n")
    with open(os.path.join(HERE, "training_log.json"), "w", encoding="utf-8") as fp:
        json.dump({
            "config": {"seed": SEED, "hidden": HIDDEN, "epochs": epochs, "batchSize": batch_size,
                       "learningRate": lr, "optimizer": "Adam", "loss": "1.2*MSE(cont) + CE(stage)+CE(screen)+CE(groove)"},
            "datasetNote": "Synthetic teacher data derived from rule-based stage design functions. Not real-song labels.",
            "history": history,
            "final": {k: round(v, 6) for k, v in final_ev.items()},
        }, fp, ensure_ascii=False, indent=1)

    # ---------------- test vectors (Python predictions for JS consistency check)
    test_inputs = [
        ARCHETYPES["pop_star"], ARCHETYPES["ballad"], ARCHETYPES["rock_fest"], ARCHETYPES["cyber"],
        ARCHETYPES["idol"], ARCHETYPES["acoustic"], ARCHETYPES["dubstep"], ARCHETYPES["electro"],
        ARCHETYPES["citypop"], ARCHETYPES["club_rock"], ARCHETYPES["hiphop"], ARCHETYPES["festival_pop"],
        [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0],
    ]
    # random extra vectors
    rr = np.random.default_rng(777)
    for _ in range(10):
        test_inputs.append([round(float(v), 4) for v in rr.uniform(0, 1, 8)])
    Xin = np.array(test_inputs, dtype=np.float64)
    P = model.predict(Xin)
    vectors = []
    for i in range(len(Xin)):
        vectors.append({
            "input": [float(v) for v in Xin[i]],
            "output": [float(v) for v in P[i]],
        })
    with open(os.path.join(HERE, "stage_ai_test_vectors.json"), "w", encoding="utf-8") as fp:
        json.dump({"tolerance": 1e-6, "outputLayout": weights_meta["weightLayout"], "vectors": vectors}, fp, indent=1)

    # ---------------- archetype predictions for sanity & README
    arche = {}
    for name, feat in ARCHETYPES.items():
        pred = model.predict(np.array([feat], dtype=np.float64))[0]
        dec = decode_prediction(pred)
        dec["inputFeatures"] = feat
        arche[name] = dec
        print(f"[{name:13s}] stage={dec['top']['stage']:8s} screen={dec['top']['screen']:17s} groove={dec['top']['groove']:8s} "
              f"heads={dec['physical']['headCount']:2d} lasers={dec['physical']['laserRays']:2d} "
              f"hue={dec['physical']['hue']:.0f} sat={dec['physical']['saturation']:.2f}")
    with open(os.path.join(HERE, "stage_ai_archetypes.json"), "w", encoding="utf-8") as fp:
        json.dump(arche, fp, ensure_ascii=False, indent=1)

    # Save teacher vs model accuracy summary
    print("saved weights json/js, training_log.json, stage_ai_test_vectors.json, stage_ai_archetypes.json")


if __name__ == "__main__":
    main()
