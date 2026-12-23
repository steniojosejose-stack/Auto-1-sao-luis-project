# Ilha de São Luís 39 km × 39 km — Triple-AAA Edition (`v2_pro`)

Remodelagem completa em nível **Triple-AAA** da Ilha de São Luís (`39 km × 39 km`) no **Blender 4.0.2**, preservando o mapa original intacto em [`../mapa_ilha_39km_v1`](../mapa_ilha_39km_v1).

## Destaques da Remodelagem

- **Relevo Off-Road Desafiador (Não-Plano):** Montanhas tropicais de até **182,5 m**, vales profundos, cristas de dunas barcanas, ondulações *cross-axle*, lombadas e sulcos de pneu diretamente nas trilhas para exigir tração e suspensão do veículo.
- **Metade Oeste — Floresta Tropical Densa:** Mais de **22.700 árvores** multi-espécies (incluindo o modelo hiper-realista `Realistic Tree Model`, fotogrametria real **Poly Haven**, Samaúmas gigantes com raízes tabulares e cipós modeladas no Blender 4.0.2, Kapok, Banyan e Babaçus), **4 lagos escavados**, **2 cachoeiras 3D**, sub-bosque denso (Monstera, Heliconia, samambaias, bananeiras, calatheas, bromélias) e micro-detalhes (raízes retorcidas, troncos caídos, tocos, cogumelos 3D, flores silvestres e rochas musgosas).
- **Metade Leste — Dunas de São Luís:** Dunas dourado-claras esculpidas pelo vento com texturas PBR onduladas (*AmbientCG Ground080*), lagoas interdunares azul-turquesa com transparência progressiva nas margens, oásis agrupados de coqueiros/babaçus curvos e vegetação de Restinga.
- **150,16 km de Trilhas Off-Road Interligadas:** 6 circuitos/trilhas com lama profunda, barro vermelho, laterita com pedras, trechos de areia, poças de chuva elípticas moldadas ao caimento 3D e pontes rústicas de madeira sobre riachos.
- **Otimização Triple-AAA:** **609,05 MB (`580,84 MiB`)** em **9 GLBs modulares** (todos `< 95 MB`, prontos para GitHub e streaming) usando apenas **109 draw calls totais**.

## Estrutura dos Arquivos (`mapa_ilha_39km_v2_pro/`)

| Parte | Arquivo | Tamanho | Draw Calls | Descrição |
| :--- | :--- | ---: | ---: | :--- |
| **01** | `saoluis_p01_terreno_floresta_dunas.glb` | `15,99 MB` | `7` | Terreno 600×600 vertex-colored (`0–182,5 m`), Oceano Atlântico `190 km`, lagoas turquesa, 4 lagos na floresta e 2 cachoeiras 3D |
| **02** | `saoluis_p02_trilhas_barro_pontes.glb` | `20,38 MB` | `7` | `150,16 km` de trilhas off-road, sulcos de pneu, poças de lama, pontes rústicas de madeira sobre riachos e raízes nas margens |
| **03** | `saoluis_p03_floresta_densa_bosques_macro.glb` | `64,92 MB` | `3` | `21.500` árvores em bosques macro contínuos + ecótono natural de 500 m entre floresta e dunas |
| **04** | `saoluis_p04_arvores_hiper_realistas_usuario.glb` | `82,26 MB` | `2` | `220` instâncias da árvore hiper-realista (`Realistic Tree Model`) ao longo das trilhas principais |
| **05** | `saoluis_p05_arvores_fotogrametria_polyhaven.glb` | `78,55 MB` | `20` | `111` árvores de fotogrametria real Poly Haven (`island_tree_01..03`, `pachira_aquatica`, `jacaranda_tree`) |
| **06** | `saoluis_p06_floresta_samaumas_kapok_banyan.glb` | `89,03 MB` | `8` | `941` árvores hero: Samaúmas (Blender 4.0.2), Babaçus curvos, Kapok, Banyan, Jungle e Giant-Rooted |
| **07** | `saoluis_p07_subbosque_monstera_arbustos_samambaias.glb` | `78,69 MB` | `11` | `3.848` plantas de sub-bosque: Monstera/Heliconia 3D, arbustos Poly Haven, samambaias, bananeiras, calatheas e bromélias |
| **08** | `saoluis_p08_detalhes_cogumelos_flores_raizes_troncos.glb` | `84,94 MB` | `32` | `1.745` detalhes de chão: raízes gigantes, troncos caídos, tocos, cogumelos 3D, flores silvestres e rochas musgosas |
| **09** | `saoluis_p09_dunas_saoluis_coqueiros_restinga.glb` | `94,30 MB` | `19` | `1.215` props das Dunas de São Luís: grupos de coqueiros/babaçus, arbustos de Restinga, agaves, flores costeiras e pedras |
| **SRC** | `saoluis_ilha_blender.blend` | `30,00 MB` | — | Cena fonte editável no Blender 4.0.2 (terreno, trilhas, pontes, lagos, lagoas e cachoeiras) |

## Como Carregar Todas as 9 Partes Juntas

Todas as partes compartilham a **mesma origem `(0, 0, 0)`** e a **mesma escala (`1 unidade = 1 metro`)**, encaixando perfeitamente sem nenhum ajuste manual.

### Three.js / WebGL

```javascript
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const PARTS = [
  'saoluis_p01_terreno_floresta_dunas.glb',
  'saoluis_p02_trilhas_barro_pontes.glb',
  'saoluis_p03_floresta_densa_bosques_macro.glb',
  'saoluis_p04_arvores_hiper_realistas_usuario.glb',
  'saoluis_p05_arvores_fotogrametria_polyhaven.glb',
  'saoluis_p06_floresta_samaumas_kapok_banyan.glb',
  'saoluis_p07_subbosque_monstera_arbustos_samambaias.glb',
  'saoluis_p08_detalhes_cogumelos_flores_raizes_troncos.glb',
  'saoluis_p09_dunas_saoluis_coqueiros_restinga.glb',
];

const loader = new GLTFLoader();
for (const file of PARTS) {
  const gltf = await loader.loadAsync(`./mapa_ilha_39km_v2_pro/${file}`);
  scene.add(gltf.scene);
}
```

### Blender / Unity / Godot

- **Blender:** Abra `saoluis_ilha_blender.blend` ou importe os 9 `.glb` via `File → Import → glTF 2.0 (.glb/.gltf)` deixando Location `(0, 0, 0)`.
- **Unity / Godot:** Importe os 9 `.glb` na mesma cena na posição `(0, 0, 0)` e gere MeshCollider apenas nas partes `p01` (terreno) e `p02` (trilhas + pontes) para máxima performance de física veicular.

## Créditos e Licenças

- **Realistic Tree Model (CC-BY-4.0):**
  > This work is based on "Realistic Tree Model" (https://sketchfab.com/3d-models/realistic-tree-model-104028c8350a4612b84b5e1c6b409bd4) by aliyeredonarbab (https://sketchfab.com/aliyeredonarbab) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/).
- **Poly Haven (CC0):** Modelos 3D de fotogrametria (`island_tree_01..03`, `pachira_aquatica_01`, `jacaranda_tree`, `shrub_01/03/04`, `fern_02`, `calathea_orbifolia_01`, `root_cluster_01/02`, `dead_tree_trunk`, `flower_gazania`, `celandine_01`, `rock_moss_set_01`, `coast_rocks_04`, `bark_roots_debris`) e texturas PBR (`forest_floor`, `mud_forest`, `weathered_brown_planks`, `muddy_tracks`, `red_dirt_mud_01`, `red_laterite_soil_stones`, `bark_brown_02`).
- **AmbientCG (CC0):** Textura PBR de areia ondulada pelo vento (`Ground080`).
- **GitHub `mintdotgg/free-3d-models` (CC0):** Modelos 3D tropicais complementares (Kapok, Banyan, Jungle Tree, Coconut Palm, Palm Cluster, Banana Plant, Bromeliad, Agave, Mushrooms, Wildflowers, Mossy Logs & Stumps).
- **Blender 4.0.2:** Modelagem do terreno 600×600, trilhas 3D, pontes, cachoeiras, lagos, Samaúmas hero, Babaçus curvos e bosques macro.
