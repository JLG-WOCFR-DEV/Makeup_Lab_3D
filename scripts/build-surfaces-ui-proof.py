"""Copie figée du build courant : aucune donnée de l’origine du studio n’est utilisée."""
import os
import shutil
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source = root / 'apps/web-studio/dist'
target = root / 'output/surfaces-ui-harness'
target.mkdir(parents=True, exist_ok=True)
def link_asset(source_file, destination_file):
    destination = Path(destination_file)
    if destination.exists():
        if os.path.samefile(source_file, destination):
            return str(destination)
        destination.unlink()
    os.link(source_file, destination)
    return str(destination)

# Les gros assets restent partagés en lecture ; les noms de chunks sont figés dans ce dossier.
for entry in source.iterdir():
    if entry.is_dir():
        shutil.copytree(entry, target / entry.name, copy_function=link_asset, symlinks=True, dirs_exist_ok=True)
    else:
        shutil.copy2(entry, target / entry.name)
bootstrap = '''<script>
localStorage.setItem('makeup-lab.kit.v1',JSON.stringify(['teint-cou-clair','voile-duvet','mascara-brun','gel-sourcils-transparent']));
window.requestAnimationFrame=callback=>setTimeout(()=>callback(performance.now()),16);window.cancelAnimationFrame=clearTimeout;
const ready=setInterval(()=>{const trigger=document.querySelector('.view-menu-trigger');if(!trigger||trigger.disabled)return;const button=[...document.querySelectorAll('.view-menu-item')].find(b=>b.textContent==='Cou');if(!button){trigger.click();return;}clearInterval(ready);button.click();const select=document.querySelector('#face-target');if(select){select.value='neck';select.dispatchEvent(new Event('change',{bubbles:true}));}},100);
</script>'''
(target / 'surface-ui.html').write_text((source / 'index.html').read_text().replace('<head>', '<head>' + bootstrap))
(target / 'surface-mobile.html').write_text('''<!doctype html><html lang="fr"><meta charset="utf-8"><title>Studio mobile — nouvelles surfaces</title><style>html,body{margin:0;background:#f6f6f4}iframe{width:375px;height:812px;border:0;display:block}</style><iframe title="Studio mobile" src="/surface-ui.html"></iframe><button id="zones" onclick="document.querySelector('iframe').contentDocument.querySelector('.face-target-control').scrollIntoView({block:'start'})">Voir les zones</button></html>''')
print(target)
