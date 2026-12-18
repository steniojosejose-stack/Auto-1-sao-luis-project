# Frame Generation em WebGL 2.0

Interpolação de quadros na GPU, em WebGL 2.0 puro (GLSL ES 3.00), inspirada no AMD FSR 3 / FidelityFX Frame Generation.

> **Aviso:** o `amd_fidelityfx_framegeneration_dx12.dll` é um binário compilado (shaders DXIL), sem código-fonte. Ele não pode ser convertido automaticamente para WebGL. Esta biblioteca é uma **reimplementação independente** da mesma ideia, escrita do zero. Não contém código da AMD. A DLL fica na pasta `original-dx12/` só como referência.

## Como funciona
1. Pirâmide de luma (até 5 níveis)
2. Fluxo óptico bidirecional (block matching coarse-to-fine, SAD, refinamento sub-pixel)
3. Mediana vetorial 3x3 em cada nível
4. Interpolação: dois candidatos de movimento (A→B e B→A), escolhe o de menor erro fotométrico, e cai para o quadro mais próximo onde o erro é alto (oclusões)

## Uso
```html
<script src="framegen-webgl2.js"></script>
<script>
  const gl = canvas.getContext('webgl2');
  const fg = new FrameGenGL(gl, { width: 960, height: 540 });

  // a cada frame REAL do jogo (calcula o fluxo):
  fg.pushFrame(canvasOuVideo);        // ou fg.pushTexture(tex)

  // a cada frame de TELA, t entre 0 e 1:
  fg.interpolate(0.5);                // 2x
  // 3x: interpolate(1/3) e interpolate(2/3)
</script>
```
`demo.html` mostra comparação lado a lado (sem FG / com FG), visualização do fluxo e mapa de erro.

## Opções do construtor
`width`, `height` (tamanho do frame, obrigatório), `flowScale` (0.25 / 0.5 / 1.0, padrão 0.5), `levels`, `iterations`, `lambda`, `errLo`, `errHi`.

## Limites
- Exige uma frame de atraso (interpola entre o anterior e o atual).
- Alcance de movimento ~120 px por quadro com `flowScale` 0.5.
- HUD: desenhe a interface **depois** de `interpolate()` para ela não ser distorcida.
- Teste (Chromium com render por software, cena sintética): +5 a +6 dB de PSNR sobre blend simples em t=0.5.
