//! Reversi rules, a small measured pattern evaluator and an interruptible search.
//! Squares are row-major with bit 0 = a1. Both boards are relative to the mover.
use std::cell::{Cell, RefCell};

const NOT_A: u64 = 0xfefe_fefe_fefe_fefe;
const NOT_H: u64 = 0x7f7f_7f7f_7f7f_7f7f;
const CORNERS: u64 = 0x8100_0000_0000_0081;
const X_SQUARES: u64 = 0x0042_0000_0000_4200;
const EDGE: u64 = 0xff81_8181_8181_81ff;
const CORNER_SQUARES: [u32; 4] = [0, 7, 56, 63];
const DIAGONAL_SQUARES: [u32; 4] = [9, 14, 49, 54];

const PHASES: usize = 4;
const SCALARS: usize = 8;
const TABLE: usize = 6561;
const MOTIFS: [[u32; 8]; 5] = [
    [0, 1, 2, 3, 4, 5, 6, 7],
    [8, 9, 10, 11, 12, 13, 14, 15],
    [0, 9, 18, 27, 36, 45, 54, 63],
    [0, 1, 2, 3, 8, 9, 10, 11],
    [0, 1, 2, 8, 9, 10, 16, 17],
];
const PER_PHASE: usize = MOTIFS.len() * TABLE;
const ORIENTATIONS: usize = 8;
const SCALES_OFFSET: usize = 6;
const SCALARS_OFFSET: usize = SCALES_OFFSET + PHASES * 4;
const TABLES_OFFSET: usize = SCALARS_OFFSET + PHASES * SCALARS * 4;
const MODEL_BYTES: usize = TABLES_OFFSET + PHASES * PER_PHASE;

#[derive(Clone, Copy)]
struct Position {
    p: u64,
    o: u64,
}

impl Position {
    fn pass(self) -> Self {
        Self {
            p: self.o,
            o: self.p,
        }
    }

    fn play(self, square: u64) -> Self {
        let f = flip(self.p, self.o, square);
        Self {
            p: self.o ^ f,
            o: self.p | f | square,
        }
    }

    fn empties(self) -> u32 {
        64 - (self.p | self.o).count_ones()
    }

    fn material(self) -> f32 {
        difference(self.p, self.o) as f32
    }
}

#[inline]
fn shift(b: u64, direction: u32) -> u64 {
    match direction {
        0 => (b & NOT_H) << 1,
        1 => (b & NOT_A) >> 1,
        2 => b << 8,
        3 => b >> 8,
        4 => (b & NOT_H) << 9,
        5 => (b & NOT_A) << 7,
        6 => (b & NOT_H) >> 7,
        _ => (b & NOT_A) >> 9,
    }
}

fn moves(p: u64, o: u64) -> u64 {
    let empty = !(p | o);
    let mut out = 0;
    for d in 0..8 {
        let mut run = shift(p, d) & o;
        for _ in 0..5 {
            run |= shift(run, d) & o;
        }
        out |= shift(run, d) & empty;
    }
    out
}

fn flip(p: u64, o: u64, square: u64) -> u64 {
    let mut out = 0;
    for d in 0..8 {
        let mut next = shift(square, d);
        let mut run = 0;
        while next & o != 0 {
            run |= next;
            next = shift(next, d);
        }
        if next & p != 0 {
            out |= run;
        }
    }
    out
}

#[inline]
fn difference(p: u64, o: u64) -> i32 {
    p.count_ones() as i32 - o.count_ones() as i32
}

fn scalars(z: Position) -> [f32; SCALARS] {
    let p = z.p;
    let o = z.o;
    let empty = !(p | o);
    let mut adjacent = 0;
    for d in 0..8 {
        adjacent |= shift(empty, d);
    }
    let mut danger = 0;
    for (corner, x) in CORNER_SQUARES.into_iter().zip(DIAGONAL_SQUARES) {
        if empty & (1u64 << corner) != 0 {
            danger += ((p >> x) & 1) as i32 - ((o >> x) & 1) as i32;
        }
    }
    [
        difference(p, o) as f32 / 32.0,
        difference(moves(p, o), moves(o, p)) as f32 / 16.0,
        difference(p & CORNERS, o & CORNERS) as f32 / 4.0,
        -(danger as f32) / 4.0,
        -(difference(p & adjacent, o & adjacent) as f32) / 32.0,
        difference(p & EDGE, o & EDGE) as f32 / 16.0,
        1.0,
        difference(p & X_SQUARES, o & X_SQUARES) as f32 / 4.0,
    ]
}

const fn oriented_motifs() -> [[[u32; 8]; ORIENTATIONS]; MOTIFS.len()] {
    let mut out = [[[0; 8]; ORIENTATIONS]; MOTIFS.len()];
    let mut motif = 0;
    while motif < MOTIFS.len() {
        let mut k = 0;
        while k < ORIENTATIONS {
            let mut j = 0;
            while j < 8 {
                let mut r = MOTIFS[motif][j] / 8;
                let mut c = MOTIFS[motif][j] % 8;
                if (k & 4) != 0 {
                    let t = r;
                    r = c;
                    c = t;
                }
                if (k & 1) != 0 {
                    r = 7 - r;
                }
                if (k & 2) != 0 {
                    c = 7 - c;
                }
                out[motif][k][j] = 8 * r + c;
                j += 1;
            }
            k += 1;
        }
        motif += 1;
    }
    out
}

const ORIENTED_MOTIFS: [[[u32; 8]; ORIENTATIONS]; MOTIFS.len()] = oriented_motifs();

struct Model {
    bytes: [u8; MODEL_BYTES],
    scales: [f32; PHASES],
    weights: [[f32; SCALARS]; PHASES],
    loaded: bool,
}

impl Model {
    const fn new() -> Self {
        Self {
            bytes: [0; MODEL_BYTES],
            scales: [0.0; PHASES],
            weights: [[0.0; SCALARS]; PHASES],
            loaded: false,
        }
    }

    fn load(&mut self, len: usize) -> bool {
        self.loaded = false;
        if len != MODEL_BYTES || &self.bytes[..SCALES_OFFSET] != b"RVPT01" {
            return false;
        }
        let float = |offset| f32::from_le_bytes(self.bytes[offset..offset + 4].try_into().unwrap());
        for phase in 0..PHASES {
            let scale = float(SCALES_OFFSET + 4 * phase);
            if !scale.is_finite() || scale <= 0.0 || scale > 64.0 {
                return false;
            }
            self.scales[phase] = scale;
            for j in 0..SCALARS {
                let weight = float(SCALARS_OFFSET + 4 * (phase * SCALARS + j));
                if !weight.is_finite() || weight.abs() > 65_536.0 {
                    return false;
                }
                self.weights[phase][j] = weight;
            }
        }
        self.loaded = true;
        true
    }

    fn evaluate(&self, z: Position) -> f32 {
        let phase = (((z.p | z.o).count_ones().saturating_sub(4) / 14) as usize).min(PHASES - 1);
        let mut score = 0.0;
        for (input, weight) in scalars(z).into_iter().zip(self.weights[phase]) {
            score += input * weight;
        }

        let mut qsum = 0i32;
        for (motif, orientations) in ORIENTED_MOTIFS.iter().enumerate() {
            let table = TABLES_OFFSET + phase * PER_PHASE + motif * TABLE;
            for squares in orientations {
                let mut index = 0usize;
                for &square in squares {
                    let mover = ((z.p >> square) & 1) as usize;
                    let opponent = ((z.o >> square) & 1) as usize;
                    index = 3 * index + mover + 2 * opponent;
                }
                qsum += self.bytes[table + index] as i8 as i32;
            }
        }
        (score + qsum as f32 * self.scales[phase] / 8.0).clamp(-64.0, 64.0)
    }
}

#[derive(Clone, Copy)]
struct ResultState {
    best: i32,
    score: f32,
    depth: u32,
    nodes: u32,
    exact: bool,
}

const EMPTY_RESULT: ResultState = ResultState {
    best: -1,
    score: 0.0,
    depth: 0,
    nodes: 0,
    exact: false,
};

thread_local! {
    // Each worker instantiates its own, non-shared Wasm memory. We use RefCell
    // rather than a static mut so a re-entrant host stop hook cannot alias it.
    static MODEL: RefCell<Model> = const { RefCell::new(Model::new()) };
    static RESULT: Cell<ResultState> = const { Cell::new(EMPTY_RESULT) };
}

#[cfg_attr(target_arch = "wasm32", link(wasm_import_module = "env"))]
#[cfg(target_arch = "wasm32")]
unsafe extern "C" {
    fn reversi_should_stop() -> i32;
}

#[inline]
fn host_stop() -> bool {
    #[cfg(target_arch = "wasm32")]
    // The hook observes host monotonic time and does not borrow the Wasm model.
    unsafe {
        reversi_should_stop() != 0
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        false
    }
}

struct Search<'a> {
    model: &'a Model,
    nodes: u32,
    stop_tick: u8,
    limit: u32,
    stop: fn() -> bool,
}

#[inline]
fn first(moves: u64) -> u64 {
    let corners = moves & CORNERS;
    let set = if corners != 0 { corners } else { moves };
    set & set.wrapping_neg()
}

impl Search<'_> {
    #[inline]
    fn visit(&mut self) -> Option<()> {
        if (self.limit != 0 && self.nodes >= self.limit)
            || (self.stop_tick == 0 && (self.stop)())
        {
            return None;
        }
        self.nodes = self.nodes.saturating_add(1);
        self.stop_tick = self.stop_tick.wrapping_add(1);
        Some(())
    }

    fn score(&mut self, z: Position, depth: u32, mut alpha: f32, beta: f32) -> Option<f32> {
        self.visit()?;
        let mut m = moves(z.p, z.o);
        if m == 0 {
            if moves(z.o, z.p) == 0 {
                return Some(z.material());
            }
            return Some(-self.score(z.pass(), depth, -beta, -alpha)?);
        }
        if depth == 0 {
            return Some(self.model.evaluate(z));
        }
        let mut best = -65.0f32;
        while m != 0 {
            let q = first(m);
            m ^= q;
            let x = -self.score(z.play(q), depth - 1, -beta, -alpha)?;
            best = best.max(x);
            alpha = alpha.max(x);
            if alpha >= beta {
                break;
            }
        }
        Some(best)
    }

    fn root(&mut self, z: Position, depth: u32, m: u64, previous: u64) -> Option<(i32, f32)> {
        if m == 0 {
            return Some((-1, self.score(z, depth, -65.0, 65.0)?));
        }
        self.visit()?;
        let mut remaining = m;
        let mut best = -1;
        let mut alpha = -65.0;
        while remaining != 0 {
            let q = if remaining & previous != 0 {
                previous
            } else {
                first(remaining)
            };
            remaining ^= q;
            let x = -self.score(z.play(q), depth - 1, -65.0, -alpha)?;
            if x > alpha {
                best = q.trailing_zeros() as i32;
                alpha = x;
            }
        }
        Some((best, alpha))
    }
}

fn run_search(
    model: &Model,
    z: Position,
    depth: u32,
    node_limit: u32,
    stop: fn() -> bool,
) -> ResultState {
    let m = moves(z.p, z.o);
    if m == 0 && moves(z.o, z.p) == 0 {
        return ResultState {
            score: z.material(),
            exact: true,
            ..EMPTY_RESULT
        };
    }

    let mut prev = first(m);
    let mut result = ResultState {
        best: if prev == 0 {
            -1
        } else {
            prev.trailing_zeros() as i32
        },
        score: if m == 0 {
            -model.evaluate(z.pass())
        } else {
            model.evaluate(z)
        },
        ..EMPTY_RESULT
    };
    let mut state = Search {
        model,
        nodes: 0,
        stop_tick: 0,
        limit: node_limit,
        stop,
    };
    let max_depth = depth.max(1).min(z.empties());
    for d in 1..=max_depth {
        if (state.stop)() {
            break;
        }
        let Some((best, score)) = state.root(z, d, m, prev) else {
            break;
        };
        result.best = best;
        result.score = score;
        result.depth = d;
        result.exact = d == z.empties();
        prev = if best >= 0 { 1u64 << best } else { 0 };
    }
    result.nodes = state.nodes;
    result
}

#[unsafe(no_mangle)]
pub extern "C" fn model_len() -> usize {
    MODEL_BYTES
}

#[unsafe(no_mangle)]
pub extern "C" fn model_ptr() -> usize {
    MODEL.with(|model| {
        model.try_borrow_mut().map_or(0, |mut m| {
            m.loaded = false;
            m.bytes.as_mut_ptr() as usize
        })
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn model_load(len: usize) -> i32 {
    MODEL.with(|model| model.try_borrow_mut().is_ok_and(|mut m| m.load(len)) as i32)
}

#[unsafe(no_mangle)]
pub extern "C" fn legal(player: u64, opponent: u64) -> u64 {
    if player & opponent != 0 {
        0
    } else {
        moves(player, opponent)
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn flips(player: u64, opponent: u64, index: u32) -> u64 {
    let Some(square) = 1u64.checked_shl(index) else {
        return 0;
    };
    if player & opponent != 0 || (player | opponent) & square != 0 {
        0
    } else {
        flip(player, opponent, square)
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn evaluate(p: u64, o: u64) -> f32 {
    if p & o != 0 {
        return 0.0;
    }
    MODEL.with(|model| {
        model
            .try_borrow()
            .ok()
            .filter(|m| m.loaded)
            .map_or(0.0, |m| m.evaluate(Position { p, o }))
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn search(p: u64, o: u64, depth: u32, node_limit: u32) -> i32 {
    let result = if p & o != 0 {
        EMPTY_RESULT
    } else {
        MODEL.with(|model| {
            model
                .try_borrow()
                .ok()
                .filter(|m| m.loaded)
                .map_or(EMPTY_RESULT, |m| {
                    run_search(&m, Position { p, o }, depth, node_limit, host_stop)
                })
        })
    };
    RESULT.with(|state| state.set(result));
    result.best
}

#[unsafe(no_mangle)]
pub extern "C" fn last_score() -> f32 {
    RESULT.with(|s| s.get().score)
}

#[unsafe(no_mangle)]
pub extern "C" fn last_depth() -> u32 {
    RESULT.with(|s| s.get().depth)
}

#[unsafe(no_mangle)]
pub extern "C" fn last_nodes() -> u32 {
    RESULT.with(|s| s.get().nodes)
}

#[unsafe(no_mangle)]
pub extern "C" fn last_exact() -> u32 {
    RESULT.with(|s| u32::from(s.get().exact))
}

#[cfg(test)]
mod tests {
    use super::*;

    const INITIAL: Position = Position {
        p: (1u64 << 28) | (1u64 << 35),
        o: (1u64 << 27) | (1u64 << 36),
    };

    fn model() -> Model {
        let mut model = Model::new();
        model.bytes.copy_from_slice(include_bytes!("../model.bin"));
        assert!(model.load(MODEL_BYTES));
        model
    }

    fn perft(z: Position, depth: u32) -> u64 {
        if depth == 0 {
            return 1;
        }
        let mut m = moves(z.p, z.o);
        if m == 0 {
            return if moves(z.o, z.p) == 0 {
                1
            } else {
                perft(z.pass(), depth - 1)
            };
        }
        let mut n = 0;
        while m != 0 {
            let q = first(m);
            m ^= q;
            n += perft(z.play(q), depth - 1);
        }
        n
    }

    #[test]
    fn opening_perft_and_flip() {
        for (depth, n) in [1, 4, 12, 56, 244, 1_396, 8_200, 55_092]
            .into_iter()
            .enumerate()
        {
            assert_eq!(perft(INITIAL, depth as u32), n);
        }
        assert_eq!(
            legal(INITIAL.p, INITIAL.o),
            (1 << 19) | (1 << 26) | (1 << 37) | (1 << 44)
        );
        assert_eq!(flips(INITIAL.p, INITIAL.o, 19), 1 << 27);
        assert_eq!(flips(INITIAL.p, INITIAL.o, 28), 0);
        assert_eq!(flips(INITIAL.p, INITIAL.o, 64), 0);
        assert_eq!(legal(1, 1), 0);
    }

    #[test]
    fn learned_model_and_budget() {
        let m = model();
        assert!(m.evaluate(INITIAL).is_finite());
        let shallow = run_search(&m, INITIAL, 1, 0, || false);
        let limited = run_search(&m, INITIAL, 15, shallow.nodes, || false);
        assert_eq!(limited.nodes, shallow.nodes);
        assert_eq!(limited.depth, 1);
        assert_eq!(limited.best, shallow.best);
        assert_eq!(limited.score, shallow.score);

        let stopped = run_search(&m, INITIAL, 15, 0, || true);
        assert_eq!(stopped.nodes, 0);
        assert_eq!(stopped.depth, 0);
        assert_ne!(moves(INITIAL.p, INITIAL.o) & (1 << stopped.best), 0);
        assert!(!stopped.exact);
    }

    #[test]
    fn stopping_is_polled_after_node_count_saturates() {
        let m = model();
        let mut search = Search {
            model: &m,
            nodes: u32::MAX - 1,
            stop_tick: 254,
            limit: 0,
            stop: || true,
        };
        assert!(search.visit().is_some());
        assert!(search.visit().is_some());
        assert_eq!(search.nodes, u32::MAX);
        assert!(search.visit().is_none());
    }

    #[test]
    fn pass_and_early_terminal_score() {
        let m = model();
        let black_must_pass = Position { p: 2, o: 1 };
        let r = run_search(&m, black_must_pass, 62, 0, || false);
        assert_eq!(r.best, -1);
        assert_eq!(r.score, -3.0);
        assert!(r.exact);
        let r = run_search(&m, black_must_pass.pass(), 1, 0, || false);
        assert_eq!(r.best, 2);
        assert_eq!(r.score, 3.0);
        let terminal = run_search(&m, Position { p: 7, o: 0 }, 2, 0, || false);
        assert!(terminal.exact);
        assert_eq!(terminal.score, 3.0);
        assert_eq!(terminal.best, -1);
    }

    #[test]
    fn malformed_model_is_rejected() {
        let mut m = model();
        assert!(!m.load(MODEL_BYTES - 1));
        assert!(!m.loaded);
        m.bytes[0] ^= 1;
        assert!(!m.load(MODEL_BYTES));
        m.bytes[0] ^= 1;
        m.bytes[6..10].copy_from_slice(&f32::NAN.to_le_bytes());
        assert!(!m.load(MODEL_BYTES));
    }
}
