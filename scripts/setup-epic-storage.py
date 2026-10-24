#!/usr/bin/env python3
"""Prepare Epic/Unreal storage on the secondary volume without moving existing data."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    volume = Path('/Volumes/Dev')
    if not os.path.ismount(volume):
        raise SystemExit('Le volume /Volumes/Dev doit être monté avant de préparer Epic.')
    user_library = Path.home() / 'Library'
    epic_data = volume / 'Unreal/UserData/Epic'
    links = {
        user_library / 'Application Support/Epic': epic_data,
        user_library / 'Caches/com.epicgames.EpicGamesLauncher': volume / 'Caches/EpicGamesLauncher',
        epic_data / 'UnrealEngine/Common/DerivedDataCache': volume / 'Caches/UnrealEngine/DDC',
        epic_data / 'UnrealEngine/Common/Zen/Data': volume / 'Caches/UnrealEngine/ZenData',
    }
    # Inspect the complete plan before making any changes; never replace another installation's data.
    for source, destination in links.items():
        if source.is_symlink():
            if source.resolve() != destination.resolve():
                raise SystemExit(f'Chemin déjà redirigé ailleurs : {source}')
        elif source.exists():
            raise SystemExit(f'Données existantes à conserver : {source}. Aucune modification effectuée.')
    directories = [volume / f'Unreal/{name}' for name in ['Downloads', 'Launcher', 'Assets']]
    plan = {'volume': str(volume), 'applied': args.apply, 'links': {str(a): str(b) for a, b in links.items()}, 'directories': list(map(str, directories))}
    if args.apply:
        for directory in directories:
            directory.mkdir(parents=True, exist_ok=True)
        for source, destination in links.items():
            destination.mkdir(parents=True, exist_ok=True)
            source.parent.mkdir(parents=True, exist_ok=True)
            if not source.is_symlink():
                source.symlink_to(destination, target_is_directory=True)
            if source.resolve() != destination.resolve():
                raise SystemExit(f'La vérification du lien a échoué : {source}')
        state = Path(__file__).resolve().parents[1] / 'pipeline/metahuman/storage-state.json'
        state.parent.mkdir(parents=True, exist_ok=True)
        state.write_text(json.dumps(plan, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps(plan, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
