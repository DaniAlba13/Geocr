"""Uso: python3 lluvia_mes.py archivo.xlsx MesAA (ej. Oct26). Suma la columna TOTAL del mes al acumulado de src/sheets.json."""
import openpyxl,re,json,sys,unicodedata
arch,mes=sys.argv[1],sys.argv[2]
ALIAS={'616':'610'}  # Concho Primo 2: 616 en el reporte mensual, 610 en la base
wb=openpyxl.load_workbook(arch,data_only=True);ws=wb.active
hdr=next(r for r in ws.iter_rows(values_only=True) if 'TOTAL' in [str(x).strip().upper() for x in r if x is not None])
iT=[str(x).strip().upper() if x is not None else '' for x in hdr].index('TOTAL')
tot={}
for r in ws.iter_rows(values_only=True):
    m=re.search(r'\((\d+)\)\s*$',str(r[1] or ''))
    if m and isinstance(r[iT],(int,float)): tot[ALIAS.get(m.group(1),m.group(1))]=round(float(r[iT]),2)
d=json.load(open('src/sheets.json'))
ORD=['Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic','Ene','Feb','Mar']
def prevcol(h,col):
    i=h.index(col);return i-1
# año lluvia 26-27 (con PLUV)
S=d[0]['rows'];h=S[0];c=h.index('pp_'+mes);pc=c-1;falt=[];name2code={}
for r in S[1:]:
    p=str(r[0]);name2code[r[3]]=p
    if p in tot and isinstance(r[pc],(int,float)): r[c]=round(r[pc]+tot[p],2)
    else: r[c]=None;falt.append((p,r[3]))
# año calendario (por nombre, mismo orden de filas)
C=d[1]['rows'];hc=C[0]
if 'pp_'+mes not in hc:
    hc.append('pp_'+mes);[r.append(None) for r in C[1:]]
cc=hc.index('pp_'+mes)
nn=lambda t:unicodedata.normalize('NFKD',str(t)).encode('ascii','ignore').decode().lower().strip()
n2c={nn(r[3]):str(r[0]) for r in S[1:]}
for r in C[1:]:
    p=n2c.get(nn(r[0]))
    if p is None: print('calendario sin código:',r[0])
    r[cc]=round(r[cc-1]+tot[p],2) if p in tot and isinstance(r[cc-1],(int,float)) else None
json.dump(d,open('src/sheets.json','w'),ensure_ascii=False,separators=(',',':'))
print(f'{mes}: {len(tot)} pluviómetros en el archivo · sin dato:',falt)
