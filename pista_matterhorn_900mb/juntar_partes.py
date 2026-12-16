# Junta as partes e confere se algum download veio quebrado.
# Uso: coloque este arquivo na mesma pasta das partes e rode:  python juntar_partes.py
import hashlib, glob, sys
esp = dict(l.split()[::-1] for l in open('PARTES_SHA256.txt') if l.strip())
partes = sorted(glob.glob('Pista_Matterhorn_900.glb.parte*'))
if len(partes) != 10: sys.exit(f'Faltam partes: achei {len(partes)} de 10')
ruins = []
for p in partes:
    h = hashlib.sha256(open(p,'rb').read()).hexdigest()
    ok = esp.get(p) == h; print(p, 'OK' if ok else 'QUEBRADA - baixe de novo')
    if not ok: ruins.append(p)
if ruins: sys.exit('Baixe de novo: ' + ', '.join(ruins))
with open('Pista_Matterhorn_900.glb','wb') as o:
    for p in partes: o.write(open(p,'rb').read())
print('Pronto: Pista_Matterhorn_900.glb (880 MB)')
