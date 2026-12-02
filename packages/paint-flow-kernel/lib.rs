#![no_std]

use core::slice;

#[panic_handler]
fn panic(_: &core::panic::PanicInfo<'_>) -> ! {
    core::arch::wasm32::unreachable()
}

fn height(film: &[f32], at: usize) -> f64 {
    film[at] as f64 + film[at + 1] as f64 + film[at + 2] as f64
}

#[no_mangle]
pub unsafe extern "C" fn advance(
    pointer: *mut f32,
    width: usize,
    height_with_halo: usize,
    left: usize,
    top: usize,
    right: usize,
    bottom: usize,
    region: u8,
    steps: usize,
    diffusivity: f64,
    decay: f64,
    initial_vehicle: f64,
) {
    // L'appelant réserve deux champs distincts puis le masque. Les cases du halo sont en lecture seule.
    let cells = width * height_with_halo;
    let length = cells * 4;
    let data = slice::from_raw_parts_mut(pointer, length);
    let scratch = slice::from_raw_parts_mut(pointer.add(length), length);
    let mask = slice::from_raw_parts(pointer.add(2 * length).cast::<u8>(), cells);
    for _ in 0..steps {
        for y in top..bottom {
            for x in left..right {
                let cell = y * width + x;
                let at = cell * 4;
                let mut pigment = data[at] as f64;
                let mut binder = data[at + 1] as f64;
                let mut vehicle = data[at + 2] as f64;
                let mut ledger = data[at + 3] as f64;
                if diffusivity > 0.0 && mask[cell] == region {
                    let own_height = pigment + binder + vehicle;
                    // Identique à FLOW_NEIGHBORS. L'ordre des additions fait partie du résultat Float32.
                    let neighbors = [
                        cell.checked_sub(1).filter(|_| x > 0),
                        (x + 1 < width).then_some(cell + 1),
                        cell.checked_sub(width),
                        (y + 1 < height_with_halo).then_some(cell + width),
                    ];
                    for neighbor in neighbors.into_iter().flatten() {
                        if mask[neighbor] != region {
                            continue;
                        }
                        let neighbor = neighbor * 4;
                        let neighbor_height = height(data, neighbor);
                        let outgoing = own_height >= neighbor_height;
                        let (donor, donor_height, sign) = if outgoing {
                            (at, own_height, -1.0)
                        } else {
                            (neighbor, neighbor_height, 1.0)
                        };
                        let wet = if initial_vehicle > 0.0 && donor_height > 0.0 {
                            (data[donor + 2] as f64 / (donor_height * initial_vehicle))
                                .clamp(0.0, 1.0)
                        } else {
                            0.0
                        };
                        let fraction = ((diffusivity * wet * wet).min(0.24)
                            * (own_height - neighbor_height).abs()
                            / donor_height.max(1e-20))
                            * sign;
                        pigment += data[donor] as f64 * fraction;
                        binder += data[donor + 1] as f64 * fraction;
                        let moved_vehicle = data[donor + 2] as f64 * fraction;
                        vehicle += moved_vehicle;
                        ledger += moved_vehicle;
                    }
                }
                scratch[at] = pigment as f32;
                scratch[at + 1] = binder as f32;
                scratch[at + 2] = (vehicle * decay) as f32;
                scratch[at + 3] = ledger as f32;
            }
        }
        for y in top..bottom {
            let from = (y * width + left) * 4;
            let to = (y * width + right) * 4;
            data[from..to].copy_from_slice(&scratch[from..to]);
        }
    }
}
