import json,glob,sys
for f in sorted(glob.glob('out/'+(sys.argv[1] if len(sys.argv)>1 else '*')+'.json')):
    d=json.load(open(f)); me=d['me']
    print('\n##',f,d['place'],d['title'],d['date'],'filed',d['filedOn'],'waived',d['waived'],d['secs'],'s')
    print('  names',d['names']); print('  acts',d['acts'],d['campaign'])
    v=d.get('voters') or []
    print('  named for me',len(v),'vol',sum(x['volunteer'] for x in v),'endorser',sum(x['endorser'] for x in v),'either',sum(x['volunteer'] or x['endorser'] for x in v),'kin',sum(x['kin'] for x in v))
    print('  field',[(x['id']==me,x['side'],round(x.get('standing',0),2),round(x['recognition'],2),round(x.get('position',9),2)) for x in d['out'][2]['field']])
    for o in d['out']:
        ids=list(d['names'])
        tot={i:sum(p['votes'].get(i,0) for p in o['places']) for i in ids}
        lab='+'.join([n for b,n in((1,'town'),(2,'side'),(4,'whole')) if o['n']&b]) or 'as is'
        print('  %-16s'%lab,'me: named',o['named'].get(me,0),'counted',o['counted'].get(me,0),'outside',tot.get(me,0),'in',sum(1 for p in o['places'] if p['votes'].get(me,0)),'/',len(o['places']),'cast',sum(p['cast'] for p in o['places']),'| others',{d['names'][i][:14]:o['named'].get(i,0)+o['counted'].get(i,0)+tot[i] for i in ids if i!=me})
