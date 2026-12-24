"""Folha de contato: quadros de cada câmera nos instantes pedidos (segundos a partir de uma marca)."""
import json, subprocess, sys, bisect
p, saida, *itens = sys.argv[1:]
d = json.load(open(f"{p}/tomada.json")); ent, filt = [], ""
for i, it in enumerate(itens):
    cam, m, s = it.split(":"); t = d["marcas"][m] + float(s) * 1000; n = max(0, bisect.bisect(d["cameras"][cam], t) - 1)
    ent += ["-i", f"{p}/quadros/{cam}/{n}.jpg"]; filt += f"[{i}]scale=-2:640[a{i}];"
subprocess.run(["ffmpeg", "-v", "error", "-y", *ent, "-filter_complex", filt + "".join(f"[a{i}]" for i in range(len(itens))) + f"hstack={len(itens)}", "-frames:v", "1", saida], check=True)
