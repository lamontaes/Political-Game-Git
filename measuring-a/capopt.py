import json,glob,math,collections
lg=lambda z:1/(1+math.exp(-z))
print('place         n same-day |  base | today | #11707 | power | right number, rolls as now | same + likelier voters registered | certain today / max')
for f in sorted(glob.glob('/tmp/claude-0/s/589037598295/scratchpad/measure/out/cap-*.json')):
    T=json.load(open(f)); W=sum(x['w'] for x in T)
    if not T: continue
    for x in T:
        q=x['parts']; x['p0']=lg((-0.15+q['duty']+q['habit']-q['cost']+0.3)/0.5)
    g=collections.defaultdict(lambda:[0,0,0])
    for x in T:
        k=x['v']; g[k][0]+=x['w']; g[k][1]+=x['w']*x['p0']
    def rho(x):
        m=g[x['v']][1]/g[x['v']][0]; return min(1,max(0.01,(x['v']-m)/(1-m)))
    def R(x): return x['p0']+(1-x['p0'])*rho(x)
    ods=lambda b,r:b/(b+(1-b)*r)
    mean=lambda fn:sum(x['w']*fn(x) for x in T)/W
    asnow=lambda fn:mean(lambda x:x['s']*fn(x)+(1-x['s'])*x['p'])
    def tilt(x):
        s=min(1,(x['v'] if x['n'] else x['s'])*R(x)/x['v']); 
        return s*ods(x['b'],rho(x))+(1-s)*x['p']
    nosd=lambda fn:mean(lambda x:x['s']*fn(x))
    print(f[-15:-5].rjust(12),len(T),str(T[0]['d']).ljust(5),'|',*(f"{100*v:5.1f} |" for v in (mean(lambda x:x['b']),asnow(lambda x:x['c']),asnow(lambda x:ods(x['b'],x['v'])),asnow(lambda x:1-(1-x['b'])**(1/x['v'])),asnow(lambda x:ods(x['b'],rho(x))),mean(tilt))),sum(x['q']>=1 for x in T),round(max(ods(x['b'],rho(x)) for x in T),4), 'without at-polls votes',round(100*nosd(lambda x:x['c']),1), 'rho',sorted({round(rho(x),2) for x in T}))
