#!/bin/zsh
# Un tour de boucle : rendu sans cheveux, repères du rendu, écart, ajustement, reconstruction.
# refine-round.sh <id> <tag> <vues séparées par des virgules> <gain>
B=/Applications/Blender.app/Contents/Resources/5.2/python/bin/python3.13
person=$1; tag=$2; ids=$3; gain=${4:-.7}
PAGE=compare node scripts/portrait-etude/drive.mjs "person=$person&tag=$tag&face=etude-$person&eyes=grey&brows=thick&browTint=brown&look&expr=neutral&raw&only=$ids&frame=.3&frames=5&cell=300&columns=4" 200 | tail -1 >/dev/null
node scripts/portrait-etude/landmarks-drive.mjs $person 120 "renders=$tag&ids=$ids" | tail -1
python3 -I /dev/null
$B -I scripts/portrait-etude/refine.py $person $tag $gain
if [ "$gain" != "0" ]; then
  $B -I scripts/portrait-etude/fit-multi.py $person | sed -n 3p
  $B -I scripts/portrait-etude/build.py $person | tail -1
fi
