import json,glob,os
S='/tmp/claude-0/s/589037598295/scratchpad/'
rows={}
for f in glob.glob('src/core2/data/stopgaps/*.json'):
    d=json.load(open(f)); d=d if isinstance(d,list) else [x for v in d.values() if isinstance(v,list) for x in v]
    for r in d:
        if isinstance(r,dict) and 'status' in r: rows[r['id']]=r
tot={}
for f in sorted(glob.glob(S+'measure/guess/g*.json')):
    j=json.load(open(f)); print(os.path.basename(f),j['place'],j['key'],j['office'],j['to'],j['why'],len(j['rows']))
    for i,n in j['rows']: tot.setdefault(i,{})[os.path.basename(f)[:2]]=n
for st in('open','resolved'):
    g={i:v for i,v in tot.items() if rows[i]['status']==st}; print(st,len(g))
    if st=='resolved':
        for i,v in sorted(g.items(),key=lambda x:-sum(x[1].values())): print(i,sum(v.values()),len(v),rows[i]['whatItFakes'][:110])
json.dump({i:{'by':v,'status':rows[i]['status'],'fakes':rows[i]['whatItFakes'],'why':rows[i]['why'],'file':rows[i]['file']} for i,v in tot.items()},open(S+'guess.json','w'))
