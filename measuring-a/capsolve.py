import json,glob,math,collections
lg=lambda z:1/(1+math.exp(-z))
ods=lambda b,r:b/(b+(1-b)*r)
for f in sorted(glob.glob('/tmp/claude-0/s/589037598295/scratchpad/measure/out/cap-*.json')):
    T=json.load(open(f)); W=sum(x['w'] for x in T)
    out=[]
    for st in (None,0.0,0.2,0.4):
        for x in T:
            q=x['parts']; z=-0.15+q['duty']+q['habit']-q['cost']
            x['p0']=x['b'] if st is None else lg((z+st)/0.5)
            x['q0']=x['p'] if st is None else (lg((z+st-1)/0.5) if x['d'] else 0)
        bands=collections.defaultdict(list)
        for x in T: bands[x['v']].append(x)
        rho={}
        for k,L in bands.items():
            lo,hi=0.001,3.0
            tgt=sum(x['w']*x['p0'] for x in L)
            for _ in range(50):
                m=(lo+hi)/2
                t=sum(x['w']*(x['s']*ods(x['p0'],m)+(1-x['s'])*x['q0']) for x in L)
                if t>tgt: lo=m
                else: hi=m
            rho[k]=(lo+hi)/2
        tot=sum(x['w']*(x['s']*ods(x['b'],rho[x['v']])+(1-x['s'])*x['p']) for x in T)/W
        mx=max(ods(x['b'],rho[x['v']]) for x in T)
        out.append((st,round(100*tot,1),round(mx,4),[round(v,2) for _,v in sorted(rho.items())]))
    print(f[-15:-5],'base',round(100*sum(x['w']*x['b'] for x in T)/W,1),*out,sep='\n   ')
