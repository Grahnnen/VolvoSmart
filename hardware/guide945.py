"""Run from the repo root on Windows with Python and reportlab."""
from pathlib import Path
from html import escape
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics as fm
from reportlab.pdfbase.ttfonts import TTFont
for f,n in [('segoeui','R'),('segoeuib','B')]:
    fm.registerFont(TTFont(n,'C:/Windows/Fonts/'+f+'.ttf'))
root=Path(__file__).parent
W,H=600,850
c=Canvas(str(root/'VolvoSmart-945-4G.pdf'),pagesize=(W,H))
c.setTitle('VolvoSmart • Volvo 945 • Koppling och prov med 87049')
navy='#102D3B';green='#006856';red='#B53021';blue='#14559D';mint='#E1F5EF';gray='#EFF4F6';warn='#FFF0E8';white='#FFFFFF'
svg=[f'<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1700" viewBox="0 0 {W} {H}" font-family="Segoe UI,Arial,sans-serif"><title>Volvo 945 • 4G och jordpuls • provkoppling</title>']
def box(x,y,w,h,k=gray):
    c.setFillColor(k);c.rect(x,H-y-h,w,h,stroke=0,fill=1)
    svg.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{k}"/>')
def t(x,y,s,z=14,b=False,k=navy,end=578):
    f='B' if b else 'R'
    assert x+fm.stringWidth(s,f,z)<=end,(s,x+fm.stringWidth(s,f,z),end)
    c.setFillColor(k);c.setFont(f,z);c.drawString(x,H-y,s)
    svg.append(f'<text x="{x}" y="{y}" font-size="{z}" font-weight="{700 if b else 400}" fill="{k}">{escape(s)}</text>')
def line(x,y,a,d,k=navy,w=2):
    c.setStrokeColor(k);c.setLineWidth(w);c.line(x,H-y,a,H-d)
    svg.append(f'<line x1="{x}" y1="{y}" x2="{a}" y2="{d}" stroke="{k}" stroke-width="{w}"/>')
def head(i,title):
    box(0,0,W,H,white);box(0,0,W,84,navy)
    t(26,27,'VOLVOSMART     /     945 • 1997     /     FLYGMOTOR 091-B',11,True,'#9DEBDD')
    t(515,27,f'0{i} / 04',12,True,white)
    t(25,65,title,25,True,white)
def foot(s):
    line(26,811,574,811,'#B6CFD3',1);t(26,832,s,11,True,green);c.showPage()
def title(y,s):
    t(26,y,s,17,True,green)
def rows(y,*ss):
    for i,s in enumerate(ss):t(27,y+i*20,s,13.4)
def alert(y,a,b):
    box(25,y,550,58,warn);t(36,y+22,a,13.6,True,red);t(36,y+43,b,12.7)
head(1,'Kopplingsschema • prov med motorn av')
def pin(x,y,k=navy,r=4):
    c.setFillColor(white);c.setStrokeColor(k);c.setLineWidth(2)
    c.circle(x,H-y,r,fill=1,stroke=1)
    svg.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="white" stroke="{k}" stroke-width="2"/>')
def ground(x,y):
    for i,w in enumerate([12,8,4]):line(x-w,y+i*4,x+w,y+i*4)
title(111,'1   Bilens 12 V till LilyGO • USB-C urkopplad')
box(186,128,176,112,mint);box(430,128,145,112,gray)
t(201,150,'KJELL 87049',13,True,green);t(446,150,'LILYGO',13,True)
for y,l,a,b,d,k in [(177,'+12 V','IN+','OUT+','VBUS',red),(217,'Jord','IN−','OUT−','GND',navy)]:
    t(26,y+4,l,13,True,k);line(72,y,186,y,k);pin(186,y,k)
    t(198,y+4,a,13,True,k);t(308,y+4,b,13,True,k)
    line(362,y,430,y,k);pin(362,y,k);pin(430,y,k);t(446,y+4,d,14,True,k)
box(84,166,81,22,red);t(92,181,'Säkring 3 A',11,True,white)
t(371,168,'5,00 V',12,True,red);line(72,217,72,225);ground(72,225)
t(26,260,'Säkring nära +12 V. OUT+ och OUT− till lödsidan på VBUS och GND. Se sida 3.',13)
title(296,'2   Tre stift till relämodulen • samma vid USB-prov')
box(26,315,117,166,gray);box(182,315,209,166,mint);box(438,315,137,166,gray)
for x,v in [(36,'LILYGO'),(194,'KOPPLINGSDÄCK'),(451,'K1  •  RELÄ 5 V')]:t(x,336,v,12,True)
for y,l,a,e,m,k in [(359,'VBUS','A2','E2','+    5 V',red),(396,'GND','A6','E6','−    GND',navy),(463,'GPIO18','A10','E10','S    Signal',blue)]:
    t(37,y+5,l,14,True,k)
    line(143,y,438,y,k)
    for x in [143,204,367,438]:pin(x,y,k)
    t(190,y-8,a,12,True,k);t(355,y-8,e,12,True,k);t(452,y+5,m,14,True,k)
line(281,396,281,463,green)
for y,l,k in [(396,'C6',navy),(463,'C10',blue)]:
    box(277,y-4,8,8,k);t(292,y-6,l,11,True,k)
box(273,410,16,34,green);box(275,412,12,30,white);t(296,432,'10 kΩ',13,True,green)
t(26,504,'A–E är förbundna på samma rad. Låt kablarna från E2, E6 och E10 sitta kvar.',13)
title(541,'3   K1 • skruvplint och kontakt i vila')
box(26,555,258,145,gray)
t(39,576,'RELÄ 41015704',11,True)
purple='#773D91'
for y,l,k in [(593,'NO',purple),(630,'COM',navy),(669,'NC',navy)]:
    line(184 if l!='COM' else 112,y,284,y,k);t(229,y-7,l,13,True,k);pin(284,y,k,5)
line(112,630,184,669,navy,3)
for x,y in [(112,630),(184,593),(184,669)]:pin(x,y)
line(289,593,346,593,purple);line(289,630,346,630);line(346,630,346,637);ground(346,637)
t(354,588,'Värmarens styrledning',14,True,purple);t(354,603,'från gamla reläets kontakt',11)
t(363,635,'Gamla kontaktens jord',14,True)
t(306,674,'Tom • ingen kabel',14,True,red)
t(26,721,'Vila = COM–NC. Vid puls = COM–NO i 1 s. Följ märkningen, oavsett plintordning.',13)
alert(738,'Kontrollera gamla kontaktparet enligt sida 4 innan du ansluter det.','Aldrig 12 V till LilyGO eller reläets +. Endast övervakat prov. Koppla bort efteråt.')
foot('01   Översikt      /      02   Lödning och hål      /      03   Matning      /      04   Värmare och app')
(root/'volvo-945-utan-opto.svg').write_text('\n'.join(svg+['</svg>']),encoding='utf-8')
head(2,'Lödning och hål • strömmen bortkopplad')
title(114,'Tre kablar från LilyGO till de lediga hålen')
rows(139,'VBUS till A2, GND till A6 och GPIO18 till A10. De sitter kvar vid båda proven.',
     'USB-prov • anslut endast powerbanken till USB-C. Regulatorn helt frånkopplad.',
     'Bilprov • dra ur USB. Anslut 87049 på lödsidan enligt sida 3. Låt E2, E6, E10 sitta.')
box(25,201,550,290,gray)
for i,l in enumerate('ABCDE'):t(220+39*i,222,l,12,True)
for n in range(1,11):
    y=217+n*25
    k={2:red,6:navy,10:blue}.get(n,'#A7BBC5')
    t(185,y-5 if n in [2,6,10] else y+4,str(n),10,True,k)
    line(224,y,380,y,k,1)
    for j in range(5):
        c.setFillColor(k);c.circle(224+39*j,H-y,4,fill=1,stroke=0)
    if n in [2,6,10]:
        line(154,y,224,y,k);line(380,y,443,y,k)
        a,b={2:('VBUS','+'),6:('GND','−'),10:('GPIO18','S')}[n]
        t(38,y+5,f'{a}  →  A{n}',13,True,k);t(452,y+5,f'E{n}  →  relä {b}',13,True,k)
line(302,367,302,467,green,3);box(289,386,26,62,'#EBC88B')
for y,k in [(394,'#75340B'),(404,'#131F2A'),(414,'#EE7500'),(437,'#B79422')]:box(289,y,26,5,k)
t(40,422,'C6 ↔ C10',14,True,green);t(451,422,'10 kΩ',15,True,green)
title(522,'Så flyttar du till experimentkort 41016456')
rows(549,'1. Koppla bort USB, bil och batteri. Fotografera reläets märkning. Ta bort',
     '    22 kΩ och 100 kΩ. Lämna 3V3, VBAT, 19, 32, 34 och optoisolatorn fria.',
     '2. Håll kortet med komponenterna mot dig. Finns inga beteckningar, kalla',
     '    första gruppens fem hål A–E från vänster och räkna raderna uppifrån.',
     '3. Piptesta det tomma kortet. A2–E2, A6–E6 och A10–E10 ska ha kontakt.',
     '    Mellan raderna ska det vara tyst. Stämmer det inte, använd inte hålbilden.',
     '4. Löd stiftlisternas korta ändar i LilyGO. Fäst ändarna först. Kontrollera',
     '    att listerna är raka. Löd resten. Granska efter tennbryggor och glapp.',
     '5. Löd 10 kΩ (brun, svart, orange, guld) och hylslister enligt bilden. Mät',
     '    ca 10 kΩ mellan rad 6 och 10 med modulerna urkopplade. Rad 2 ska',
     '    vara isolerad från båda. Följ märkningen på reläet oavsett stiftens ordning.')
foot('Endast 5 V och signal på kortet. Anslut ledningarna på komponentsidan. Spegelvänd inte hålbilden.')
head(3,'Matning och relä • testa i den här ordningen')
title(114,'Ta med')
rows(139,'LilyGO med antenner, registrerat Telia nano-SIM med surf och avstängd PIN,',
     '5 V powerbank som klarar minst 2 A i topp, USB-kabel, UNI-T UT125C, relä',
     '41015704, 10 kΩ, stift, hylslister, kablar, lödutrustning och experimentkort.',
     'Kjell 87049, kylfläns vid effekt över 10 W, 3 A säkring med hållare, 0,75 mm²',
     'fordonskabel, korta 5 V-ledare för minst 2,5 A, isolering och dragavlastning.')
title(249,'A   USB först • reläets tre skruvanslutningar fria')
rows(274,'Sätt i SIM med strömmen bruten enligt hållarens märkning. Kontrollera att',
     'LTE-antennen sitter på mobiluttaget. Koppla enligt USB-provet på sida 2.',
     'Starta på powerbank. Reläet ska vara tyst. Välj summer på multimetern.',
     'Mät bara på de fria, isolerade kontakterna COM och NO. Ingen bil ansluten.',
     'Det ska vara tyst i vila. Tryck en gång i appen enligt sida 4. Det ska pipa',
     'i cirka en sekund och sedan bli tyst. Dra ur USB. Vid fel, avbryt bilprovet.')
title(411,'B   Ställ in 87049 utan LilyGO och relä')
rows(436,'1. Motor och tändning av. Ta ur den nya 3 A-säkringen. Använd en verifierad',
     '    12 V-matning. Montera hållaren nära uttaget på plusledningen. Låt ingen',
     '    osäkrad plusände ligga fri. Saknas säker anslutningspunkt, stanna vid A.',
     '2. Anslut IN+ och IN− enligt sida 1. Lämna OUT+ och OUT− fria. Fixera kortet',
     '    på isolerande underlag. Välj V⎓ (likspänning). Sätt i säkringen.',
     '3. Svart prob på OUT− och röd på OUT+. Vrid trimmern lite i taget till +5,00 V.',
     '    Kontrollera efter ny strömsättning. Vid minusvärde, drift eller över 5 V,',
     '    bryt och rätta felet. Vrid aldrig på trimmern med LilyGO ansluten.')
title(616,'C   Anslut 5 V • USB och batterihållare tomma')
rows(641,'Ta ur säkringen. Löd korta ledare till OUT+ och OUT−. Isolera de fria ändarna',
     'från varandra. Sätt i säkringen. Mät +5,00 V vid ändarna. Ta ur säkringen.',
     'Löd plus till VBUS-stiftets lödö och minus till GND-stiftets lödö. Kontrollera',
     'märkning och fogar. Dragavlasta. A2, A6 och A10 sitter kvar på stiftsidan.',
     'Sätt i säkringen. Testa pulsen som i A. Bryt vid glapp, värme eller omstart.')
alert(744,'Före motorstart • återställ bilen och koppla bort provet enligt sida 4.','En multimeter kan missa spikar. Provet verifierar inte skydd mot fordonstransienter.')
foot('Koppla loss båda OUT-ledningarna före USB. En urtagen säkring räcker inte. Mät aldrig spänning i A-läge.')
head(4,'Jordpuls • prov utomhus under uppsikt')
title(114,'1   Öppna appen på iPhone')
t(27,140,'Öppna din privata VolvoSmart-adress via Tailscale.',15,True,blue)
rows(165,'Pi:n ska vara igång hemma. Slå på Tailscale, logga in och öppna Home eller',
     'Climate. Vänta på Online och LTE. Toggle heater · 1 s skickar direkt en puls.',
     'Nästa puls växlar läget igen. Fem sekunders spärr. Ingen IO0 behövs.')
title(237,'2   Identifiera de två gamla kontaktledningarna')
rows(262,'Prova först originalreglagets start och stopp och låt eftergången bli klar.',
     'Fotografera och märk kablarna. Koppla bort matningen till båda fjärrsystemen',
     'och gör ledningarna spänningslösa enligt bilens anvisningar innan du lossar dem.',
     'Läs det gamla reläets märkning och schema. Bekräfta att den normalt öppna',
     'kontakten sluter styrledningen till jord vid tryck. Utgå aldrig från kabelfärg.',
     'När kontaktparet är helt lossat från bilens kablar kan du piptesta själva',
     'reläkontakten med gamla mottagaren i drift, enbart om den är potentialfri.',
     'Tyst i vila, pip vid tryck. Bryt igen. Kan du inte verifiera paret, avbryt här.')
title(441,'3   Flytta bara det verifierade kontaktparet')
rows(466,'Gamla kontaktens jordledning till nya COM. Styrledningen till nya NO.',
     'Lämna NC tom. Använd aldrig spolens ledningar, mottagarens plus eller',
     'värmarens kraftmatning. Låt originalreglaget och värmarens säkringar vara.',
     'Isolera alla lösa ändar separat. Fäst kablarna och skydda korten mot metall.',
     'Återställ bilens matning och sätt i 3 A-säkringen sist. Reläet ska förbli av.')
title(579,'4   Starta, kontrollera och stoppa')
rows(604,'Enbart utomhus med fritt avgasutlopp. Aldrig i garaget. Tryck en gång och',
     'kontrollera start vid bilen. Appen bekräftar bara styrpulsen. När värmaren',
     'går, tryck en gång för stopp. Kontrollera stopp. Använd originalreglaget om',
     'det behövs. Låt eftergången gå klart. Bryt aldrig värmarens egen matning.',
     'Ta ur 3 A-säkringen. Återställ gamla kopplingen strömlöst. Isolera alla ändar.',
     'Vid utebliven kvittens, kontrollera verkligt läge innan du trycker igen.')
alert(737,'Ingen LTE? Kontrollera SIM, PIN, surf, antenn, ström och Tailscale.','Ingen batterivakt eller värmarstatus. Lämna inte bygget i kontinuerlig drift.')
links='Källor     •     LilyGO A7670E                Electrokit 41015704                  Kjell 87049                Volvo'
for a,d,u in [(80,191,'https://github.com/Xinyuan-LilyGO/LilyGo-Modem-Series/blob/main/docs/en/esp32/a7670-esp32/README.MD'),(191,351,'https://www.electrokit.com/relamodul-5v'),(351,467,'https://www.kjell.com/se/produkter/el-verktyg/elektronik/arduino/moduler/luxorparts-variabel-spanningsregulator-switchad-p87049'),(467,570,'https://www.volvocars.com/se/support/car/v60-plug-in-hybrid/14w46/article/7ed69046e21aca04c0a801e800085542/8e8289ff6314f5c5c0a801e8019976bb/b15eefdff78f9533c0a801e800b564e1/')]:
    c.linkURL(u,(a,9,d,33),relative=0)
foot(links)
c.save()
