#!/usr/bin/env python3
"""Junta varios .glb (blocos da cidade) em UM unico .glb.
Uso:  python juntar_glb.py PASTA_COM_BLOCOS SAIDA.glb
Exemplo:  python juntar_glb.py cidade Sao_Luis_completo.glb
Precisa so do Python 3 (sem instalar nada). O arquivo final tem o tamanho da soma dos blocos
(~900 MB) e precisa de bastante RAM para abrir (recomendado 8 GB+)."""
import sys, json, struct, glob, os
def ler(p):
    d=open(p,'rb').read()
    _,_,_=struct.unpack('<III',d[:12]);o=12;J=B=None
    while o<len(d):
        n,t=struct.unpack('<II',d[o:o+8]);ch=d[o+8:o+8+n];o+=8+n
        if t==0x4E4F534A: J=json.loads(ch)
        elif t==0x004E4942: B=ch
    return J,B
def main(pasta,saida):
    arqs=sorted(glob.glob(os.path.join(pasta,'*.glb')))
    if not arqs: sys.exit('nenhum .glb em '+pasta)
    out={'asset':{'version':'2.0','generator':'juntar_glb'},'scene':0,'scenes':[{'nodes':[]}],'nodes':[],'meshes':[],'materials':[],'accessors':[],'bufferViews':[],'images':[],'textures':[],'samplers':None,'buffers':[{'byteLength':0}]}
    binf=open(saida+'.tmp','wb');pos=0
    for k,p in enumerate(arqs):
        J,B=ler(p)
        while pos%4: binf.write(b'\0');pos+=1
        base=pos;binf.write(B);pos+=len(B)
        if out['samplers'] is None: out['samplers']=J.get('samplers',[])
        bv0=len(out['bufferViews']);ac0=len(out['accessors']);im0=len(out['images']);tx0=len(out['textures']);ma0=len(out['materials']);me0=len(out['meshes'])
        for bv in J['bufferViews']:
            bv=dict(bv);bv['byteOffset']=bv.get('byteOffset',0)+base;bv['buffer']=0;out['bufferViews'].append(bv)
        for a in J['accessors']:
            a=dict(a);a['bufferView']+=bv0;out['accessors'].append(a)
        for im in J.get('images',[]):
            im=dict(im);im['bufferView']+=bv0;out['images'].append(im)
        for t in J.get('textures',[]):
            t=dict(t);t['source']+=im0;out['textures'].append(t)
        for m in J['materials']:
            m=json.loads(json.dumps(m))
            pb=m.get('pbrMetallicRoughness',{})
            if 'baseColorTexture' in pb: pb['baseColorTexture']['index']+=tx0
            if 'normalTexture' in m: m['normalTexture']['index']+=tx0
            out['materials'].append(m)
        for me in J['meshes']:
            me=json.loads(json.dumps(me))
            for pr in me['primitives']:
                pr['attributes']={n:v+ac0 for n,v in pr['attributes'].items()};pr['indices']+=ac0;pr['material']+=ma0
            out['meshes'].append(me)
        out['nodes'].append({'name':os.path.splitext(os.path.basename(p))[0],'mesh':me0+0});out['scenes'][0]['nodes'].append(len(out['nodes'])-1)
        print(k+1,'/',len(arqs),os.path.basename(p),flush=True)
    while pos%4: binf.write(b'\0');pos+=1
    binf.close();out['buffers'][0]['byteLength']=pos
    if not out['images']: out.pop('images');out.pop('textures')
    js=json.dumps(out,separators=(',',':')).encode();js+=b' '*((4-len(js)%4)%4)
    tot=12+8+len(js)+8+pos
    if tot>=2**32: sys.exit('arquivo passaria de 4 GB (limite do GLB)')
    with open(saida,'wb') as f:
        f.write(struct.pack('<III',0x46546C67,2,tot));f.write(struct.pack('<II',len(js),0x4E4F534A));f.write(js)
        f.write(struct.pack('<II',pos,0x004E4942))
        with open(saida+'.tmp','rb') as t:
            while True:
                c=t.read(1<<24)
                if not c: break
                f.write(c)
    os.remove(saida+'.tmp');print('pronto:',saida,round(tot/1e6),'MB')
if __name__=='__main__':
    if len(sys.argv)<3: sys.exit(__doc__)
    main(sys.argv[1],sys.argv[2])
