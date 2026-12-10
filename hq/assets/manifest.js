// Crozier HQ — External CC0 Poly Haven & Bespoke Art Asset Manifest
// Load immediately before /web/textures.js so window.CrozierTextures.loadPBRSet() & barn.js can consume it synchronously.
window.CROZIER_ASSET_MANIFEST = {
  "version": "1.0.0",
  "generatedBy": "Crozier HQ Asset Pack Builder",
  "hdri": "./assets/hdri/autumn_meadow_1k.hdr",
  "hdris": {
    "primary": {
      "url": "./assets/hdri/autumn_meadow_1k.hdr",
      "polyHavenId": "autumn_meadow",
      "license": "CC0",
      "sizeKB": 1555.2,
      "notes": "Warm golden-hour countryside daylight HDRI (1K floating-point .hdr) for natural IBL reflections on stone, oak, brass, and glass."
    },
    "pureSky": {
      "url": "./assets/hdri/autumn_field_puresky_1k.hdr",
      "polyHavenId": "autumn_field_puresky",
      "license": "CC0",
      "sizeKB": 1067.4,
      "notes": "Clean golden-hour pure sky dome HDRI (1K .hdr) for crisp studio reflections without ground clutter."
    }
  },
  "textures": {
    "limestoneWall": {
      "map": "./assets/textures/cotswold_stone/diff.jpg",
      "normalMap": "./assets/textures/cotswold_stone/nor_gl.jpg",
      "roughnessMap": "./assets/textures/cotswold_stone/rough.jpg",
      "polyHavenId": "sandstone_blocks_05",
      "license": "CC0",
      "recommendedTint": "#f2e7d2",
      "recommendedRepeat": [
        2,
        2
      ],
      "sizeKB": 2022.5,
      "notes": "Coursed dressed warm limestone masonry blocks; ideal for Cotswold honey-limestone walls, archways, and pilasters."
    },
    "flagstoneFloor": {
      "map": "./assets/textures/carrara_marble/diff.jpg",
      "normalMap": "./assets/textures/carrara_marble/nor_gl.jpg",
      "roughnessMap": "./assets/textures/carrara_marble/rough.jpg",
      "polyHavenId": "marble_01",
      "license": "CC0",
      "recommendedTint": "#f0e5d1",
      "recommendedRepeat": [
        3.5,
        7.0
      ],
      "sizeKB": 1240.0,
      "notes": "Warm honed honey-buff Cotswold limestone flagstone slabs with crisp mortar seams and varied stone sheen."
    },
    "dressedLimestone": {
      "map": "./assets/textures/dressed_ashlar/diff.jpg",
      "normalMap": "./assets/textures/dressed_ashlar/nor_gl.jpg",
      "roughnessMap": "./assets/textures/dressed_ashlar/rough.jpg",
      "polyHavenId": "sandstone_blocks_04",
      "license": "CC0",
      "recommendedTint": "#efe3cc",
      "recommendedRepeat": [
        1.4,
        1.4
      ],
      "sizeKB": 1150.0,
      "notes": "Clean honed dressed Cotswold limestone blocks for arch voussoirs, keystones, pilasters, and window sills."
    },
    "oakPlanks": {
      "map": "./assets/textures/oak_floor/diff.jpg",
      "normalMap": "./assets/textures/oak_floor/nor_gl.jpg",
      "roughnessMap": "./assets/textures/oak_floor/rough.jpg",
      "polyHavenId": "wood_floor",
      "license": "CC0",
      "recommendedTint": "#f2e2ca",
      "recommendedRepeat": [
        4,
        5
      ],
      "sizeKB": 1646.0,
      "notes": "Wide-plank oiled natural honey-oak floorboards; ideal for Library, Screening Room, Mezzanine, and oak joinery."
    },
    "smokedOak": {
      "map": "./assets/textures/aged_oak_beam/diff.jpg",
      "normalMap": "./assets/textures/aged_oak_beam/nor_gl.jpg",
      "roughnessMap": "./assets/textures/aged_oak_beam/rough.jpg",
      "polyHavenId": "dark_wood",
      "license": "CC0",
      "recommendedTint": "#d4c3b0",
      "recommendedRepeat": [
        2,
        1
      ],
      "sizeKB": 1634.3,
      "notes": "Deep aged dark oak & walnut grain; ideal for heavy roof trusses, timber lintels, rafters, and walnut furniture."
    },
    "limePlaster": {
      "map": "./assets/textures/venetian_ochre_plaster/diff.jpg",
      "normalMap": "./assets/textures/venetian_ochre_plaster/nor_gl.jpg",
      "roughnessMap": "./assets/textures/venetian_ochre_plaster/rough.jpg",
      "polyHavenId": "clay_plaster",
      "license": "CC0",
      "recommendedTint": "#f5ead6",
      "recommendedRepeat": [
        3.2,
        2.2
      ],
      "sizeKB": 820.0,
      "notes": "Hand-trowelled warm Venetian ochre limewash plaster with real mineral relief and soft trowel sheen."
    },
    "oiledWalnut": {
      "map": "./assets/textures/walnut_veneer/diff.jpg",
      "normalMap": "./assets/textures/walnut_veneer/nor_gl.jpg",
      "roughnessMap": "./assets/textures/walnut_veneer/rough.jpg",
      "polyHavenId": "american_walnut_veneer",
      "license": "CC0",
      "recommendedTint": "#dfb68c",
      "recommendedRepeat": [
        1.5,
        1.5
      ],
      "sizeKB": 1120.0,
      "notes": "Rich oiled figured American walnut grain for museum plinths, acoustic slats, Hi-Fi credenza, and TV surround."
    },
    "honeyOak": {
      "map": "./assets/textures/honey_oak_veneer/diff.jpg",
      "normalMap": "./assets/textures/honey_oak_veneer/nor_gl.jpg",
      "roughnessMap": "./assets/textures/honey_oak_veneer/rough.jpg",
      "polyHavenId": "oak_veneer_01",
      "license": "CC0",
      "recommendedTint": "#eedcc2",
      "recommendedRepeat": [
        1.5,
        1.5
      ],
      "sizeKB": 1180.0,
      "notes": "Natural honey-oak cathedral veneer grain for studio desks, reading tables, bookshelves, and flat-file chest."
    },
    "weatheredOak": {
      "map": "./assets/textures/weathered_oak/diff.jpg",
      "normalMap": "./assets/textures/weathered_oak/nor_gl.jpg",
      "roughnessMap": "./assets/textures/weathered_oak/rough.jpg",
      "polyHavenId": "wood_planks",
      "license": "CC0",
      "recommendedTint": "#b89c7c",
      "recommendedRepeat": [
        1.6,
        1.0
      ],
      "sizeKB": 1340.0,
      "notes": "Hand-adzed weathered heritage oak planks & beams for portal jambs, lintels, and king-post roof trusses."
    },
    "oakBark": {
      "map": "./assets/textures/oak_bark/diff.jpg",
      "normalMap": "./assets/textures/oak_bark/nor_gl.jpg",
      "roughnessMap": "./assets/textures/oak_bark/rough.jpg",
      "polyHavenId": "bark_brown_02",
      "license": "CC0",
      "recommendedTint": "#c8beae",
      "recommendedRepeat": [
        2.0,
        3.0
      ],
      "sizeKB": 1450.0,
      "notes": "Deep-furrowed mossy English oak bark for Wye Valley hedgerow tree trunks and boughs."
    },
    "statuarioMarble": {
      "map": "./assets/textures/statuario_marble/diff.jpg",
      "normalMap": "./assets/textures/statuario_marble/nor_gl.jpg",
      "roughnessMap": "./assets/textures/statuario_marble/rough.jpg",
      "polyHavenId": "procedural_statuario_cc0",
      "license": "CC0",
      "recommendedTint": "#faf7f2",
      "recommendedRepeat": [
        1.5,
        1.5
      ],
      "sizeKB": 480.0,
      "notes": "Veined Italian Carrara/Statuario white marble for classical fluted pedestals and sculptures."
    },
    "cotswoldGravel": {
      "map": "./assets/textures/pebble_gravel/diff.jpg",
      "normalMap": "./assets/textures/pebble_gravel/nor_gl.jpg",
      "roughnessMap": "./assets/textures/pebble_gravel/rough.jpg",
      "polyHavenId": "gravel_floor",
      "license": "CC0",
      "recommendedTint": "#e4d5b8",
      "recommendedRepeat": [
        1.0,
        1.0
      ],
      "sizeKB": 1520.0,
      "notes": "Warm Cotswold limestone gravel pebbles for curving garden and meadow tracks."
    },
    "meadowGrass": {
      "map": "./assets/textures/meadow_grass/diff.jpg",
      "normalMap": "./assets/textures/meadow_grass/nor_gl.jpg",
      "roughnessMap": "./assets/textures/meadow_grass/rough.jpg",
      "polyHavenId": "leafy_grass",
      "license": "CC0",
      "recommendedTint": "#c8d0a4",
      "recommendedRepeat": [
        16,
        14
      ],
      "sizeKB": 1620.0,
      "notes": "Lush Wye Valley leafy meadow grass and clover ground cover."
    },
    "welshSlate": {
      "map": "./assets/textures/welsh_slate/diff.jpg",
      "normalMap": "./assets/textures/welsh_slate/nor_gl.jpg",
      "roughnessMap": "./assets/textures/welsh_slate/rough.jpg",
      "polyHavenId": "roof_slates_02",
      "license": "CC0",
      "recommendedTint": "#727980",
      "recommendedRepeat": [
        4,
        3
      ],
      "sizeKB": 1410.0,
      "notes": "Weathered Welsh slate roof tiles for exterior pitched and lean-to roofs."
    },
    "tuftedLeather": {
      "map": "./assets/textures/tufted_leather/diff.jpg",
      "normalMap": "./assets/textures/tufted_leather/nor_gl.jpg",
      "roughnessMap": "./assets/textures/tufted_leather/rough.jpg",
      "polyHavenId": "brown_leather",
      "license": "CC0",
      "recommendedTint": "#9c623d",
      "recommendedRepeat": [
        2,
        2
      ],
      "sizeKB": 980.0,
      "notes": "Rich grained dark saddle leather for seating and studio desk blotters."
    },
    "terracottaClay": {
      "map": "./assets/textures/venetian_plaster/diff.jpg",
      "normalMap": "./assets/textures/venetian_plaster/nor_gl.jpg",
      "roughnessMap": "./assets/textures/venetian_plaster/rough.jpg",
      "polyHavenId": "clay_plaster",
      "license": "CC0",
      "recommendedTint": "#c46844",
      "recommendedRepeat": [
        2,
        2
      ],
      "sizeKB": 620.0,
      "notes": "Porous unglazed terracotta clay grain for botanical planters and pots."
    },
    "rubbleLimestone": {
      "map": "./assets/textures/rubble_limestone/diff.jpg",
      "normalMap": "./assets/textures/rubble_limestone/nor_gl.jpg",
      "roughnessMap": "./assets/textures/rubble_limestone/rough.jpg",
      "polyHavenId": "large_sandstone_blocks_01",
      "license": "CC0",
      "recommendedTint": "#d2c4a8",
      "recommendedRepeat": [
        0.7,
        0.5
      ],
      "sizeKB": 1480.0,
      "notes": "Chunky hand-stacked Cotswold dry-stone rubble masonry for exterior field boundary walls."
    },
    "woolRug": {
      "map": "./assets/textures/woven_wool_rug/diff.jpg",
      "normalMap": "./assets/textures/woven_wool_rug/nor_gl.jpg",
      "roughnessMap": "./assets/textures/woven_wool_rug/rough.jpg",
      "polyHavenId": "procedural_wool_boucle_cc0",
      "license": "CC0",
      "recommendedTint": "#e5dcc8",
      "recommendedRepeat": [
        4.2,
        3.6
      ],
      "sizeKB": 680.0,
      "notes": "Warm Cotswold oatmeal-taupe woven wool bouclé textile rug for Screening Snug and Library."
    },
    "blackenedSteel": {
      "map": "./assets/textures/blackened_steel/diff.jpg",
      "normalMap": "./assets/textures/blackened_steel/nor_gl.jpg",
      "roughnessMap": "./assets/textures/blackened_steel/rough.jpg",
      "polyHavenId": "blue_metal_plate",
      "license": "CC0",
      "recommendedTint": "#262c33",
      "recommendedRepeat": [
        1,
        1
      ],
      "sizeKB": 1012.1,
      "notes": "Brushed dark architectural metal plate; ideal for Crittall steel-framed glazing, stair stringers, and foundry hardware."
    },
    "slateFloor": {
      "map": "./assets/textures/slate_flagstone/diff.jpg",
      "normalMap": "./assets/textures/slate_flagstone/nor_gl.jpg",
      "roughnessMap": "./assets/textures/slate_flagstone/rough.jpg",
      "polyHavenId": "large_floor_tiles_02",
      "license": "CC0",
      "recommendedTint": "#d8d6cf",
      "recommendedRepeat": [
        4,
        4
      ],
      "sizeKB": 1193.4,
      "notes": "Honed dark charcoal-slate architectural floor tiles; optional high-contrast paving for hearth, entry threshold, or workshop plinth bay."
    }
  },
  "art": [
    {
      "id": "art-blossfeldt-crozier",
      "url": "./assets/art/blossfeldt_crozier.jpg",
      "title": "Pteridium aquilinum \u2014 Unfurling Crozier",
      "subtitle": "Karl Blossfeldt-style macro photogravure on archival rag paper",
      "kicker": "Plate I \u00b7 Botanical Photogravure",
      "medium": "Sepia-charcoal macro photogravure on cotton rag",
      "dimensions": "132 \u00d7 165 cm (oiled walnut frame)",
      "year": "2026 \u00b7 Crozier Foundry Archive",
      "aspect": 0.8,
      "sizeKB": 173.6,
      "source": "Generated via gcp-gemini (gemini-3-pro-image)"
    },
    {
      "id": "art-wye-valley-golden",
      "url": "./assets/art/wye_valley_golden_hour.jpg",
      "title": "St Briavels & Wye Valley \u2014 Golden Hour",
      "subtitle": "Pastoral oil study of Cotswold walls, oak woods & autumn bracken",
      "kicker": "Plate II \u00b7 Field 5 Landscape",
      "medium": "Impasto oil on linen canvas",
      "dimensions": "118 \u00d7 148 cm (brushed brass frame)",
      "year": "2026 \u00b7 Gloucestershire",
      "aspect": 0.8,
      "sizeKB": 326.6,
      "source": "Generated via gcp-gemini (gemini-3-pro-image)"
    },
    {
      "id": "art-foundry-blueprint",
      "url": "./assets/art/crozier_foundry_blueprint.jpg",
      "title": "Crozier Botanical Foundry \u2014 Mechanical Plate",
      "subtitle": "19th-century ink elevation of tracked pruning robot & coiled frond",
      "kicker": "Plate III \u00b7 Foundry Engineering Monograph",
      "medium": "Prussian blue & terracotta ink plate on cream cotton rag",
      "dimensions": "130 \u00d7 162 cm (oiled walnut frame)",
      "year": "2026 \u00b7 Option C Study",
      "aspect": 0.8,
      "sizeKB": 267.6,
      "source": "Generated via gcp-gemini (gemini-3-pro-image)"
    },
    {
      "id": "art-gloucestershire-herbarium",
      "url": "./assets/art/gloucestershire_herbarium.jpg",
      "title": "Gloucestershire Woodland Flora \u2014 Herbarium Sheet",
      "subtitle": "Pressed foxglove, wild bluebell, wood sorrel & bracken frond",
      "kicker": "Plate IV \u00b7 Native Flora Reference",
      "medium": "Mounted botanical specimens on archival linen with gold-leaf rule",
      "dimensions": "118 \u00d7 148 cm (dark oak frame)",
      "year": "2026 \u00b7 Wye Valley Recovery Target",
      "aspect": 0.8,
      "sizeKB": 231.2,
      "source": "Generated via gcp-gemini (gemini-3-pro-image)"
    },
    {
      "id": "art-cyanotype",
      "url": "./assets/art/plate_01_pteridium_cyanotype.jpg",
      "title": "Pteridium aquilinum \u2014 Prussian Cyanotype Sunprint",
      "subtitle": "1850s Anna Atkins-style ferric cyanotype photogram of tripinnate Wye Valley bracken on handmade cotton rag paper",
      "kicker": "Fig. I \u00b7 Botanical Sunprint",
      "medium": "Ferric ammonium citrate cyanotype on 300gsm deckle-edge cotton rag",
      "dimensions": "102 \u00d7 132 cm (light oak gallery frame)",
      "year": "2026 \u00b7 St Briavels Herbarium",
      "aspect": 0.75,
      "sizeKB": 224.3,
      "source": "Generated via gcp-gemini (gemini-3-pro-image) from Atkins & Moore plates"
    },
    {
      "id": "art-blueprint",
      "url": "./assets/art/plate_02_cutter_v23_plate.jpg?v=cad2",
      "title": "Crozier Cutter Head v2.3 \u2014 Engineering Cyanotype",
      "subtitle": "Direct CAD Prussian cyanotype isometric & top plan of the 43\u00b0 continuous anvil lead-in ramp, recessed Stanley 1992 trapezoidal blade, moving shear jaw, cream HDPE anvil insert, STS3215 servo, and upright wrist-camera tower",
      "kicker": "Fig. II \u00b7 Mechanical Schematic",
      "medium": "Chalk-white & safety-orange technical cyanotype rendered from real CAD STLs",
      "dimensions": "92 \u00d7 118 cm (brushed brass gallery frame)",
      "year": "2026 \u00b7 43\u00b0 Anvil Ramp \u00b7 St Briavels",
      "aspect": 0.75,
      "sizeKB": 175.6,
      "source": "Rendered directly from audited Cutter v2.3 D-frame CAD STLs (Three.js hidden-line cyanotype)"
    },
    {
      "id": "art-fiddlehead-study",
      "url": "./assets/art/plate_03_crozier_fiddlehead_study.jpg",
      "title": "Crozier \u00b7 Filicifraga \u2014 Fiddlehead & Rhizome Study",
      "subtitle": "Twin unfurling bracken croziers rising from a finely engraved subterranean creeping rhizome on hand-coated Prussian cyanotype rag",
      "kicker": "Fig. III \u00b7 Botanical Monograph",
      "medium": "Sepia-ochre photogravure & botanical ink on Prussian cyanotype rag",
      "dimensions": "100 \u00d7 130 cm (light oak gallery frame)",
      "year": "2026 \u00b7 Wye Valley Botanical Archive",
      "aspect": 0.75,
      "sizeKB": 178.0,
      "source": "Generated via gcp-gemini (gemini-3-pro-image) from Blossfeldt & Moore plates"
    },
    {
      "id": "art-chassis-elevation",
      "url": "./assets/art/plate_04_crozier_chassis_elevation.jpg?v=cad2",
      "title": "Crozier No. 1 \u2014 Plywood Drive-Mule Elevation & Plan",
      "subtitle": "Direct CAD orthographic side elevation and top plan of the audited 522 \u00d7 400 mm chopped plywood deck, truss-haunched gantry cheeks, twin \u00d8165 mm hub wheels, rear skis with HDPE shoes, fixed rear E-stop & S1 pods, and inverted SO-101 arm with Cutter v2.3",
      "kicker": "Fig. IV \u00b7 Field Elevation",
      "medium": "White, ochre & safety-orange orthographic cyanotype rendered from real CAD GLB",
      "dimensions": "92 \u00d7 118 cm (brushed brass gallery frame)",
      "year": "2026 \u00b7 Wye Valley \u00b7 Scale 1:10",
      "aspect": 0.75,
      "sizeKB": 176.4,
      "source": "Rendered directly from audited crozier_plywood_drive_mule.glb + SO-101 FK Approach pose"
    }
  ],
  "vinylSleeve": "./assets/art/vinyl_sleeve_wye.jpg",
  "vinylSleeveMeta": {
    "url": "./assets/art/vinyl_sleeve_wye.jpg",
    "title": "Wye Valley Morning Sessions",
    "subtitle": "Mid-century geometric crozier spiral LP sleeve (1:1)",
    "sizeKB": 160.7,
    "source": "Generated via gcp-gemini (gemini-3-pro-image)"
  },
  "models": {
    "sofa": "./assets/models/sofa_02/sofa_02_1k.gltf",
    "armchair": "./assets/models/mid_century_lounge_chair/mid_century_lounge_chair_1k.gltf",
    "coffeeTable": "./assets/models/coffee_table_round_01/coffee_table_round_01_1k.gltf",
    "fern": "./assets/models/fern_02/fern_02_1k.gltf",
    "plant2": "./assets/models/potted_plant_02/potted_plant_02_1k.gltf",
    "plant3": "./assets/models/potted_plant_04/potted_plant_04_1k.gltf",
    "deskLamp": "./assets/models/desk_lamp_arm_01/desk_lamp_arm_01_1k.gltf",
    "mug": "./assets/models/jug_01/jug_01_1k.gltf",
    "books": "./assets/models/book_encyclopedia_set_01/book_encyclopedia_set_01_1k.gltf",
    "stool": "./assets/models/wooden_stool_02/wooden_stool_02_1k.gltf",
    "cabinet": "./assets/models/modern_wooden_cabinet/modern_wooden_cabinet_1k.gltf",
    "marbleBust": "./assets/models/marble_bust_01/marble_bust_01_1k.gltf",
    "sofaVintage": "./assets/models/sofa_03/sofa_03_1k.gltf",
    "modernArmchair": "./assets/models/modern_arm_chair_01/modern_arm_chair_01_1k.gltf",
    "ceramicVase": "./assets/models/ceramic_vase_01/ceramic_vase_01_1k.gltf",
    "antiqueVase": "./assets/models/antique_ceramic_vase_01/antique_ceramic_vase_01_1k.gltf",
    "brassVase": "./assets/models/brass_vase_03/brass_vase_03_1k.gltf",
    "benchVice": "./assets/models/bench_vice_01/bench_vice_01_1k.gltf",
    "metalToolbox": "./assets/models/metal_toolbox/metal_toolbox_1k.gltf",
    "pliers": "./assets/models/pliers/pliers_1k.gltf",
    "wrench": "./assets/models/combination_wrench/combination_wrench_1k.gltf"
  },
  "modelMeta": {
    "sofa": {
      "url": "./assets/models/sofa_02/sofa_02_1k.gltf",
      "polyHavenId": "sofa_02",
      "license": "CC0",
      "nativeDimsMeters": [
        1.807,
        0.709,
        0.818
      ],
      "recommendedHeight": 0.78,
      "sizeKB": 417.2,
      "notes": "Clean contemporary 2-3 seater lounge sofa; ideal centerpiece for the Screening / TV Room."
    },
    "armchair": {
      "url": "./assets/models/mid_century_lounge_chair/mid_century_lounge_chair_1k.gltf",
      "polyHavenId": "mid_century_lounge_chair",
      "license": "CC0",
      "nativeDimsMeters": [
        1.009,
        1.169,
        1.19
      ],
      "recommendedHeight": 0.92,
      "sizeKB": 2038.1,
      "notes": "Iconic mid-century walnut & leather lounge armchair; ideal for Screening Room, Library reading corner, and Gallery."
    },
    "coffeeTable": {
      "url": "./assets/models/coffee_table_round_01/coffee_table_round_01_1k.gltf",
      "polyHavenId": "coffee_table_round_01",
      "license": "CC0",
      "nativeDimsMeters": [
        1.301,
        0.491,
        1.301
      ],
      "recommendedHeight": 0.44,
      "sizeKB": 1526.5,
      "notes": "Round architectural stone/metal coffee table; pair in front of sofa_02 on woolRug."
    },
    "fern": {
      "url": "./assets/models/fern_02/fern_02_1k.gltf",
      "polyHavenId": "fern_02",
      "license": "CC0",
      "nativeDimsMeters": [
        0.99,
        0.428,
        0.894
      ],
      "recommendedHeight": 0.55,
      "sizeKB": 1119.5,
      "notes": "Lush woodland fern cluster (no pot); drop into raised limestone planters, terracotta pots, or courtyard beds."
    },
    "plant2": {
      "url": "./assets/models/potted_plant_02/potted_plant_02_1k.gltf",
      "polyHavenId": "potted_plant_02",
      "license": "CC0",
      "nativeDimsMeters": [
        0.729,
        0.633,
        0.757
      ],
      "recommendedHeight": 0.95,
      "sizeKB": 2572.9,
      "notes": "Full leafy indoor botanical plant in stoneware pot; ideal flanking sunlit archways and room corners."
    },
    "plant3": {
      "url": "./assets/models/potted_plant_04/potted_plant_04_1k.gltf",
      "polyHavenId": "potted_plant_04",
      "license": "CC0",
      "nativeDimsMeters": [
        0.168,
        0.267,
        0.185
      ],
      "recommendedHeight": 0.42,
      "sizeKB": 2072.9,
      "notes": "Compact sculptural tabletop potted plant; ideal on credenzas, deep limestone windowsills, and bookshelves."
    },
    "deskLamp": {
      "url": "./assets/models/desk_lamp_arm_01/desk_lamp_arm_01_1k.gltf",
      "polyHavenId": "desk_lamp_arm_01",
      "license": "CC0",
      "nativeDimsMeters": [
        0.202,
        0.893,
        0.614
      ],
      "recommendedHeight": 0.52,
      "sizeKB": 2808.6,
      "notes": "Articulated architectural swing-arm desk lamp; place on Principal Desk, Press Table, or Studio Desks."
    },
    "mug": {
      "url": "./assets/models/jug_01/jug_01_1k.gltf",
      "polyHavenId": "jug_01",
      "license": "CC0",
      "nativeDimsMeters": [
        0.275,
        0.211,
        0.168
      ],
      "recommendedHeight": 0.18,
      "sizeKB": 1199.0,
      "notes": "Glazed cream stoneware ceramic pitcher/jug; place on coffee table, press table, or sideboard."
    },
    "books": {
      "url": "./assets/models/book_encyclopedia_set_01/book_encyclopedia_set_01_1k.gltf",
      "polyHavenId": "book_encyclopedia_set_01",
      "license": "CC0",
      "nativeDimsMeters": [
        0.039,
        0.237,
        0.163
      ],
      "recommendedHeight": 0.26,
      "sizeKB": 3184.6,
      "notes": "Vintage cloth/leather-bound encyclopedia book volumes; place on coffee table, credenza, or library shelves."
    },
    "stool": {
      "url": "./assets/models/wooden_stool_02/wooden_stool_02_1k.gltf",
      "polyHavenId": "wooden_stool_02",
      "license": "CC0",
      "nativeDimsMeters": [
        0.265,
        0.182,
        0.183
      ],
      "recommendedHeight": 0.48,
      "sizeKB": 2593.8,
      "notes": "Handcrafted turned timber workshop stool; ideal near robot workbenches and studio drafting tables."
    },
    "cabinet": {
      "url": "./assets/models/modern_wooden_cabinet/modern_wooden_cabinet_1k.gltf",
      "polyHavenId": "modern_wooden_cabinet",
      "license": "CC0",
      "nativeDimsMeters": [
        2.44,
        0.68,
        0.684
      ],
      "recommendedHeight": 0.72,
      "sizeKB": 2788.6,
      "notes": "Sleek mid-century natural wood credenza/sideboard (2.44m wide); ideal for TV console, Hi-Fi credenza, or Gallery console."
    }
  },
  "npcs": {
    "man_suit": { "url": "./assets/models/npcs/man_suit.glb", "license": "CC0", "source": "Quaternius Ultimate Modular Men" },
    "man_casual": { "url": "./assets/models/npcs/man_casual.glb", "license": "CC0", "source": "Quaternius Ultimate Modular Men" },
    "man_field": { "url": "./assets/models/npcs/man_field.glb", "license": "CC0", "source": "Quaternius Ultimate Modular Men" },
    "man_hoodie": { "url": "./assets/models/npcs/man_hoodie.glb", "license": "CC0", "source": "Quaternius Ultimate Modular Men" },
    "woman_casual": { "url": "./assets/models/npcs/woman_casual.glb", "license": "CC0", "source": "Quaternius Ultimate Modular Women" },
    "woman_studio": { "url": "./assets/models/npcs/woman_studio.glb", "license": "CC0", "source": "Quaternius Ultimate Modular Women" }
  }
};
