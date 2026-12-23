#!/usr/bin/env python3
"""Junta as partes e gera mapa_ilha_39km.glb. Coloque este script na mesma pasta das partes e rode: python juntar_mapa.py"""
import glob, hashlib
partes = sorted(glob.glob('mapa_ilha_39km.glb.parte*'))
h = hashlib.sha256()
with open('mapa_ilha_39km.glb', 'wb') as out:
    for p in partes:
        b = open(p, 'rb').read()
        out.write(b); h.update(b)
print(len(partes), 'partes juntadas -> mapa_ilha_39km.glb')
print('SHA256:', h.hexdigest())
print('Compare com o final do arquivo SHA256SUMS.txt')
