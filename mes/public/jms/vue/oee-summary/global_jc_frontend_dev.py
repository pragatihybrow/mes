import sys
path = sys.argv[1]
s = open(path, encoding="utf-8").read()
res = []

# 1) jl(): a job-card-looking search sends job_card_no and drops the date range
old1 = 'function jl(){const p=new URLSearchParams;return T.value.from_date&&p.set("from_date",T.value.from_date),'
new1 = ('function jl(){const p=new URLSearchParams;'
        'const _jcq=(v&&v.value?String(v.value).trim():"");'
        'if(/^0*\\d{4,}$/.test(_jcq)){p.set("job_card_no",_jcq);return p;}'
        'return T.value.from_date&&p.set("from_date",T.value.from_date),')
if 'p.set("job_card_no",_jcq)' in s:
    res.append("JL=ALREADY")
elif s.count(old1) == 1:
    s = s.replace(old1, new1, 1); res.append("JL=OK")
else:
    res.append("JL=MISS(%d)" % s.count(old1))

# 2) search onUpdate: debounced global refetch when the term looks like a JC
old2 = '"onUpdate:modelValue":s[0]||(s[0]=g=>v.value=g)'
new2 = ('"onUpdate:modelValue":s[0]||(s[0]=g=>{v.value=g;'
        'const _j=String(g||"").trim(),_ij=/^0*\\d{4,}$/.test(_j),_w=window.__oeeJcMode||!1;'
        'if(_ij||_w){window.__oeeJcMode=_ij;clearTimeout(window.__oeeJcT);'
        'window.__oeeJcT=setTimeout(function(){gn()},400)}})')
if "window.__oeeJcMode=_ij" in s:
    res.append("SEARCH=ALREADY")
elif s.count(old2) == 1:
    s = s.replace(old2, new2, 1); res.append("SEARCH=OK")
else:
    res.append("SEARCH=MISS(%d)" % s.count(old2))

# 3) clear (x): restore the date view if we were in JC mode
old3 = 'onClick:s[1]||(s[1]=g=>v.value="")'
new3 = ('onClick:s[1]||(s[1]=g=>{v.value="";'
        'if(window.__oeeJcMode){window.__oeeJcMode=!1;clearTimeout(window.__oeeJcT);'
        'window.__oeeJcT=setTimeout(function(){gn()},50)}})')
if 'if(window.__oeeJcMode){window.__oeeJcMode=!1' in s:
    res.append("CLEAR=ALREADY")
elif s.count(old3) == 1:
    s = s.replace(old3, new3, 1); res.append("CLEAR=OK")
else:
    res.append("CLEAR=MISS(%d)" % s.count(old3))

open(path, "w", encoding="utf-8", newline="").write(s)
print("; ".join(res))
