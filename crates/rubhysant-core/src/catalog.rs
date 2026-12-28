//! The curated RUBHYSANT catalog: puzzles, acts, trials and achievements.

use crate::puzzle::{MosaicTopology, Puzzle, PuzzleKind};
use crate::rng::seed_from;
#[cfg(feature = "solver")]
use crate::solver::solver_available;
use serde::{Deserialize, Serialize};
use std::sync::OnceLock;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PuzzleDef {
    pub id: String,
    pub name: String,
    pub name_en: String,
    pub kind: PuzzleKind,
    pub family: String,
    pub dim: u8,
    pub size_label: String,
    pub difficulty: u8,
    pub virtual_only: bool,
    pub physical: bool,
    pub tags: Vec<String>,
    pub blurb: String,
    pub blurb_en: String,
    pub accent: String,
    pub scramble_len: u32,
    pub par_moves: u32,
    pub par_time_ms: u32,
    pub solver: bool,
    pub render_mode: String,
    pub trial_id: String,
    pub act: u8,
    pub order: u32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Trial {
    pub id: String,
    pub puzzle_id: String,
    pub act: u8,
    pub order: u32,
    pub title: String,
    pub title_en: String,
    pub brief: String,
    pub brief_en: String,
    pub seed: u64,
    pub par_moves: u32,
    pub par_time_ms: u32,
    pub reward_xp: u32,
    pub reward_credits: u32,
    pub requires: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Act {
    pub number: u8,
    pub id: String,
    pub title: String,
    pub title_en: String,
    pub subtitle: String,
    pub subtitle_en: String,
    pub accent: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AchievementDef {
    pub id: String,
    pub name: String,
    pub name_en: String,
    pub desc: String,
    pub desc_en: String,
    pub icon: String,
    pub xp: u32,
}

pub fn acts() -> Vec<Act> {
    acts_ref().clone()
}

pub fn acts_ref() -> &'static Vec<Act> {
    static CACHE: OnceLock<Vec<Act>> = OnceLock::new();
    CACHE.get_or_init(build_acts)
}

fn build_acts() -> Vec<Act> {
    vec![
        Act {
            number: 1,
            id: "act-1".into(),
            title: "Fajar".into(),
            title_en: "First Light".into(),
            subtitle: "Dari mosaik dua dimensi hingga kubus pertama.".into(),
            subtitle_en: "From a two-dimensional mosaic to the first cube.".into(),
            accent: "#5ef2ff".into(),
        },
        Act {
            number: 2,
            id: "act-2".into(),
            title: "Cakrawala Ketiga".into(),
            title_en: "The Third Horizon".into(),
            subtitle: "Kuasai kubus besar dan kuboid.".into(),
            subtitle_en: "Master the big cubes and the cuboids.".into(),
            accent: "#ff4fd8".into(),
        },
        Act {
            number: 3,
            id: "act-3".into(),
            title: "Gerbang Keempat".into(),
            title_en: "The Fourth Gate".into(),
            subtitle: "Tesseract, torus, dan botol Klein.".into(),
            subtitle_en: "Tesseracts, tori and the Klein bottle.".into(),
            accent: "#8b7bff".into(),
        },
        Act {
            number: 4,
            id: "act-4".into(),
            title: "Melampaui Bayangan".into(),
            title_en: "Beyond the Shadow".into(),
            subtitle: "Penteract dan hexeract menanti.".into(),
            subtitle_en: "Penteracts and hexeracts await.".into(),
            accent: "#6dffb0".into(),
        },
        Act {
            number: 5,
            id: "act-5".into(),
            title: "Yang Tak Terjangkau".into(),
            title_en: "The Unreachable".into(),
            subtitle: "Hepteract hingga dekeract — hanya mungkin di sini.".into(),
            subtitle_en: "Hepteract to dekeract — only possible here.".into(),
            accent: "#ffc857".into(),
        },
    ]
}

fn render_mode_for(kind: &PuzzleKind) -> String {
    match kind {
        PuzzleKind::Mosaic { .. } => "surface".into(),
        PuzzleKind::Hypercube { dims } => {
            let d = dims.len();
            let p = Puzzle::new(kind.clone()).unwrap();
            let faces_per_sticker = match d {
                3 => 1usize,
                4 => 6,
                5 => 24,
                6 => 80,
                _ => 240,
            };
            let quads = p.sticker_count * faces_per_sticker;
            if d <= 6 && quads <= 120_000 {
                "quads".into()
            } else {
                "billboards".into()
            }
        }
        PuzzleKind::Torus { dim, .. } => {
            let p = Puzzle::new(kind.clone()).unwrap();
            let faces_per_sticker = match dim {
                2 => 1usize,
                3 => 1,
                4 => 6,
                5 => 24,
                _ => 80,
            };
            let quads = p.sticker_count * faces_per_sticker;
            if quads <= 120_000 {
                "quads".into()
            } else {
                "billboards".into()
            }
        }
    }
}

#[allow(clippy::too_many_arguments)]
fn mk(
    id: &str,
    name: &str,
    name_en: &str,
    kind: PuzzleKind,
    family: &str,
    size_label: &str,
    difficulty: u8,
    virtual_only: bool,
    physical: bool,
    tags: &[&str],
    blurb: &str,
    blurb_en: &str,
    accent: &str,
    scramble_len: u32,
    par_moves: u32,
    par_time_ms: u32,
    act: u8,
    order: u32,
) -> PuzzleDef {
    let p = Puzzle::new(kind.clone()).expect("catalog puzzle must be valid");
    let dim = p.dim as u8;
    let render_mode = render_mode_for(&kind);
    #[cfg(feature = "solver")]
    let solver = solver_available(&p);
    #[cfg(not(feature = "solver"))]
    let solver = false;
    PuzzleDef {
        id: id.into(),
        name: name.into(),
        name_en: name_en.into(),
        kind,
        family: family.into(),
        dim,
        size_label: size_label.into(),
        difficulty,
        virtual_only,
        physical,
        tags: tags.iter().map(|s| s.to_string()).collect(),
        blurb: blurb.into(),
        blurb_en: blurb_en.into(),
        accent: accent.into(),
        scramble_len,
        par_moves,
        par_time_ms,
        solver,
        render_mode,
        trial_id: format!("t-{}", id),
        act,
        order,
    }
}

fn hyper(dims: &[u16]) -> PuzzleKind {
    PuzzleKind::Hypercube { dims: dims.to_vec() }
}

pub fn catalog() -> Vec<PuzzleDef> {
    catalog_ref().clone()
}

pub fn catalog_ref() -> &'static Vec<PuzzleDef> {
    static CACHE: OnceLock<Vec<PuzzleDef>> = OnceLock::new();
    CACHE.get_or_init(build_catalog)
}

fn build_catalog() -> Vec<PuzzleDef> {
    let cyan = "#5ef2ff";
    let green = "#6dffb0";
    let amber = "#ffc857";
    let magenta = "#ff4fd8";
    let violet = "#8b7bff";
    vec![
        // ── Act I — Fajar ────────────────────────────────────────────────
        mk("mosaic-3", "Mosaik 3×3", "Mosaic 3×3", PuzzleKind::Mosaic { size: 3, topology: MosaicTopology::Plane }, "mosaic", "3×3", 1, true, false, &["2d", "pemula", "logika"],
            "Puzzle twisty dua dimensi: putar blok 2×2 pada papan 3×3. Titik awal semesta.",
            "A two-dimensional twisty puzzle: rotate 2×2 blocks on a 3×3 board. The universe's starting point.",
            cyan, 12, 10, 20_000, 1, 1),
        mk("cube-2", "Kubus 2×2", "Cube 2×2", hyper(&[2, 2, 2]), "cube", "2×2×2", 2, false, true, &["3d", "wca", "pemula"],
            "Kubus saku. Delapan sudut, tanpa center — semuanya tentang orientasi.",
            "The pocket cube. Eight corners, no centers — all about orientation.",
            green, 11, 16, 25_000, 1, 2),
        mk("cuboid-223", "Kuboid 2×2×3", "Cuboid 2×2×3", hyper(&[2, 2, 3]), "cuboid", "2×2×3", 2, false, true, &["3d", "kuboid"],
            "Kuboid pertama: hanya dua sumbu yang bisa berputar, dan itu sudah cukup untuk membingungkan.",
            "Your first cuboid: only two axes can turn, and that is enough to confuse.",
            amber, 14, 18, 30_000, 1, 3),
        mk("mosaic-4", "Mosaik 4×4", "Mosaic 4×4", PuzzleKind::Mosaic { size: 4, topology: MosaicTopology::Plane }, "mosaic", "4×4", 3, true, false, &["2d", "logika"],
            "Papan lebih luas, sembilan blok, dan ruang yang lebih liar untuk dikreasikan.",
            "A wider board, nine blocks, and wilder room to create.",
            cyan, 18, 20, 40_000, 1, 4),
        mk("cube-3", "Kubus 3×3", "Cube 3×3", hyper(&[3, 3, 3]), "cube", "3×3×3", 3, false, true, &["3d", "wca", "ikonik"],
            "Ikon abadi. Enam wajah, 54 stiker, dan jutaan kemungkinan yang menunggu untuk ditaklukkan.",
            "The eternal icon. Six faces, 54 stickers, and millions of possibilities waiting to be conquered.",
            magenta, 20, 30, 45_000, 1, 5),
        mk("cuboid-233", "Kuboid 2×3×3", "Cuboid 2×3×3", hyper(&[2, 3, 3]), "cuboid", "2×3×3", 3, false, true, &["3d", "kuboid"],
            "Dua lapisan, tiga kolom: latihan sempurna untuk memahami irisan.",
            "Two layers, three columns: the perfect drill for understanding slices.",
            amber, 16, 24, 45_000, 1, 6),
        // ── Act II — Cakrawala Ketiga ────────────────────────────────────
        mk("cuboid-224", "Kuboid 2×2×4", "Cuboid 2×2×4", hyper(&[2, 2, 4]), "cuboid", "2×2×4", 4, false, true, &["3d", "kuboid"],
            "Menara ramping dengan dua lapisan dalam yang harus dijinakkan.",
            "A slender tower with two inner layers to tame.",
            amber, 18, 26, 60_000, 2, 1),
        mk("cube-4", "Kubus 4×4", "Cube 4×4", hyper(&[4, 4, 4]), "cube", "4×4×4", 4, false, true, &["3d", "wca", "besar"],
            "Kubus balas dendam. Center dan pasangan tepi harus dirakit sebelum lapisan terakhir.",
            "The revenge cube. Centers and edge pairs must be built before the final layer.",
            magenta, 40, 60, 120_000, 2, 2),
        mk("cuboid-334", "Kuboid 3×3×4", "Cuboid 3×3×4", hyper(&[3, 3, 4]), "cuboid", "3×3×4", 5, false, true, &["3d", "kuboid"],
            "Tiga lapisan dengan satu sumbu lebih panjang: irisan tengah menjadi kunci.",
            "Three layers with one longer axis: the middle slice is the key.",
            amber, 22, 34, 90_000, 2, 3),
        mk("cuboid-344", "Kuboid 3×4×4", "Cuboid 3×4×4", hyper(&[3, 4, 4]), "cuboid", "3×4×4", 5, false, true, &["3d", "kuboid"],
            "Hanya satu sumbu yang bisa berputar, tetapi setiap putaran mengubah segalanya.",
            "Only one axis can turn, yet every turn changes everything.",
            amber, 24, 36, 100_000, 2, 4),
        mk("cube-5", "Kubus 5×5", "Cube 5×5", hyper(&[5, 5, 5]), "cube", "5×5×5", 6, false, true, &["3d", "wca", "besar"],
            "Kubus profesor. Tiga jenis potongan, satu pusat yang tak tergoyahkan.",
            "The professor's cube. Three kinds of pieces, one unwavering center.",
            magenta, 60, 90, 180_000, 2, 5),
        mk("cuboid-335", "Kuboid 3×3×5", "Cuboid 3×3×5", hyper(&[3, 3, 5]), "cuboid", "3×3×5", 6, false, true, &["3d", "kuboid"],
            "Kuboid tinggi dengan tiga lapisan dalam; sabar adalah senjata utama.",
            "A tall cuboid with three inner layers; patience is the main weapon.",
            amber, 26, 40, 120_000, 2, 6),
        mk("cube-6", "Kubus 6×6", "Cube 6×6", hyper(&[6, 6, 6]), "cube", "6×6×6", 7, false, true, &["3d", "wca", "besar"],
            "Kubus raksasa. Setiap lapisan adalah teka-teki tersendiri.",
            "The giant cube. Every layer is a puzzle of its own.",
            magenta, 80, 120, 240_000, 2, 7),
        mk("cuboid-445", "Kuboid 4×4×5", "Cuboid 4×4×5", hyper(&[4, 4, 5]), "cuboid", "4×4×5", 7, false, true, &["3d", "kuboid"],
            "Empat lapisan di dua sumbu, lima di sumbu lainnya — simfoni irisan.",
            "Four layers on two axes, five on the other — a symphony of slices.",
            amber, 30, 48, 150_000, 2, 8),
        mk("cube-7", "Kubus 7×7", "Cube 7×7", hyper(&[7, 7, 7]), "cube", "7×7×7", 8, false, true, &["3d", "wca", "besar"],
            "Puncak kubus fisik. Tujuh lapisan, 294 stiker, dan medan energi yang luas.",
            "The summit of physical cubes. Seven layers, 294 stickers, and a vast energy field.",
            magenta, 100, 150, 300_000, 2, 9),
        // ── Act III — Gerbang Keempat ────────────────────────────────────
        mk("mosaic-torus-3", "Mosaik Torus 3×3", "Torus Mosaic 3×3", PuzzleKind::Mosaic { size: 3, topology: MosaicTopology::Torus }, "mosaic", "3×3 torus", 4, true, false, &["2d", "topologi", "torus"],
            "Papan tanpa tepi: setiap blok di tepi membungkus ke sisi seberang.",
            "A board without edges: every block at the rim wraps to the other side.",
            cyan, 16, 16, 45_000, 3, 1),
        mk("mosaic-klein-3", "Mosaik Klein 3×3", "Klein Mosaic 3×3", PuzzleKind::Mosaic { size: 3, topology: MosaicTopology::Klein }, "mosaic", "3×3 Klein", 5, true, false, &["2d", "topologi", "klein"],
            "Permukaan satu sisi. Membungkus ke bawah berarti membalik kiri dan kanan.",
            "A one-sided surface. Wrapping downward flips left and right.",
            violet, 18, 18, 50_000, 3, 2),
        mk("torus-3", "Torus 3×3×3", "Torus 3×3×3", PuzzleKind::Torus { dim: 3, size: 3 }, "torus", "3×3×3 torus", 6, true, false, &["3d", "topologi", "torus"],
            "Kubus 3×3×3 pada ruang periodik: tidak ada wajah luar, semua permukaan adalah dalam.",
            "A 3×3×3 cube on a periodic space: no outer faces, every surface is inside.",
            violet, 28, 36, 120_000, 3, 3),
        mk("hyper-24", "Tesseract 2⁴", "Tesseract 2⁴", hyper(&[2, 2, 2, 2]), "hypercube", "2⁴", 5, true, false, &["4d", "hypercube", "virtual"],
            "Tesseract terkecil: 16 sel, 64 stiker, dan pintu menuju dimensi keempat.",
            "The smallest tesseract: 16 cells, 64 stickers, and the door to the fourth dimension.",
            cyan, 20, 24, 90_000, 3, 4),
        mk("cuboid-2233", "Hiperkuboid 2×2×3×3", "Hypercuboid 2×2×3×3", hyper(&[2, 2, 3, 3]), "hypercube", "2×2×3×3", 6, true, false, &["4d", "kuboid", "virtual"],
            "Kuboid empat dimensi: dua sumbu pendek, dua sumbu panjang, satu alam yang aneh.",
            "A four-dimensional cuboid: two short axes, two long, one strange realm.",
            amber, 24, 30, 120_000, 3, 5),
        mk("hyper-34", "Tesseract 3⁴", "Tesseract 3⁴", hyper(&[3, 3, 3, 3]), "hypercube", "3⁴", 8, true, false, &["4d", "hypercube", "virtual", "legendaris"],
            "Tesseract klasik: delapan sel kubik, 216 stiker, dan simetri yang memukau.",
            "The classic tesseract: eight cubic cells, 216 stickers, and breathtaking symmetry.",
            magenta, 30, 40, 240_000, 3, 6),
        mk("hyper-44", "Tesseract 4⁴", "Tesseract 4⁴", hyper(&[4, 4, 4, 4]), "hypercube", "4⁴", 9, true, false, &["4d", "hypercube", "virtual", "raksasa"],
            "Tesseract agung dengan 512 stiker: setiap sel adalah kubus 4×4×4.",
            "A grand tesseract with 512 stickers: every cell is a 4×4×4 cube.",
            magenta, 40, 60, 360_000, 3, 7),
        // ── Act IV — Melampaui Bayangan ──────────────────────────────────
        mk("mosaic-torus-4", "Mosaik Torus 4×4", "Torus Mosaic 4×4", PuzzleKind::Mosaic { size: 4, topology: MosaicTopology::Torus }, "mosaic", "4×4 torus", 6, true, false, &["2d", "topologi", "torus"],
            "Torus 4×4: enam belas blok, tanpa sudut, tanpa akhir.",
            "Torus 4×4: sixteen blocks, no corners, no end.",
            cyan, 22, 24, 70_000, 4, 1),
        mk("mosaic-klein-4", "Mosaik Klein 4×4", "Klein Mosaic 4×4", PuzzleKind::Mosaic { size: 4, topology: MosaicTopology::Klein }, "mosaic", "4×4 Klein", 7, true, false, &["2d", "topologi", "klein"],
            "Klein 4×4: setiap pembungkusan adalah cermin yang membalik orientasi.",
            "Klein 4×4: every wrap is a mirror that reverses orientation.",
            violet, 24, 26, 80_000, 4, 2),
        mk("torus-4d", "Torus 4D 2⁴", "Torus 4D 2⁴", PuzzleKind::Torus { dim: 4, size: 2 }, "torus", "2⁴ torus", 7, true, false, &["4d", "topologi", "torus", "virtual"],
            "Tesseract periodik: 128 stiker di permukaan empat-torus.",
            "A periodic tesseract: 128 stickers on the surface of a four-torus.",
            violet, 26, 32, 150_000, 4, 3),
        mk("hyper-25", "Penteract 2⁵", "Penteract 2⁵", hyper(&[2, 2, 2, 2, 2]), "hypercube", "2⁵", 7, true, false, &["5d", "hypercube", "virtual"],
            "Dimensi kelima terbuka: 32 sel, 160 stiker, dan cahaya yang belum pernah terlihat.",
            "The fifth dimension opens: 32 cells, 160 stickers, and light never seen before.",
            green, 25, 30, 180_000, 4, 4),
        mk("torus-5d", "Torus 5D 2⁵", "Torus 5D 2⁵", PuzzleKind::Torus { dim: 5, size: 2 }, "torus", "2⁵ torus", 8, true, false, &["5d", "topologi", "torus", "virtual"],
            "Torus lima dimensi: 320 stiker, tanpa batas, tanpa pusat.",
            "A five-dimensional torus: 320 stickers, no boundaries, no center.",
            violet, 30, 36, 200_000, 4, 5),
        mk("hyper-35", "Penteract 3⁵", "Penteract 3⁵", hyper(&[3, 3, 3, 3, 3]), "hypercube", "3⁵", 9, true, false, &["5d", "hypercube", "virtual", "raksasa"],
            "Penteract 3⁵: 810 stiker, 10 sel, dan lanskap yang menantang imajinasi.",
            "Penteract 3⁵: 810 stickers, 10 cells, and a landscape that challenges imagination.",
            green, 35, 48, 300_000, 4, 6),
        mk("hyper-26", "Hexeract 2⁶", "Hexeract 2⁶", hyper(&[2, 2, 2, 2, 2, 2]), "hypercube", "2⁶", 8, true, false, &["6d", "hypercube", "virtual"],
            "Enam dimensi: 64 sel dan 384 stiker yang berdenyut dalam proyeksi bintang.",
            "Six dimensions: 64 cells and 384 stickers pulsing in starlight projection.",
            amber, 30, 36, 240_000, 4, 7),
        mk("hyper-36", "Hexeract 3⁶", "Hexeract 3⁶", hyper(&[3, 3, 3, 3, 3, 3]), "hypercube", "3⁶", 10, true, false, &["6d", "hypercube", "virtual", "raksasa"],
            "Monolit enam dimensi: 2.916 stiker. Hanya untuk penjelajah yang berani.",
            "A six-dimensional monolith: 2,916 stickers. Only for the bold.",
            amber, 40, 60, 420_000, 4, 8),
        // ── Act V — Yang Tak Terjangkau ──────────────────────────────────
        mk("hyper-27", "Hepteract 2⁷", "Hepteract 2⁷", hyper(&[2, 2, 2, 2, 2, 2, 2]), "hypercube", "2⁷", 8, true, false, &["7d", "hypercube", "virtual", "unreachable"],
            "Tujuh dimensi. 128 sel. Sebuah katedral cahaya yang tak mungkin ada di dunia nyata.",
            "Seven dimensions. 128 cells. A cathedral of light impossible in the real world.",
            magenta, 35, 42, 300_000, 5, 1),
        mk("hyper-28", "Octeract 2⁸", "Octeract 2⁸", hyper(&[2, 2, 2, 2, 2, 2, 2, 2]), "hypercube", "2⁸", 9, true, false, &["8d", "hypercube", "virtual", "unreachable"],
            "Delapan dimensi: 256 sel, 2.048 stiker, dan simetri yang membuat mata terpesona.",
            "Eight dimensions: 256 cells, 2,048 stickers, and symmetry that mesmerizes.",
            cyan, 40, 48, 360_000, 5, 2),
        mk("hyper-29", "Enneract 2⁹", "Enneract 2⁹", hyper(&[2, 2, 2, 2, 2, 2, 2, 2, 2]), "hypercube", "2⁹", 10, true, false, &["9d", "hypercube", "virtual", "unreachable"],
            "Sembilan dimensi. 512 sel. Batas antara matematika dan mimpi.",
            "Nine dimensions. 512 cells. The border between mathematics and dream.",
            violet, 45, 54, 420_000, 5, 3),
        mk("hyper-210", "Dekeract 2¹⁰", "Dekeract 2¹⁰", hyper(&[2, 2, 2, 2, 2, 2, 2, 2, 2, 2]), "hypercube", "2¹⁰", 10, true, false, &["10d", "hypercube", "virtual", "unreachable"],
            "Dimensi kesepuluh. 1.024 sel, 10.240 stiker. Puncak terjauh semesta RUBHYSANT.",
            "The tenth dimension. 1,024 cells, 10,240 stickers. The farthest summit of the RUBHYSANT universe.",
            amber, 50, 60, 480_000, 5, 4),
    ]
}

pub fn trials() -> Vec<Trial> {
    trials_ref().clone()
}

pub fn trials_ref() -> &'static Vec<Trial> {
    static CACHE: OnceLock<Vec<Trial>> = OnceLock::new();
    CACHE.get_or_init(build_trials)
}

fn build_trials() -> Vec<Trial> {
    let defs = catalog_ref();
    let mut out = Vec::new();
    for act in 1..=5u8 {
        let mut act_defs: Vec<&PuzzleDef> = defs.iter().filter(|d| d.act == act).collect();
        act_defs.sort_by_key(|d| d.order);
        let mut prev: Option<String> = None;
        for d in act_defs {
            let requires = if let Some(p) = &prev {
                vec![p.clone()]
            } else {
                match act {
                    1 => vec![],
                    2 => vec!["t-cube-3".to_string()],
                    3 => vec!["t-cube-4".to_string()],
                    4 => vec!["t-hyper-34".to_string()],
                    _ => vec!["t-hyper-26".to_string()],
                }
            };
            let trial = Trial {
                id: d.trial_id.clone(),
                puzzle_id: d.id.clone(),
                act,
                order: d.order,
                title: format!("Ujian {}", d.name),
                title_en: format!("Trial of {}", d.name_en),
                brief: format!(
                    "Kembalikan {} dari kacauan yang telah ditentukan. Par: {} langkah / {} detik.",
                    d.name,
                    d.par_moves,
                    d.par_time_ms / 1000
                ),
                brief_en: format!(
                    "Restore the {} from its appointed chaos. Par: {} moves / {} seconds.",
                    d.name_en,
                    d.par_moves,
                    d.par_time_ms / 1000
                ),
                seed: seed_from(&["trial", &d.id]),
                par_moves: d.par_moves,
                par_time_ms: d.par_time_ms,
                reward_xp: 40 + d.difficulty as u32 * 15,
                reward_credits: 20 + d.difficulty as u32 * 8,
                requires,
            };
            prev = Some(trial.id.clone());
            out.push(trial);
        }
    }
    out
}

pub fn achievements() -> Vec<AchievementDef> {
    achievements_ref().clone()
}

pub fn achievements_ref() -> &'static Vec<AchievementDef> {
    static CACHE: OnceLock<Vec<AchievementDef>> = OnceLock::new();
    CACHE.get_or_init(build_achievements)
}

fn build_achievements() -> Vec<AchievementDef> {
    let a = |id: &str, name: &str, name_en: &str, desc: &str, desc_en: &str, icon: &str, xp: u32| AchievementDef {
        id: id.into(),
        name: name.into(),
        name_en: name_en.into(),
        desc: desc.into(),
        desc_en: desc_en.into(),
        icon: icon.into(),
        xp,
    };
    vec![
        a("first-light", "Cahaya Pertama", "First Light", "Selesaikan puzzle pertamamu.", "Solve your first puzzle.", "spark", 50),
        a("mosaic-master", "Penenun Mosaik", "Mosaic Weaver", "Selesaikan Mosaik 4×4.", "Solve the 4×4 Mosaic.", "grid", 80),
        a("cube-cartographer", "Kartografer Kubus", "Cube Cartographer", "Selesaikan Kubus 3×3.", "Solve the 3×3 Cube.", "cube", 100),
        a("speed-of-thought", "Kilat Pikiran", "Speed of Thought", "Selesaikan Kubus 3×3 di bawah 30 detik.", "Solve the 3×3 Cube in under 30 seconds.", "bolt", 150),
        a("fourth-dimension", "Warga Dimensi Keempat", "Citizen of the Fourth Dimension", "Selesaikan puzzle 4D apa pun.", "Solve any 4D puzzle.", "tesseract", 200),
        a("fifth-dimension", "Penembus Lapisan Kelima", "Fifth-Layer Breaker", "Selesaikan puzzle 5D atau lebih tinggi.", "Solve a 5D or higher puzzle.", "penteract", 350),
        a("unreachable", "Yang Tak Terjangkau", "The Unreachable", "Selesaikan puzzle 7D atau lebih tinggi.", "Solve a 7D or higher puzzle.", "star", 600),
        a("klein-knot", "Simpul Klein", "Klein Knot", "Selesaikan puzzle Klein apa pun.", "Solve any Klein puzzle.", "klein", 150),
        a("torus-walker", "Pejalan Torus", "Torus Walker", "Selesaikan puzzle torus apa pun.", "Solve any torus puzzle.", "torus", 150),
        a("cuboid-king", "Raja Kuboid", "Cuboid King", "Selesaikan tiga kuboid berbeda.", "Solve three different cuboids.", "brick", 180),
        a("marathon", "Maraton Dimensi", "Dimensional Marathon", "Selesaikan 25 run.", "Complete 25 runs.", "flag", 200),
        a("curator", "Kurator Bazaar", "Bazaar Curator", "Publikasikan item pertamamu di Bazaar.", "Publish your first Bazaar item.", "gem", 120),
        a("architect", "Arsitek Ekspedisi", "Expedition Architect", "Publikasikan ekspedisi pertamamu di Studio.", "Publish your first expedition in the Studio.", "compass", 150),
        a("voice", "Suara Commons", "Voice of the Commons", "Tulis transmisi pertamamu di Commons.", "Write your first transmission in the Commons.", "signal", 60),
        a("seasoned", "Musim Pertama", "First Season", "Selesaikan tantangan event pertamamu.", "Complete your first event challenge.", "trophy", 150),
        a("collector", "Kolektor Prisma", "Prism Collector", "Miliki lima item Bazaar.", "Own five Bazaar items.", "prism", 120),
        a("dawn-passed", "Fajar Terlewati", "Dawn Passed", "Tuntaskan semua ujian Akta I.", "Clear every trial in Act I.", "sunrise", 200),
        a("gate-opened", "Gerbang Terbuka", "Gate Opened", "Tuntaskan semua ujian Akta III.", "Clear every trial in Act III.", "gate", 500),
    ]
}

pub fn find_puzzle(id: &str) -> Option<PuzzleDef> {
    catalog_ref().iter().find(|p| p.id == id).cloned()
}

pub fn find_trial(id: &str) -> Option<Trial> {
    trials_ref().iter().find(|t| t.id == id).cloned()
}

pub fn trial_for_puzzle(puzzle_id: &str) -> Option<Trial> {
    trials_ref().iter().find(|t| t.puzzle_id == puzzle_id).cloned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_is_valid() {
        let defs = catalog();
        assert!(defs.len() >= 30);
        let mut ids = std::collections::HashSet::new();
        for d in &defs {
            assert!(ids.insert(d.id.clone()), "duplicate id {}", d.id);
            let p = Puzzle::new(d.kind.clone()).unwrap_or_else(|e| panic!("{}: {}", d.id, e));
            assert_eq!(p.dim as u8, d.dim, "{}", d.id);
            assert!(d.act >= 1 && d.act <= 5);
        }
        let ts = trials();
        assert_eq!(ts.len(), defs.len());
        for t in &ts {
            assert!(defs.iter().any(|d| d.id == t.puzzle_id), "trial {} has no puzzle", t.id);
            for r in &t.requires {
                assert!(ts.iter().any(|x| &x.id == r), "missing requirement {}", r);
            }
        }
    }

    #[test]
    fn render_modes() {
        let defs = catalog();
        let get = |id: &str| defs.iter().find(|d| d.id == id).unwrap();
        assert_eq!(get("cube-3").render_mode, "quads");
        assert_eq!(get("hyper-34").render_mode, "quads");
        assert_eq!(get("hyper-26").render_mode, "quads");
        assert_eq!(get("hyper-36").render_mode, "billboards");
        assert_eq!(get("hyper-28").render_mode, "billboards");
        assert_eq!(get("mosaic-3").render_mode, "surface");
    }
}
