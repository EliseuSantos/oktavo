"""Trilha original do vídeo, toda sintetizada. Compasso de 2,4 s; a música da festa começa aos 19,2 s."""
import json, sys, wave
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
SR, B, FIM, S0 = 48000, .6, 66.0, 19.2
rng = np.random.default_rng(7)
N = int(SR * FIM)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
eixo = lambda d: np.arange(int(SR * d)) / SR
def filtro(x, tipo, f, o=2): return sosfilt(butter(o, f, tipo, fs=SR, output="sos"), x)
class Canal:
    def __init__(s): s.x = np.zeros((N, 2))
    def poe(s, t, y, g=1., pan=0.):
        i = int(t * SR); y = y[:max(0, N - i)]
        s.x[i:i + len(y), 0] += y * g * np.cos((pan + 1) * np.pi / 4); s.x[i:i + len(y), 1] += y * g * np.sin((pan + 1) * np.pi / 4)
def env(t, d, a=.005, r=.08): return np.clip(t / a, 0, 1) * np.clip((d - t) / r, 0, 1)
def piano(m, d):  # piano elétrico: FM suave
    t = eixo(d + .5); f = hz(m); e = np.exp(-t * 2.1) * env(t, d + .5, .003, .4)
    return e * (np.sin(2*np.pi*f*t + 1.1*np.exp(-t*4)*np.sin(2*np.pi*f*t)) + .12*np.exp(-t*9)*np.sin(2*np.pi*f*7*t))
def baixo(m, d):
    t = eixo(d); f = hz(m); return env(t, d, .008, .06) * np.exp(-t*.9) * (np.sin(2*np.pi*f*t) + .35*np.sin(4*np.pi*f*t) + .12*np.sin(6*np.pi*f*t))
def voz(m, d, grave=False):  # "uh" cantado: harmônicos moldados por formantes
    t = eixo(d + .1); f = hz(m) * (1 + .0055*np.clip((t-.18)/.25, 0, 1)*np.sin(2*np.pi*5.3*t) - .018*np.exp(-t*28)); fase = 2*np.pi*np.cumsum(f)/SR; y = 0
    for n in range(1, 13):
        h = hz(m)*n; y = y + np.sin(n*fase) * (np.exp(-((h-(430 if grave else 520))/260)**2) + .5*np.exp(-((h-(900 if grave else 1050))/300)**2) + .07*np.exp(-((h-2700)/500)**2) + .06/n)
    return env(t, d + .1, .045, .11) * (y + .012*filtro(rng.standard_normal(len(t)), "bandpass", [900, 3500]))
def bumbo():
    t = eixo(.3); return np.exp(-t*14)*np.sin(2*np.pi*(48*t + 5.2*(1-np.exp(-t*32))))
def ruido(d, k, f, tipo="highpass"): t = eixo(d); return filtro(rng.standard_normal(len(t)), tipo, f)*np.exp(-t*k)
def palma():
    y = np.zeros(int(SR*.25))
    for a in (0, .011, .021): i = int(a*SR); r = ruido(.2, 26, [900, 3800], "bandpass"); y[i:i+len(r)] += r[:len(y)-i]
    return y
tec, bax, bat, can, efe = (Canal() for _ in range(5))
AC = {"C": (36, [64, 67, 71, 74]), "Am": (33, [64, 67, 72, 76]), "Dm": (38, [65, 69, 72, 76]), "G": (31, [65, 69, 71, 76]), "Em": (40, [62, 67, 71, 74]), "F": (41, [64, 67, 69, 72])}
prog = ["C","Am","C","Am","Dm","G","Dm","G", "C","Am", "C","Am","Dm","G","Em","Am","Dm","G","F","C", "Am","F","Dm","G", "C","F","C"]
for i, a in enumerate(prog):
    t0 = i*4*B; r, notas = AC[a]; ult = i >= len(prog)-1
    if ult:
        for k, m in enumerate([48, 55, 64, 67, 71, 74]): tec.poe(t0+k*.045, piano(m, 3.6), .2, (k-2.5)/6)
        bax.poe(t0, baixo(r, 3.2), .42); efe.poe(t0, ruido(3, 1.7, 6000), .05); continue
    if i < 2:  # abertura: só arpejo
        for k, m in enumerate(notas + notas[::-1]): tec.poe(t0+k*B/2, piano(m, 1.1), .13+.015*k, (k-3.5)/9)
        bax.poe(t0, baixo(r, 2.2), .22*(i+.6)); continue
    for b, d in ((0, .9), (1.5, .45), (2.5, 1.2)):
        for k, m in enumerate(notas): tec.poe(t0+b*B+k*.006, piano(m, d*B), .115, (k-1.5)/5)
    for b, m, d in ((0, r, 1.3), (1.5, r+7, .5), (2, r, 1.), (3.5, r+12 if i % 2 else r+7, .4)): bax.poe(t0+b*B, baixo(m, d*B), .4)
    forte = 1. if i >= 8 else .7
    for b in (0, 2, 2.5) if i >= 4 else (0, 2): bat.poe(t0+b*B, bumbo(), .55*forte)
    for b in range(8): bat.poe(t0+b*B/2+(.018 if b % 2 else 0), ruido(.09, 60, 7500), (.05 if b % 2 else .085)*forte, .25)
    if i >= 4:
        for b in (1, 3): bat.poe(t0+b*B, palma(), .17*forte, -.1)
    if i in (7, 19, 23):
        for k in range(4): bat.poe(t0+(3+k/4)*B, palma(), .07+.03*k, .2)
M = json.loads((Path(__file__).parent/"musica.json").read_text())
for l in M["linhas"]:
    for s in l["silabas"]:
        t = S0+l["em"]+s[1]*B; d = s[2]*B*.96
        can.poe(t, voz(s[3], d, l["quem"] == "caio"), .2 if l["quem"] == "caio" else .17, .14 if l["quem"] == "caio" else -.14)
        if len(s) > 4: can.poe(t, voz(s[4], d, True), .13, .24)
# a mesma melodia, assobiada, na chegada e na saída
for ini, l, up in ((4.8, 0, 12), (9.6, 1, 24), (52.8, 4, 12)):
    for s in M["linhas"][l]["silabas"]:
        t = eixo(s[2]*B); f = hz(s[3]+up); y = np.sin(2*np.pi*f*t+.05*np.sin(2*np.pi*5.5*t)*f/60)*env(t, s[2]*B, .03, .09); tec.poe(ini+s[1]*B, y, .045, .3)
def aplauso(t0, d, g):
    for _ in range(int(d*170)):
        u = rng.random(); t = t0+u*d; e = min(1, u*8)*(1-u)**.8
        efe.poe(t, ruido(.035, 130, [700+900*rng.random(), 3200+2500*rng.random()], "bandpass"), g*e*(.4+rng.random()), rng.uniform(-.9, .9))
aplauso(48.0, 4.2, .09); aplauso(52.6, 4.6, .15); aplauso(33.8, 4.2, .035)
def subida(t, g): y = filtro(rng.standard_normal(int(SR*1.3)), "bandpass", [300, 2400]); efe.poe(t, y*np.sin(np.linspace(0, np.pi, len(y)))**2, g)
for t in (3.7, 14.3, 18.9, 57.4): subida(t, .05)  # tecido da cortina
t = eixo(1.7); r = rng.standard_normal((len(t), 2))*np.exp(-t*3.6)[:, None]; r = filtro(r.T, "lowpass", 5200).T; r /= np.sqrt((r**2).sum(0))
rev = lambda x: np.stack([fftconvolve(x[:, k], r[:, k])[:N] for k in (0, 1)], 1)
if "--so-efeitos" in sys.argv:  # aplausos e cortina, para pôr outra música por cima
    mix = efe.x*1.1 + .1*rev(efe.x); mix *= .5/np.abs(mix).max()
else: mix = tec.x + bax.x + bat.x + can.x*1.05 + efe.x + .16*rev(tec.x) + .3*rev(can.x) + .1*rev(efe.x) + .05*rev(bat.x)
mix *= np.clip((FIM-np.arange(N)/SR)/1.5, 0, 1)[:, None]
if "--so-efeitos" not in sys.argv: mix = np.tanh(mix/np.abs(mix).max()*1.5)/np.tanh(1.5)*.89
with wave.open(sys.argv[1], "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix*32767).astype("<i2").tobytes())
