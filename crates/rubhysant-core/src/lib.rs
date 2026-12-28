//! # rubhysant-core
//!
//! The simulation heart of the RUBHYSANT universe: an N-dimensional twisty
//! puzzle engine covering 2D mosaics, 3D cubes and cuboids, 4D–10D hypercubes,
//! periodic tori and Klein-bottle topologies, plus notation, scramblers,
//! group-theory telemetry and built-in solvers.

pub mod catalog;
pub mod group;
pub mod notation;
pub mod puzzle;
pub mod rng;
pub mod scramble;
#[cfg(feature = "solver")]
pub mod solver;

pub use catalog::*;
pub use group::*;
pub use notation::*;
pub use puzzle::*;
pub use rng::*;
pub use scramble::*;
#[cfg(feature = "solver")]
pub use solver::*;
