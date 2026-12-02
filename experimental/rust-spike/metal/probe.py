"""Compile le HAL instrumenté dans un workspace temporaire et vérifie les relectures dans des processus distincts."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time

spike = Path(__file__).resolve().parents[1]
metadata = json.loads(subprocess.check_output(
    ["cargo", "metadata", "--locked", "--format-version", "1",
     "--filter-platform", "aarch64-apple-darwin"], cwd=spike))
hal = next(p for p in metadata["packages"] if p["name"] == "wgpu-hal" and p["version"] == "30.0.1")
with tempfile.TemporaryDirectory(prefix="metal-", dir=os.environ.get("TMPDIR")) as temp:
    root = Path(temp)
    vendor = root / "wgpu-hal"
    shutil.copytree(Path(hal["manifest_path"]).parent, vendor)
    with (spike / "metal/wgpu-hal-30.0.1.patch").open("rb") as patch:
        subprocess.run(["patch", "-p1"], stdin=patch, cwd=vendor, check=True)
    shutil.copy(spike / "metal/archive.rs", vendor / "src/metal/archive.rs")
    (root / "src").symlink_to(spike / "src", target_is_directory=True)
    manifest = (spike / "Cargo.toml").read_text().replace('members = ["kernels/*"]', 'members = []')
    (root / "Cargo.toml").write_text(manifest + '\n[patch.crates-io]\nwgpu-hal = { path = "wgpu-hal" }\n')
    shutil.copy(spike / "Cargo.lock", root / "Cargo.lock")
    build = subprocess.check_output(["cargo", "build", "--release", "--offline",
                                     "--message-format=json-render-diagnostics", "--bin", "makeup-rust-spike"], cwd=root)
    executable = next(m["executable"] for m in map(json.loads, build.splitlines()) if m.get("executable"))
    output = spike / "dist"
    output.mkdir(exist_ok=True)
    archives = Path(tempfile.mkdtemp(prefix="metal-", dir=output))
    print("Archives persistantes :", archives, flush=True)
    for mode in ("write", "read", "read"):
        env = dict(os.environ, MAKEUP_METAL_ARCHIVES=str(archives), MAKEUP_METAL_ARCHIVE_MODE=mode)
        start = time.perf_counter()
        subprocess.run([executable], env=env, check=True)
        print(f"{mode} processus_ms={(time.perf_counter()-start)*1000:.3f}", flush=True)
    for name in ("compute.bin", "render.bin"):
        data = (archives / name).read_bytes()
        print(name, len(data), hashlib.sha256(data).hexdigest())
    # Témoin négatif : une archive Metal valide qui contient uniquement le rendu.
    negative = root / "contre-epreuve"
    negative.mkdir()
    shutil.copyfile(archives / "render.bin", negative / "compute.bin")
    miss = subprocess.run([executable], env=dict(env, MAKEUP_METAL_ARCHIVES=str(negative)),
                          capture_output=True, text=True)
    diagnostic = miss.stdout + miss.stderr
    if miss.returncode == 0 or 'Unable to find function' not in diagnostic or 'project' not in diagnostic:
        raise RuntimeError(f"échec attendu pour le compute absent de l’archive : {diagnostic}")
    print("Contrôle négatif réussi : Metal a refusé la fonction project absente.")
