import json,glob,sys
from collections import Counter
L={0:'as it is',1:'town line',2:'side 0',4:'whole group',8:'everyone sampled',16:'group spread'}
def lab(n): return '+'.join(v for k,v in L.items() if k and n&k) or 'as it is'
for f in sorted(glob.glob('out/'+(sys.argv[1] if len(sys.argv)>1 else '*')+'.json')):
    d=json.load(open(f)); me=d['me']
    print('\n##',d['kind'],d['arm'],d['place'],d['title'],d['date'],'waived:',d['waived'],d['secs'],'s',d['campaign'],d['acts'])
    print('  ',[v for v in d['names'].values()],Counter((h['volunteer'],h['endorser'],h['ballot']) for h in d['helpers'] or []))
    for o in d['out']:
        t=Counter()
        for p in o['places']: t.update(p['votes'])
        tot={i:t[i]+o['named'].get(i,0)+o['counted'].get(i,0) for i in d['names']}
        print('  %-40s sample %4d me named %3d counted %4d outside %7d places %d/%d | total %d | %s'%(lab(o['n']),o['sample'],o['named'].get(me,0),o['counted'].get(me,0),t[me],sum(1 for p in o['places'] if p['votes'].get(me,0)),len(o['places']),tot[me],[v for i,v in tot.items() if i!=me]))
