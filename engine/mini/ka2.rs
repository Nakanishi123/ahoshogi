//! SFNN K-A2 evaluator. The input is nn.bin followed by progress.bin.
//! Integer arithmetic for both WASM SIMD128 and the native test build.
use rsshogi::board::Position;
use rsshogi::types::{Color, HandPiece, Move32, Piece, PieceType};
use sha2::{Digest, Sha256};
use std::path::Path;

pub(crate) const MAX_NNUE_EVAL: i32 = 31_753;
const END: usize = 1548;
const FEATURES: usize = 1791;
const WIDTHS: [usize; 2] = [2048, 4096];

struct Reader<'a>(&'a [u8]);
impl<'a> Reader<'a> {
    fn take(&mut self, size: usize) -> Result<&'a [u8], String> {
        let (v, rest) = self.0.split_at_checked(size).ok_or("short KA2 model")?;
        self.0 = rest;
        Ok(v)
    }
    fn u32(&mut self) -> Result<u32, String> {
        Ok(u32::from_le_bytes(self.take(4)?.try_into().unwrap()))
    }
    fn magic(&mut self, expected: u32) -> Result<(), String> {
        if self.u32()? != expected {
            return Err("unsupported KA2 model".into());
        }
        Ok(())
    }
    fn packed(&mut self, count: usize) -> Result<Vec<i16>, String> {
        if self.take(17)? != b"COMPRESSED_LEB128" {
            return Err("missing signed LEB128".into());
        }
        let n = self.u32()? as usize;
        let mut result = Vec::with_capacity(count);
        let (mut x, mut shift) = (0i32, 0u32);
        for &b in self.take(n)? {
            x |= i32::from(b & 127) << shift;
            shift += 7;
            if b & 128 == 0 {
                if b & 64 != 0 {
                    x -= 1 << shift
                }
                if result.len() >= count {
                    return Err("too many FT values".into());
                }
                result.push(x.try_into().map_err(|_| "invalid FT value")?);
                x = 0;
                shift = 0;
            } else if shift >= 21 {
                return Err("invalid LEB128".into());
            }
        }
        if result.len() != count || shift != 0 {
            return Err("incorrect FT length".into());
        }
        Ok(result)
    }
    fn bias<const N: usize>(&mut self) -> Result<[i32; N], String> {
        let mut b = [0; N];
        for x in &mut b {
            *x = self.u32()? as i32;
        }
        Ok(b)
    }
    fn weights(&mut self, n: usize) -> Result<Vec<i16>, String> {
        Ok(self.take(n)?.iter().map(|&b| b as i8 as i16).collect())
    }
}

pub(crate) struct Fingerprint(String);
impl Fingerprint {
    pub(crate) fn to_hex(&self) -> String {
        self.0.clone()
    }
}
impl std::fmt::Display for Fingerprint {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        self.0.fmt(f)
    }
}

#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
fn pack_first(weights: Vec<i16>, width: usize) -> Vec<i16> {
    // Put the eight weight vectors for one SIMD input next to each other.
    let mut packed = Vec::with_capacity(weights.len());
    for i in (0..width).step_by(8) {
        for row in weights.chunks_exact(width) {
            packed.extend_from_slice(&row[i..i + 8]);
        }
    }
    packed
}

#[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
fn pack_first(weights: Vec<i16>, _width: usize) -> Vec<i16> {
    weights
}

#[inline(always)]
fn first_layer(sums: &[i16], turn: usize, weights: &[i16]) -> [i32; 8] {
    #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
    {
        use std::arch::wasm32::*;
        let width = sums.len() / 2;
        debug_assert_eq!(weights.len(), width * 8);
        let mut dots = [i32x4_splat(0); 8];
        let mut packed = weights.chunks_exact(64);
        let activate = |v| i16x8_min(i16x8_max(v, i16x8_splat(0)), i16x8_splat(127));
        for side in [turn, 1 - turn] {
            let (a, b) = sums[side * width..][..width].split_at(width / 2);
            for ((x, y), w) in a
                .chunks_exact(8)
                .zip(b.chunks_exact(8))
                .zip(packed.by_ref())
            {
                // x and y each have 16 bytes. w holds eight complete unaligned vectors.
                let (v, z) =
                    unsafe { (v128_load(x.as_ptr().cast()), v128_load(y.as_ptr().cast())) };
                let u = u16x8_shr(i16x8_mul(activate(v), activate(z)), 7);
                for (k, sum) in dots.iter_mut().enumerate() {
                    let v = unsafe { v128_load(w.as_ptr().add(k * 8).cast()) };
                    *sum = i32x4_add(*sum, i32x4_dot_i16x8(u, v));
                }
            }
        }
        dots.map(|s| {
            i32x4_extract_lane::<0>(s)
                + i32x4_extract_lane::<1>(s)
                + i32x4_extract_lane::<2>(s)
                + i32x4_extract_lane::<3>(s)
        })
    }
    #[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
    {
        let width = sums.len() / 2;
        let mut input = [0; 4096];
        for (s, out) in input[..width].chunks_exact_mut(width / 2).enumerate() {
            let start = width * (turn ^ s);
            let (a, b) = sums[start..][..width].split_at(width / 2);
            for j in 0..width / 2 {
                out[j] = (a[j].clamp(0, 127) * b[j].clamp(0, 127)) >> 7;
            }
        }
        std::array::from_fn(|k| dot(&input[..width], &weights[k * width..][..width]))
    }
}

struct Head {
    b0: [i32; 8],
    w0: Vec<i16>,
    b1: [i32; 64],
    w1: Vec<i16>,
    b2: i32,
    w2: Vec<i16>,
}
impl Head {
    fn read(r: &mut Reader<'_>, width: usize) -> Result<Self, String> {
        r.magic(0x6333718a)?;
        Ok(Self {
            b0: r.bias()?,
            w0: pack_first(r.weights(8 * width)?, width),
            b1: r.bias()?,
            w1: r.weights(64 * 32)?,
            b2: r.u32()? as i32,
            w2: r.weights(64)?,
        })
    }
    fn run(&self, sums: &[i16], turn: usize) -> i32 {
        let mut hidden = [0_i16; 16];
        for (k, product) in first_layer(sums, turn, &self.w0).into_iter().enumerate() {
            let v = self.b0[k].wrapping_add(product);
            hidden[k] = ((i64::from(v) * i64::from(v)) >> 19).min(127) as i16;
            hidden[k + 8] = (v >> 6).clamp(0, 127) as i16;
        }
        let mut score = self.b2;
        for (k, row) in self.w1.chunks_exact(32).enumerate() {
            let v = self.b1[k].wrapping_add(dot(&hidden, &row[..16]));
            score = score.wrapping_add((v >> 6).clamp(0, 127) * i32::from(self.w2[k]));
        }
        let score = score / 24;
        #[cfg(ahoshogi_scaled)]
        let score = score * 3 / 2;
        score.clamp(-MAX_NNUE_EVAL, MAX_NNUE_EVAL)
    }
}

#[inline(always)]
fn dot(a: &[i16], b: &[i16]) -> i32 {
    #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
    {
        use std::arch::wasm32::*;
        debug_assert_eq!(a.len() % 8, 0);
        let mut sum = i32x4_splat(0);
        for (x, y) in a.chunks_exact(8).zip(b.chunks_exact(8)) {
            // Each chunk has exactly 16 readable bytes. v128_load accepts unaligned input.
            let (u, v) = unsafe { (v128_load(x.as_ptr().cast()), v128_load(y.as_ptr().cast())) };
            sum = i32x4_add(sum, i32x4_dot_i16x8(u, v));
        }
        i32x4_extract_lane::<0>(sum)
            + i32x4_extract_lane::<1>(sum)
            + i32x4_extract_lane::<2>(sum)
            + i32x4_extract_lane::<3>(sum)
    }
    #[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
    a.iter()
        .zip(b)
        .map(|(&x, &y)| i32::from(x) * i32::from(y))
        .sum()
}

pub(crate) struct AOnlyNetwork {
    bias: Vec<i16>,
    ft: Vec<i16>,
    heads: Vec<Head>,
    progress: Vec<i32>,
    sha: Fingerprint,
}
impl AOnlyNetwork {
    pub(crate) fn digest(&self) -> &Fingerprint {
        &self.sha
    }
    pub(crate) fn load_file(p: &Path) -> Result<Self, String> {
        Self::load_bytes(&std::fs::read(p).map_err(|e| e.to_string())?)
    }
    pub(crate) fn load_bytes(bytes: &[u8]) -> Result<Self, String> {
        let mut r = Reader(bytes);
        r.magic(0x7af32f16)?;
        r.magic(0x3c203b32)?;
        let n = r.u32()? as usize;
        let desc = r.take(n)?;
        let w=WIDTHS.into_iter().find(|w|desc==format!("ModelType=SFNNWithoutPsqt;Features=K-A2(Friend)[1791->{w}x2],Network=SFNN-{w}{{LayerStack=8}}").as_bytes()).ok_or("unknown KA2 width")?;
        r.magic(0x5f134ab8)?;
        let bias = r.packed(w)?;
        let mut ft = r.packed(w * FEATURES)?;
        // Both kings activate the common A2 plane as well as their own K plane.
        for k in 0..162 {
            for j in 0..w {
                let i = (1629 + k) * w + j;
                ft[i] = ft[i].wrapping_add(ft[(END + k % 81) * w + j]);
            }
        }
        let heads = (0..8)
            .map(|_| Head::read(&mut r, w))
            .collect::<Result<_, _>>()?;
        let mut progress = Vec::with_capacity(81 * END);
        for raw in r.take(81 * END * 8)?.chunks_exact(8) {
            let x = f64::from_le_bytes(raw.try_into().unwrap());
            if !x.is_finite() {
                return Err("invalid progress value".into());
            }
            progress.push((x * 65536.).round() as i32);
        }
        if !r.0.is_empty() {
            return Err("trailing bytes in KA2 model".into());
        }
        Ok(Self {
            bias,
            ft,
            heads,
            progress,
            sha: Fingerprint(format!("{:x}", Sha256::digest(bytes))),
        })
    }
    #[inline]
    fn row(&self, index: usize) -> &[i16] {
        let w = self.bias.len();
        &self.ft[index * w..(index + 1) * w]
    }
    fn bucket(&self, pos: &Position, atoms: &[Atom]) -> usize {
        let black = pos.king_square(Color::BLACK).to_index();
        let white = pos.king_square(Color::WHITE).to_index();
        if black >= 81 || white >= 81 {
            return 4;
        }
        let a = &self.progress[black * END..][..END];
        let b = &self.progress[(80 - white) * END..][..END];
        let mut sum = 0i64;
        for &[x, y] in atoms {
            if (x as usize) < END {
                sum += i64::from(a[x as usize]) + i64::from(b[y as usize]);
            }
        }
        [-127527, -71999, -33477, 0, 33477, 71999, 127527].partition_point(|&t| t <= sum)
    }
}

// Both perspectives of a physical piece. The two king planes were folded at load time.
type Atom = [u16; 2];
fn board(color: Color, p: PieceType, sq: usize) -> Atom {
    let start = [
        0, 90, 252, 414, 576, 900, 1224, 738, 1629, 738, 738, 738, 738, 1062, 1386,
    ][p.to_index()];
    let side = color.to_index();
    [
        (start + side * 81 + sq) as u16,
        (start + (1 - side) * 81 + 80 - sq) as u16,
    ]
}
fn hand(color: Color, p: HandPiece, n: u32) -> Atom {
    let own = [1, 39, 49, 59, 79, 85, 69][p.to_index()] + n as u16;
    let other = [20, 44, 54, 64, 82, 88, 74][p.to_index()] + n as u16;
    if color == Color::BLACK {
        [own, other]
    } else {
        [other, own]
    }
}
#[derive(Clone, Copy, Default)]
struct Delta {
    removed: Atom,
    added: Atom,
    capture: Option<(Atom, Atom)>,
}
impl Delta {
    fn after(pos: &Position, m: Move32) -> Self {
        let to = m.to_sq();
        let p = pos.piece_on(to);
        let c = p.color();
        let t = p.piece_type();
        let added = board(c, t, to.to_index());
        let held = pos.hand(c);
        let removed = if m.is_drop() {
            let h = HandPiece::from_piece_type(t).unwrap();
            hand(c, h, held.count(h))
        } else {
            board(
                c,
                if m.is_promotion() { t.demote() } else { t },
                m.from_sq().to_index(),
            )
        };
        let q = pos.captured_piece();
        let capture = (q != Piece::NONE).then(|| {
            let h = HandPiece::from_piece_type(q.piece_type().demote()).unwrap();
            (
                board(q.color(), q.piece_type(), to.to_index()),
                hand(c, h, held.count(h) - 1),
            )
        });
        Self {
            removed,
            added,
            capture,
        }
    }
}
#[derive(Default, Clone)]
pub(super) struct AccumulatorStack {
    deltas: Vec<Delta>,
    valid: usize,
    sums: Vec<Vec<i16>>,
    atoms: Vec<Atom>,
}
impl AccumulatorStack {
    pub(super) fn reset(&mut self, net: &AOnlyNetwork, pos: &Position) {
        self.deltas.clear();
        self.valid = 0;
        self.atoms.clear();
        let mut occupied = pos.pieces();
        while let Some(s) = occupied.pop_lsb() {
            let p = pos.piece_on(s);
            self.atoms
                .push(board(p.color(), p.piece_type(), s.to_index()));
        }
        for c in [Color::BLACK, Color::WHITE] {
            for h in HandPiece::iter() {
                for i in 0..pos.hand(c).count(h) {
                    self.atoms.push(hand(c, h, i))
                }
            }
        }
        let w = net.bias.len();
        if self.sums.first().is_none_or(|row| row.len() != w * 2) {
            self.sums.clear();
            self.sums.push(vec![0; 2 * w]);
        }
        for (side, acc) in self.sums[0].chunks_exact_mut(w).enumerate() {
            acc.copy_from_slice(&net.bias);
            for a in &self.atoms {
                for (out, &val) in acc.iter_mut().zip(net.row(a[side] as usize)) {
                    *out = out.wrapping_add(val)
                }
            }
        }
    }
    fn replace(&mut self, from: Atom, to: Atom) {
        let i = self
            .atoms
            .iter()
            .position(|&a| a == from)
            .expect("KA2 move must remove active piece");
        self.atoms[i] = to;
    }
    pub(super) fn push(&mut self, pos: &Position, m: Move32) {
        let d = Delta::after(pos, m);
        if let Some((x, y)) = d.capture {
            self.replace(x, y);
        }
        self.replace(d.removed, d.added);
        self.deltas.push(d);
    }
    pub(super) fn pop(&mut self) {
        let d = self.deltas.pop().unwrap();
        self.replace(d.added, d.removed);
        if let Some((x, y)) = d.capture {
            self.replace(y, x);
        }
        self.valid = self.valid.min(self.deltas.len());
    }
    pub(super) fn evaluate(&mut self, net: &AOnlyNetwork, pos: &Position) -> i32 {
        let w = net.bias.len();
        while self.valid < self.deltas.len() {
            let d = self.deltas[self.valid];
            self.valid += 1;
            if self.valid == self.sums.len() {
                self.sums.push(vec![0; w * 2])
            }
            let (prev, next) = self.sums.split_at_mut(self.valid);
            for s in 0..2 {
                let old = &prev[self.valid - 1][s * w..][..w];
                let new = &mut next[0][s * w..][..w];
                let a = net.row(d.removed[s] as usize);
                let b = net.row(d.added[s] as usize);
                if let Some((x, y)) = d.capture {
                    let c = net.row(x[s] as usize);
                    let e = net.row(y[s] as usize);
                    for j in 0..w {
                        new[j] = old[j]
                            .wrapping_sub(a[j])
                            .wrapping_add(b[j])
                            .wrapping_sub(c[j])
                            .wrapping_add(e[j]);
                    }
                } else {
                    for j in 0..w {
                        new[j] = old[j].wrapping_sub(a[j]).wrapping_add(b[j]);
                    }
                }
            }
        }
        #[cfg(debug_assertions)]
        {
            // Exercise both the lazy push path and undo during ordinary search.
            let mut check = Self::default();
            check.reset(net, pos);
            assert_eq!(
                self.sums[self.valid], check.sums[0],
                "incremental FT mismatch"
            );
            assert_eq!(
                net.bucket(pos, &self.atoms),
                net.bucket(pos, &check.atoms),
                "progress mismatch"
            );
        }
        net.heads[net.bucket(pos, &self.atoms)].run(&self.sums[self.valid], pos.turn().to_index())
    }
}
