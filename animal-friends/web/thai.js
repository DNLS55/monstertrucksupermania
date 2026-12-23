/* The serious Thai course for grown-ups: reading and writing system (12 lessons) and spoken Thai (10 units).
   Sentences are split with | so that they can be built word by word. {p} {q} {i} as in PHRASES; {n} = the learner's name. */
(() => {
const T = {};
/* letter, name word, romanised, German, English, class (M middle, H high, L low), sound at the start, sound at the end */
const C = `ก|ไก่|kài|Huhn|chicken|M|k|k
ข|ไข่|khài|Ei|egg|H|kh|k
ฃ|ขวด|khùat|Flasche|bottle|H|kh|k
ค|ควาย|khwaai|Wasserbüffel|water buffalo|L|kh|k
ฅ|คน|khon|Mensch|person|L|kh|k
ฆ|ระฆัง|rá-khang|Glocke|bell|L|kh|k
ง|งู|nguu|Schlange|snake|L|ng|ng
จ|จาน|jaan|Teller|plate|M|j|t
ฉ|ฉิ่ง|chìng|kleine Becken|small cymbals|H|ch|–
ช|ช้าง|cháang|Elefant|elephant|L|ch|t
ซ|โซ่|sôo|Kette|chain|L|s|t
ฌ|เฌอ|chəə|Baum|tree|L|ch|–
ญ|หญิง|yǐng|Frau|woman|L|y|n
ฎ|ชฎา|chá-daa|Tanzkrone|dancer’s crown|M|d|t
ฏ|ปฏัก|pà-tàk|Treibstock|goad|M|t|t
ฐ|ฐาน|thǎan|Sockel|pedestal|H|th|t
ฑ|มณโฑ|mon-thoo|Montho (Sagenfigur)|Montho (legend)|L|th|t
ฒ|ผู้เฒ่า|phûu-thâo|alter Mensch|old person|L|th|t
ณ|เณร|neen|Novize|novice monk|L|n|n
ด|เด็ก|dèk|Kind|child|M|d|t
ต|เต่า|tào|Schildkröte|turtle|M|t|t
ถ|ถุง|thǔng|Tüte|bag|H|th|t
ท|ทหาร|thá-hǎan|Soldat|soldier|L|th|t
ธ|ธง|thong|Flagge|flag|L|th|t
น|หนู|nǔu|Maus|mouse|L|n|n
บ|ใบไม้|bai-máai|Blatt|leaf|M|b|p
ป|ปลา|plaa|Fisch|fish|M|p|p
ผ|ผึ้ง|phʉ̂ng|Biene|bee|H|ph|–
ฝ|ฝา|fǎa|Deckel|lid|H|f|–
พ|พาน|phaan|Schale mit Fuß|footed tray|L|ph|p
ฟ|ฟัน|fan|Zahn|tooth|L|f|p
ภ|สำเภา|sǎm-phao|Dschunke|junk (ship)|L|ph|p
ม|ม้า|máa|Pferd|horse|L|m|m
ย|ยักษ์|yák|Riese|giant|L|y|i
ร|เรือ|rʉa|Boot|boat|L|r|n
ล|ลิง|ling|Affe|monkey|L|l|n
ว|แหวน|wǎen|Ring|ring|L|w|o
ศ|ศาลา|sǎa-laa|Pavillon|pavilion|H|s|t
ษ|ฤๅษี|rʉʉ-sǐi|Einsiedler|hermit|H|s|t
ส|เสือ|sʉ̌a|Tiger|tiger|H|s|t
ห|หีบ|hìip|Truhe|chest|H|h|–
ฬ|จุฬา|jù-laa|Papierdrachen|kite|L|l|n
อ|อ่าง|àang|Becken|basin|M|–|–
ฮ|นกฮูก|nók-hûuk|Eule|owl|L|h|–`.split("\n").map((l) => l.split("|"));
const letter = Object.fromEntries(C.map(([c, w, ro, de, en, k, a, z]) => [c, { id: "th:c:" + c, kind: "letter", show: c, say: c + "อ " + w, roman: w + " · " + ro, de, en, cls: k, sound: a, end: z }]));
const letters = (s) => [...s].map((c) => letter[c]);
const vow = (s) => s.split("\n").map((l) => { const [f, say, r, w, wr, de, en] = l.split("|"); return { id: "th:v:" + f, kind: "vowel", show: f, say, sound: r, roman: w + " · " + wr, de, en, after: w }; });
const words = (s) => s.split("\n").map((l) => { const [w, ro, de, en, tone, why] = l.split("|"); return { id: "th:w:" + w, kind: tone ? "tone" : "word", show: w, say: w, roman: ro, de, en, tone, why }; });
const sents = (u, s) => s.split("\n").map((l, i) => { const [th, ro, de, en] = l.split("#"); return { id: "th:s:" + u + ":" + i, kind: "sentence", raw: th, rawRoman: ro, de, en }; });

T.script = [
{ t:["Mittelklasse","Middle class"], n:["Thailändisch hat 44 Konsonanten in drei Klassen: Mitte, Hoch und Tief. Die Klasse entscheidet später über den Ton – lerne sie von Anfang an mit. Jeder Buchstabe heißt nach einem Wort: ก heißt „ko kai“, k wie Huhn. t und p ohne h sind nicht behaucht.","Thai has 44 consonants in three classes: middle, high and low. The class decides the tone later, so learn it from the start. Every letter is named after a word: ก is “ko kai”, k for chicken. t and p without h are not aspirated."], i:letters("กจดตบปอฎฏ") },
{ t:["Lange Vokale","Long vowels"], n:["Vokale stehen hinter, vor, über oder unter dem Konsonanten. ◌ zeigt, wo der Konsonant steht. Gesprochen wird der Konsonant immer zuerst. Lang und kurz sind verschiedene Wörter.","Vowels are written after, before, above or below the consonant. ◌ shows where the consonant goes. The consonant is always spoken first. Long and short make different words."], i:vow(`◌า|อา|aa|ตา|taa|Auge|eye
◌ี|อี|ii|ดี|dii|gut|good
◌ือ|อือ|ʉʉ|มือ|mʉʉ|Hand|hand
◌ู|อู|uu|ปู|puu|Krabbe|crab
เ◌|เอ|ee|เท|thee|gießen|to pour
แ◌|แอ|ae|แม่|mâe|Mutter|mother
โ◌|โอ|oo|โต|too|groß|big
◌อ|ออ|aw|ขอ|khǎw|bitten um|to ask for
เ◌อ|เออ|əə|เธอ|thəə|du, sie|you, she`) },
{ t:["Erste Wörter lesen","Reading first words"], n:["Mittelklasse + langer Vokal, ohne Tonzeichen = mittlerer Ton. Lies jedes Wort laut, bevor du weitergehst.","Middle class + long vowel, no tone mark = mid tone. Read each word aloud before you go on."], i:words(`กา|kaa|Krähe|crow
ตา|taa|Auge|eye
ปู|puu|Krabbe|crab
ดี|dii|gut|good
โต|too|groß|big
จอ|jaw|Bildschirm|screen
ปี|pii|Jahr|year
อา|aa|jüngeres Geschwister des Vaters|father’s younger sibling`) },
{ t:["Tiefklasse I","Low class I"], n:["Diese Tiefklasse-Buchstaben sind stimmhaft und klingen weich: ng, y, n, m, r, l, w. ง steht im Thai auch am Wortanfang – übe es wie in „singen“ ohne „si“.","These low-class letters are voiced and soft: ng, y, n, m, r, l, w. ง also starts words in Thai – practise it like “singing” without the “si”."], i:letters("งญณนมยรลวฬ") },
{ t:["Tiefklasse II","Low class II"], n:["Diese Buchstaben haben einen Partner in der Hochklasse mit demselben Laut (ค – ข, ท – ถ, ซ – ส). Nur der Ton ist anders. ฅ wird heute nicht mehr benutzt.","These letters have a partner in the high class with the same sound (ค – ข, ท – ถ, ซ – ส). Only the tone differs. ฅ is no longer used today."], i:letters("คฅฆชซฌฑฒทธพฟภฮ") },
{ t:["Hochklasse","High class"], n:["Hochklasse + langer Vokal, ohne Tonzeichen = steigender Ton: ขา khǎa (Bein). ฃ wird heute nicht mehr benutzt.","High class + long vowel, no tone mark = rising tone: ขา khǎa (leg). ฃ is no longer used today."], i:letters("ขฃฉฐถผฝศษสห") },
{ t:["Kurze Vokale","Short vowels"], n:["Kurze Vokale werden knapp abgeschnitten. Zwei verschiedene Zeichen schreiben „ai“: ไ und ใ. ใ kommt nur in 20 Wörtern vor.","Short vowels are cut off sharply. Two different signs write “ai”: ไ and ใ. ใ is found in only 20 words."], i:vow(`◌ะ|อะ|a|จะ|jà|werden (Zukunft)|will (future)
◌ิ|อิ|i|กิน|kin|essen|to eat
◌ึ|อึ|ʉ|ดึง|dʉng|ziehen|to pull
◌ุ|อุ|u|คุณ|khun|Sie, du|you
เ◌ะ|เอะ|e|เตะ|tè|treten|to kick
แ◌ะ|แอะ|ae (kurz)|แกะ|kàe|Schaf|sheep
โ◌ะ|โอะ|o|โต๊ะ|tó|Tisch|table
เ◌าะ|เอาะ|aw (kurz)|เกาะ|kàw|Insel|island
ไ◌|ไอ|ai|ไป|pai|gehen|to go
เ◌า|เอา|ao|เขา|khǎo|er, sie|he, she
◌ำ|อำ|am|ทำ|tham|machen|to do`) },
{ t:["Doppelvokale","Diphthongs"], n:["Drei Doppelvokale: ia, ʉa, ua. Zwischen zwei Konsonanten verliert ◌ัว sein Häkchen: สวน sǔan (Garten).","Three diphthongs: ia, ʉa, ua. Between two consonants ◌ัว loses its hook: สวน sǔan (garden)."], i:vow(`เ◌ีย|เอีย|ia|เรียน|rian|lernen|to learn
เ◌ือ|เอือ|ʉa|เรือ|rʉa|Boot|boat
◌ัว|อัว|ua|วัว|wua|Kuh|cow`).concat(words(`เสีย|sǐa|kaputt|broken
เบียร์|bia|Bier|beer
เมือง|mʉang|Stadt|town
หัว|hǔa|Kopf|head
สวน|sǔan|Garten|garden`)) },
{ t:["Endlaute","Final sounds"], n:["Am Ende gibt es nur acht Laute: k, t, p (stumm abgestoppt), ng, n, m, y, w. Darum klingen viele Buchstaben am Ende anders: ร und ล werden n, ส und จ werden t. Lebende Silben klingen aus, tote enden auf k, t, p oder kurzem Vokal.","At the end there are only eight sounds: k, t, p (stopped, no release), ng, n, m, y, w. So many letters change at the end: ร and ล become n, ส and จ become t. Live syllables ring on; dead ones end in k, t, p or a short vowel."], i:words(`นก|nók|Vogel|bird
จาน|jaan|Teller|plate
รถ|rót|Auto|car
กับ|kàp|mit|with
แดง|daeng|rot|red
อาหาร|aa-hǎan|Essen|food
โรงแรม|roong-raem|Hotel|hotel
ผล|phǒn|Ergebnis|result
ตรวจ|trùat|prüfen|to check
สวย|sǔai|schön|beautiful
ขาว|khǎao|weiß|white`) },
{ t:["Die fünf Töne","The five tones"], n:["Ohne Tonzeichen: Mitte und Tief lebend = mittel, Hoch lebend = steigend. Tot: Mitte und Hoch = tief; Tief kurz = hoch, Tief lang = fallend. Mit ◌่: Mitte und Hoch = tief, Tief = fallend. Mit ◌้: Mitte und Hoch = fallend, Tief = hoch. ◌๊ = hoch und ◌๋ = steigend, nur bei der Mittelklasse.","No tone mark: middle and low live = mid, high live = rising. Dead: middle and high = low; low short = high, low long = falling. With ◌่: middle and high = low, low = falling. With ◌้: middle and high = falling, low = high. ◌๊ = high and ◌๋ = rising, middle class only."], i:words(`นา|naa|Reisfeld|rice field|mid|L
ขา|khǎa|Bein|leg|rising|H
ไก่|kài|Huhn|chicken|low|M◌่
ใหม่|mài|neu|new|low|H◌่
ไม่|mâi|nicht|not|falling|L◌่
ได้|dâai|können, bekommen|can, get|falling|M◌้
ห้า|hâa|fünf|five|falling|H◌้
ม้า|máa|Pferd|horse|high|L◌้
โต๊ะ|tó|Tisch|table|high|M◌๊
จ๋า|jǎa|Liebling (Anrede)|dear (address)|rising|M◌๋
ปาก|pàak|Mund|mouth|low|M†
สิบ|sìp|zehn|ten|low|H†
รัก|rák|lieben|to love|high|L†k
มาก|mâak|viel, sehr|much, very|falling|L†l`) },
{ t:["Schilder in Bangkok","Signs in Bangkok"], n:["Echte Schilder. Thai schreibt keine Leerzeichen zwischen den Wörtern. ห vor einem Tiefklasse-Buchstaben ist stumm und macht ihn hochklassig: หยุด, ตลาด liest man tà-làat.","Real signs. Thai puts no spaces between words. ห before a low-class letter is silent and makes it high class: หยุด. ตลาด is read tà-làat."], i:words(`ทางออก|thaang-àwk|Ausgang|exit
ทางเข้า|thaang-khâo|Eingang|entrance
ห้องน้ำ|hâwng-náam|Toilette|toilet
ชาย|chaai|Herren|men
หญิง|yǐng|Damen|women
ผลัก|phlàk|drücken|push
ดึง|dʉng|ziehen|pull
เปิด|pə̀ət|offen|open
ปิด|pìt|geschlossen|closed
หยุด|yùt|Halt|stop
ห้ามเข้า|hâam-khâo|kein Zutritt|no entry
อันตราย|an-tà-raai|Gefahr|danger
ร้านอาหาร|ráan-aa-hǎan|Restaurant|restaurant
ตลาด|tà-làat|Markt|market
ธนาคาร|thá-naa-khaan|Bank|bank
โรงพยาบาล|roong-phá-yaa-baan|Krankenhaus|hospital`) },
{ t:["Zahlen","Numbers"], n:["Thai hat eigene Ziffern; du siehst sie auf Geldscheinen und Behördenschildern. 20 heißt yîi-sìp, und die 1 am Ende heißt èt: 21 = yîi-sìp-èt.","Thai has its own digits; you see them on banknotes and official signs. 20 is yîi-sìp, and a final 1 is èt: 21 = yîi-sìp-èt."], i:[["๐","ศูนย์","sǔun","0"],["๑","หนึ่ง","nʉ̀ng","1"],["๒","สอง","sǎwng","2"],["๓","สาม","sǎam","3"],["๔","สี่","sìi","4"],["๕","ห้า","hâa","5"],["๖","หก","hòk","6"],["๗","เจ็ด","jèt","7"],["๘","แปด","pàet","8"],["๙","เก้า","kâao","9"],["๑๐","สิบ","sìp","10"],["๒๐","ยี่สิบ","yîi-sìp","20"],["๒๑","ยี่สิบเอ็ด","yîi-sìp-èt","21"],["๑๐๐","หนึ่งร้อย","nʉ̀ng-ráawy","100"]].map(([d,w,r,n]) => ({ id:"th:n:"+n, kind:"word", show:d, say:w, roman:w+" · "+r, de:n, en:n })) }
];

T.units = [
{ t:["Kennenlernen","Getting to know you"], n:["Verben ändern sich nie: keine Beugung, keine Zeiten, kein Plural. Höflich wird der Satz durch ครับ (Mann) oder ค่ะ (Frau), in Fragen คะ. „Sein“ heißt เป็น vor Personen und Berufen, คือ beim Erklären.","Verbs never change: no endings, no tenses, no plural. ครับ (man) or ค่ะ (woman) makes a sentence polite, คะ in questions. “To be” is เป็น for who someone is, คือ when you explain what something is."], i:sents(1,`{i}|ชื่อ|{n}|{p}#{i} chʉ̂ʉ {n} {p}#Ich heiße {n}.#My name is {n}.
คุณ|ชื่อ|อะไร|{q}#khun chʉ̂ʉ à-rai {q}#Wie heißen Sie?#What is your name?
ยินดี|ที่|ได้|รู้จัก|{p}#yin-dii thîi dâai rúu-jàk {p}#Freut mich, Sie kennenzulernen.#Nice to meet you.
คุณ|มา|จาก|ไหน|{q}#khun maa jàak nǎi {q}#Woher kommen Sie?#Where are you from?
เขา|เป็น|คน|ไทย|{p}#khǎo pen khon thai {p}#Er / sie ist Thai.#He / she is Thai.
นี่|คือ|เพื่อน|ของ|{i}|{p}#nîi khʉʉ phʉ̂an khǎwng {i} {p}#Das ist mein Freund / meine Freundin.#This is my friend.
{i}|พูด|ไทย|ได้|นิดหน่อย|{p}#{i} phûut thai dâai nít-nàwy {p}#Ich spreche ein bisschen Thai.#I speak a little Thai.`) },
{ t:["Fragen und Verneinen","Questions and negatives"], n:["ไหม am Satzende macht eine Ja-Nein-Frage. Fragewörter bleiben dort, wo die Antwort stünde. ไม่ verneint Verben, ไม่ใช่ verneint Hauptwörter. „Ja“ sagt man, indem man das Verb wiederholt.","ไหม at the end makes a yes-no question. Question words stay where the answer would be. ไม่ negates verbs, ไม่ใช่ negates nouns. You say “yes” by repeating the verb."], i:sents(2,`คุณ|สบายดี|ไหม|{q}#khun sà-baai-dii mǎi {q}#Geht es Ihnen gut?#Are you well?
{i}|ไม่|เข้าใจ|{p}#{i} mâi khâo-jai {p}#Ich verstehe nicht.#I do not understand.
{i}|ไม่|ใช่|คน|ไทย|{p}#{i} mâi châi khon thai {p}#Ich bin nicht Thai.#I am not Thai.
อัน|นี้|คือ|อะไร|{q}#an níi khʉʉ à-rai {q}#Was ist das hier?#What is this?
ใคร|โทร|มา|{q}#khrai thoo maa {q}#Wer hat angerufen?#Who called?
ร้าน|เปิด|กี่|โมง|{q}#ráan pə̀ət kìi moong {q}#Um wie viel Uhr öffnet der Laden?#What time does the shop open?
ทำไม|เขา|ไม่|มา|{q}#tham-mai khǎo mâi maa {q}#Warum kommt er / sie nicht?#Why is he / she not coming?`) },
{ t:["Im Restaurant","In a restaurant"], n:["Beim Zählen braucht jedes Ding ein Zählwort: Ding + Zahl + Zählwort. จาน für Teller, ขวด für Flaschen, แก้ว für Gläser, คน für Menschen, ตัว für Tiere. ขอ = „ich hätte gern“.","Counting needs a classifier: thing + number + classifier. จาน for plates, ขวด for bottles, แก้ว for glasses, คน for people, ตัว for animals. ขอ = “may I have”."], i:sents(3,`ขอ|ข้าวผัด|หนึ่ง|จาน|{p}#khǎw khâao-phàt nʉ̀ng jaan {p}#Einen Teller gebratenen Reis, bitte.#One plate of fried rice, please.
ขอ|น้ำ|สอง|ขวด|{p}#khǎw náam sǎwng khùat {p}#Zwei Flaschen Wasser, bitte.#Two bottles of water, please.
ไม่|ใส่|น้ำตาล|{p}#mâi sài nám-taan {p}#Ohne Zucker, bitte.#No sugar, please.
{i}|แพ้|ถั่ว|{p}#{i} pháe thùa {p}#Ich bin allergisch gegen Nüsse.#I am allergic to nuts.
มี|เมนู|ภาษา|อังกฤษ|ไหม|{q}#mii mee-nuu phaa-sǎa ang-krìt mǎi {q}#Haben Sie eine englische Speisekarte?#Do you have an English menu?
เด็ก|กิน|เผ็ด|ไม่|ได้|{p}#dèk kin phèt mâi dâai {p}#Das Kind kann nicht scharf essen.#The child cannot eat spicy food.
เก็บ|เงิน|ด้วย|{p}#kèp ngən dûai {p}#Zahlen, bitte.#The bill, please.`) },
{ t:["Einkaufen","Shopping"], n:["Eigenschaften stehen hinter dem Hauptwort und brauchen kein „ist“: แพง allein heißt schon „es ist teuer“. ไป oder ไปหน่อย dahinter heißt „zu“.","Adjectives follow the noun and need no “is”: แพง alone already means “it is expensive”. ไป or ไปหน่อย after it means “too”."], i:sents(4,`อัน|นี้|ราคา|เท่าไหร่|{q}#an níi raa-khaa thâo-rài {q}#Was kostet das?#How much is this?
แพง|ไป|หน่อย|{p}#phaeng pai nàwy {p}#Das ist etwas zu teuer.#That is a bit too expensive.
ลด|ได้|ไหม|{q}#lót dâai mǎi {q}#Geht es günstiger?#Can you lower the price?
มี|สี|อื่น|ไหม|{q}#mii sǐi ʉ̀ʉn mǎi {q}#Gibt es eine andere Farbe?#Is there another colour?
เอา|อัน|นี้|{p}#ao an níi {p}#Ich nehme das hier.#I will take this one.
ไม่|เอา|ถุง|{p}#mâi ao thǔng {p}#Keine Tüte, bitte.#No bag, please.
จ่าย|ด้วย|บัตร|ได้|ไหม|{q}#jàai dûai bàt dâai mǎi {q}#Kann ich mit Karte zahlen?#Can I pay by card?`) },
{ t:["Taxi und Wege","Taxi and directions"], n:["ช่วย … ด้วย oder ช่วย … หน่อย macht aus einem Befehl eine Bitte. Ort und Richtung folgen direkt auf das Verb, ohne „nach“: ไปสยาม.","ช่วย … ด้วย or ช่วย … หน่อย turns an order into a request. Place and direction follow the verb directly, without “to”: ไปสยาม."], i:sents(5,`ไป|สยาม|{p}#pai sà-yǎam {p}#Zum Siam, bitte.#To Siam, please.
ช่วย|เปิด|มิเตอร์|ด้วย|{p}#chûai pə̀ət mí-tə̂ə dûai {p}#Bitte schalten Sie das Taxameter ein.#Please turn on the meter.
เลี้ยว|ซ้าย|ที่|ไฟแดง|{p}#líao sáai thîi fai-daeng {p}#An der Ampel links, bitte.#Turn left at the lights, please.
ตรง|ไป|เรื่อยๆ|{p}#trong pai rʉ̂ai-rʉ̂ai {p}#Immer geradeaus, bitte.#Keep going straight, please.
จอด|หน้า|ร้าน|นี้|{p}#jàwt nâa ráan níi {p}#Halten Sie bitte vor diesem Laden.#Please stop in front of this shop.
ใช้|เวลา|นาน|เท่าไหร่|{q}#chái wee-laa naan thâo-rài {q}#Wie lange dauert es?#How long does it take?
วันนี้|รถ|ติด|มาก|{p}#wan-níi rót tìt mâak {p}#Heute ist viel Stau.#The traffic is bad today.`) },
{ t:["Zeit: war, ist, wird","Time: past, present, future"], n:["Zeit zeigen kleine Wörter: จะ vor dem Verb = Zukunft, กำลัง … อยู่ = gerade dabei, แล้ว am Ende = schon geschehen, ยังไม่ได้ = noch nicht. Oft reicht „gestern“ oder „morgen“.","Small words show time: จะ before the verb = future, กำลัง … อยู่ = right now, แล้ว at the end = already, ยังไม่ได้ = not yet. Often “yesterday” or “tomorrow” is enough."], i:sents(6,`ตอนนี้|กี่|โมง|แล้ว|{q}#tawn-níi kìi moong láeo {q}#Wie spät ist es jetzt?#What time is it now?
เมื่อวาน|{i}|ไป|ตลาด|{p}#mʉ̂a-waan {i} pai tà-làat {p}#Gestern war ich auf dem Markt.#Yesterday I went to the market.
พรุ่งนี้|{i}|จะ|ไป|เชียงใหม่|{p}#phrûng-níi {i} jà pai chiang-mài {p}#Morgen fahre ich nach Chiang Mai.#Tomorrow I will go to Chiang Mai.
{i}|กำลัง|ทำงาน|อยู่|{p}#{i} kam-lang tham-ngaan yùu {p}#Ich arbeite gerade.#I am working right now.
{i}|กิน|ข้าว|แล้ว|{p}#{i} kin khâao láeo {p}#Ich habe schon gegessen.#I have already eaten.
{i}|ยัง|ไม่|ได้|กิน|ข้าว|{p}#{i} yang mâi dâai kin khâao {p}#Ich habe noch nicht gegessen.#I have not eaten yet.
แล้ว|เจอ|กัน|พรุ่งนี้|{p}#láeo jəə kan phrûng-níi {p}#Bis morgen!#See you tomorrow!`) },
{ t:["Wollen, müssen, können","Want, must, can"], n:["Vor dem Verb: อยาก = möchte, ต้อง = muss. Dahinter: ได้ = es geht oder ist erlaubt, เป็น = ich habe es gelernt. Vergleiche: ดีกว่า besser, ดีที่สุด am besten.","Before the verb: อยาก = would like, ต้อง = must. After it: ได้ = possible or allowed, เป็น = I have learnt how. Comparing: ดีกว่า better, ดีที่สุด best."], i:sents(7,`{i}|อยาก|เรียน|ภาษา|ไทย|{p}#{i} yàak rian phaa-sǎa thai {p}#Ich möchte Thai lernen.#I want to learn Thai.
{i}|ต้อง|กลับ|บ้าน|แล้ว|{p}#{i} tâwng klàp bâan láeo {p}#Ich muss jetzt nach Hause.#I have to go home now.
{i}|ขับ|รถ|ไม่|เป็น|{p}#{i} khàp rót mâi pen {p}#Ich kann nicht Auto fahren (nie gelernt).#I cannot drive (never learnt).
จอด|รถ|ที่|นี่|ได้|ไหม|{q}#jàwt rót thîi nîi dâai mǎi {q}#Darf man hier parken?#Can I park here?
{i}|คิดว่า|อัน|นี้|ดี|กว่า|{p}#{i} khít-wâa an níi dii kwàa {p}#Ich finde, das hier ist besser.#I think this one is better.
ร้าน|นี้|อร่อย|ที่สุด|{p}#ráan níi à-ràwy thîi-sùt {p}#Dieses Lokal ist das beste.#This place has the best food.
ช่วย|พูด|อีก|ครั้ง|ได้|ไหม|{q}#chûai phûut ìik khráng dâai mǎi {q}#Können Sie das noch einmal sagen?#Could you say that again?`) },
{ t:["Gesundheit und Notfall","Health and emergencies"], n:["ปวด + Körperteil für Schmerzen innen (ปวดหัว, ปวดท้อง), เจ็บ für Wunden. Notruf Krankenwagen in Thailand: 1669, Touristenpolizei: 1155.","ปวด + body part for aches (ปวดหัว, ปวดท้อง), เจ็บ for wounds. Ambulance in Thailand: 1669, tourist police: 1155."], i:sents(8,`{i}|ไม่|สบาย|{p}#{i} mâi sà-baai {p}#Ich bin krank.#I am not well.
{i}|ปวด|ท้อง|มาก|{p}#{i} pùat tháwng mâak {p}#Ich habe starke Bauchschmerzen.#I have a bad stomach ache.
ลูก|มี|ไข้|สูง|{p}#lûuk mii khâi sǔung {p}#Mein Kind hat hohes Fieber.#My child has a high fever.
ช่วย|เรียก|รถพยาบาล|ด้วย|{p}#chûai rîak rót-phá-yaa-baan dûai {p}#Bitte rufen Sie einen Krankenwagen.#Please call an ambulance.
โรงพยาบาล|อยู่|ที่ไหน|{q}#roong-phá-yaa-baan yùu thîi-nǎi {q}#Wo ist das Krankenhaus?#Where is the hospital?
ยา|นี้|กิน|วัน|ละ|กี่|ครั้ง|{q}#yaa níi kin wan lá kìi khráng {q}#Wie oft am Tag nimmt man diese Medizin?#How many times a day do I take this medicine?`) },
{ t:["Kind und Zuhause","Child and home"], n:["ให้ nach dem Verb heißt „für jemanden“: ซ่อมให้ = für mich reparieren. ตอน steht vor Tageszeiten: ตอนเช้า morgens, ตอนบ่าย nachmittags, ตอนเย็น abends.","ให้ after a verb means “for someone”: ซ่อมให้ = repair for me. ตอน goes before times of day: ตอนเช้า morning, ตอนบ่าย afternoon, ตอนเย็น evening."], i:sents(9,`วันนี้|ลูก|กิน|ข้าว|ดี|ไหม|{q}#wan-níi lûuk kin khâao dii mǎi {q}#Hat mein Kind heute gut gegessen?#Did my child eat well today?
เลิก|เรียน|กี่|โมง|{q}#lə̂ək rian kìi moong {q}#Wann ist die Schule aus?#What time does school finish?
{i}|จะ|มา|รับ|ลูก|ตอน|บ่าย|{p}#{i} jà maa ráp lûuk tawn bàai {p}#Ich hole mein Kind am Nachmittag ab.#I will pick up my child in the afternoon.
ลูก|หลับ|แล้ว|{p}#lûuk làp láeo {p}#Das Kind schläft schon.#The child is already asleep.
แอร์|เสีย|{p}#ae sǐa {p}#Die Klimaanlage ist kaputt.#The air conditioning is broken.
ช่วย|ซ่อม|ให้|หน่อย|ได้|ไหม|{q}#chûai sâwm hâi nàwy dâai mǎi {q}#Können Sie das bitte für mich reparieren?#Could you repair it for me?`) },
{ t:["Sätze verbinden","Joining sentences"], n:["แต่ aber, เพราะ weil, ถ้า wenn, ที่ der / die / das (Relativsatz). Die Wortstellung bleibt immer gleich. นะ am Ende macht den Satz freundlich.","แต่ but, เพราะ because, ถ้า if, ที่ who / which. The word order never changes. นะ at the end makes it friendly."], i:sents(10,`{i}|ชอบ|อาหาร|ไทย|แต่|ไม่|กิน|เผ็ด|{p}#{i} châwp aa-hǎan thai tàe mâi kin phèt {p}#Ich mag thailändisches Essen, aber nicht scharf.#I like Thai food, but not spicy.
{i}|ไม่|ไป|เพราะ|ฝน|ตก|{p}#{i} mâi pai phráw fǒn tòk {p}#Ich gehe nicht, weil es regnet.#I am not going because it is raining.
ถ้า|ว่าง|โทร|มา|นะ|{q}#thâa wâang thoo maa ná {q}#Ruf an, wenn du Zeit hast.#Call me if you are free.
คน|ที่|นั่ง|ตรงนั้น|คือ|เพื่อน|{i}|{p}#khon thîi nâng trong-nán khʉʉ phʉ̂an {i} {p}#Die Person, die dort sitzt, ist mein Freund / meine Freundin.#The person sitting over there is my friend.
ถึง|บ้าน|แล้ว|บอก|ด้วย|นะ|{q}#thʉ̌ng bâan láeo bàwk dûai ná {q}#Sag Bescheid, wenn du zu Hause bist.#Let me know when you are home.
{i}|เรียน|ภาษา|ไทย|มา|หนึ่ง|ปี|แล้ว|{p}#{i} rian phaa-sǎa thai maa nʉ̀ng pii láeo {p}#Ich lerne seit einem Jahr Thai.#I have been learning Thai for a year.`) }
];
T.tones = { mid:["mittel →","mid →"], low:["tief ↓","low ↓"], falling:["fallend ↘","falling ↘"], high:["hoch ↑","high ↑"], rising:["steigend ↗","rising ↗"] };
T.cls = { M:["Mittelklasse","middle class"], H:["Hochklasse","high class"], L:["Tiefklasse","low class"] };
T.names = { daniel:["แดเนียล","daen-nîan"], vanessa:["วาเนสซ่า","waa-nées-sâa"] };
T.count = C.length;
window.THAI = T;
})();
