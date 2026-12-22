import json,glob,os
B='/tmp/claude-0/s/589037598295/scratchpad/measure/out/'
order=[('county','b1'),('county','b2'),('county','b3'),('house','b1'),('house','b2'),('governor','b1'),('ushouse','b1')]
nm={'county':'county board','house':'state house','governor':'governor','ushouse':'U.S. House'}
def out(d,n):
    o={x['n']:x for x in d['out']}[n]; t={}
    for p in o['places']:
        for k,v in p['votes'].items(): t[k]=t.get(k,0)+v
    return t.get(d['me'],0),sum(t.values()),sum(1 for p in o['places'] if p['votes'].get(d['me'],0)),len(o['places'])
A=[];C=[]
for k,s in order:
    P={a:B+f'{k}-{s}-{a}.json' for a in ('campaign','idle')}
    if not all(map(os.path.exists,P.values())): print('missing',k,s); continue
    D={a:json.load(open(p)) for a,p in P.items()}
    for a in ('campaign','idle'):
        d=D[a]; o={x['n']:x for x in d['out']}[0]; me=d['me']
        tv=o['named'].get(me,0)+o['counted'].get(me,0); tt=sum(o['named'].values())+sum(o['counted'].values()); m,t,pl,pn=out(d,0)
        opp=[v for i,v in d['names'].items() if i!=me and 'on-ballot' in v]
        A.append(f"| {nm[k]}, {d['place']} | {a} | {d['campaign']['doors']:,} | {tv} of {tt} | {m:,} of {t:,} ({100*m/t:.1f}%) | {pl} of {pn} |")
        print(k,s,a,opp,'recog',round([x for x in o['field'] if x['id']==me][0]['recognition'],3),'seed',d['seed'][:12],d['date'],d['waived'])
    def sh(a,n): m,t,_,_=out(D[a],n); return 100*m/t
    C.append('| '+nm[k]+', '+D['idle']['place'].split(',')[0]+' | '+' | '.join(f"{sh('campaign',n):.1f} / {sh('idle',n):.1f}" for n in (0,8,9,10,11,12,24))+' |')
print('\n'.join(A)); print(); print('\n'.join(C))
