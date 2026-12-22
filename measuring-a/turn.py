import json,glob,os,re
S='/tmp/claude-0/s/589037598295/scratchpad/measure/'
print('race arm | before: named voted, counted cast, outside cast, sample | after')
for f in sorted(glob.glob(S+'after/*.json')):
    b=os.path.basename(f); r=[]
    for d in ('out/','after/'):
        try: j=json.load(open(S+d+b))
        except Exception: r.append('-'); continue
        o=[x for x in j['out'] if x['n']==0][0]; me=j['me']
        n=o['namedVoted']; c=sum(o['counted'].values()); out=sum(p['cast'] for p in o['places']); mo=sum(p['votes'].get(me,0) for p in o['places'])
        r.append(f"named {n}/{o['namedN']} counted {c:.0f}/{o['countedEligible']} outside {out} mine {mo} ({100*mo/max(1,out):.1f}%) townMine {o['named'].get(me,0)+o['counted'].get(me,0):.0f} sample {o.get('sample')} doors {j['campaign']['doors']} field {len(o['field'])}")
    print(j['place'],b[:-5]); print('   B',r[0]); print('   A',r[1])
