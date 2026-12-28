import json,sys
p='/Users/tom/CLAUDE/zombies/model/characters.json'; s=open(p).read()
for a in sys.argv[1:]:
    b,k,v=a.split(':'); i=s.index(f'"{b}"'); j=s.index(f'"{k}":',i); e=min(x for x in (s.find(',',j),s.find('}',j),s.find('\n',j)) if x>0); s=s[:j]+f'"{k}": {v}'+s[e:]
json.loads(s); open(p,'w').write(s); print('ok',sys.argv[1:])
