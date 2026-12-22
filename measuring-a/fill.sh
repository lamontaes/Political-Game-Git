cd /home/user/Political-Game-Git; S=/tmp/claude-0/s/589037598295/scratchpad
python3 $S/measure/table.py > $S/measure/t.txt
python3 - <<'P'
S='/tmp/claude-0/s/589037598295/scratchpad/measure/'
L=[l for l in open(S+'t.txt').read().split('\n')]
rows=[l for l in L if l.startswith('| ')]
A=[l for l in rows if '| campaign |' in l or '| idle |' in l]; C=[l for l in rows if l not in A]
s=open(S+'page.tmpl').read().replace('@A@','\n'.join(A)).replace('@C@','\n'.join(C))
open('docs/design/campaign-reach.md','w').write(s)
P
npx prettier --write docs/design/campaign-reach.md docs/release/changes/campaign-reach-design.md
