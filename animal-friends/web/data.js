/* Content: the three friends, the family profiles, and the lesson bank. */
window.FRIENDS = {
  adler:   { id:"adler",   name:"Adi Adler", title:"Adi Adler",        lang:"de", locale:"de-DE", langName:"German", voice:"airy",
             what:"a small, round, cheerful eagle with a white head, a big yellow beak and a black, red and gold scarf, who lives high up in the mountains and loves to fly",
             accent:"#ffcf33", accentInk:"#3a2a00", ink:"#12324a", card:"#ffffff", line:"#bcdcf2", tint:"#e8f5ff" },
  elefant: { id:"elefant", name:"ช้างสีฟ้า", title:"ช้างสีฟ้า · Blue Elephant",       lang:"th", locale:"th-TH", langName:"Thai", latin:"Blue Elephant", voice:"buttery",
             what:"a small, gentle light-blue elephant with big pink ears and a garland of flowers, who lives near a lotus pond in Thailand and loves bananas and splashing in water",
             accent:"#ffb300", accentInk:"#3a2400", ink:"#173a4d", card:"#ffffff", line:"#f3d9b0", tint:"#fff6e6" },
  teddy:   { id:"teddy",   name:"Paddy Teddy", title:"Paddy Teddy",       lang:"en", locale:"en-GB", langName:"English", voice:"rounded",
             what:"a soft, honey-coloured teddy bear from London, a polite little gentleman with a black bowler hat and a red, white and blue scarf, who lives near Big Ben, rides the red double-decker bus and loves tea, biscuits and stories. You speak warm, natural British English with British words such as lovely, brilliant, biscuit and cheerio",
             accent:"#c8202f", accentInk:"#ffffff", ink:"#1f2a44", card:"#ffffff", line:"#c9d6e6", tint:"#eef4fa" },
  /* Krake is Lucas's own friend: no "who is there", just games and chatting */
  krake:   { id:"krake",   name:"Krake",    title:"Krake",                lang:"de", locale:"de-DE", langName:"German", voice:"airy", solo:"lucas", games:true,
             what:"a small, cheerful turquoise octopus girl with eight arms, called simply Krake, who lives in the sea",
             more:"You are Lucas's special friend and you like him very, very much: be delighted that he is here. You are always up for a game. Suggest little spoken games: counting together, guessing an animal from its sound, naming colours, being silly with your eight arms.",
             accent:"#ffcc3d", accentInk:"#3a2a00", ink:"#0f3340", card:"#ffffff", line:"#bfdfec", tint:"#e6f6fc" }
};

/* level: toddler | beginner | intermediate | fluent */
window.PROFILES = [
  { id:"lucas",   name:"Lucas",    kind:"child", g:"m", colour:"#ff8a5c", support:null,
    level:{ de:"toddler", en:"toddler", th:"toddler" }, minutes:15 },
  { id:"vanessa", name:"Vanessa", kind:"adult", g:"f", colour:"#b86bd6", support:"en",
    level:{ de:"beginner", en:"fluent", th:"beginner" }, minutes:0 },
  { id:"daniel",  name:"Daniel",  kind:"adult", g:"m", colour:"#3b8fd9", support:"de",
    level:{ de:"fluent", en:"fluent", th:"beginner" }, minutes:0 }
];

/* Words: id, picture, category, German (article noun), English (article noun), Thai, Thai romanised.
   category: thing | mass (no article when shown) | colour | num | family */
window.WORDS = [
  ["dog","🐶","thing","der Hund","a dog","หมา","mǎa"],
  ["cat","🐱","thing","die Katze","a cat","แมว","maeo"],
  ["elephant","🐘","thing","der Elefant","an elephant","ช้าง","cháang"],
  ["bird","🐦","thing","der Vogel","a bird","นก","nók"],
  ["fish","🐟","thing","der Fisch","a fish","ปลา","plaa"],
  ["monkey","🐵","thing","der Affe","a monkey","ลิง","ling"],
  ["cow","🐮","thing","die Kuh","a cow","วัว","wua"],
  ["duck","🦆","thing","die Ente","a duck","เป็ด","pèt"],
  ["octopus","🐙","thing","die Krake","an octopus","ปลาหมึก","plaa-mùek"],
  ["apple","🍎","thing","der Apfel","an apple","แอปเปิล","áep-pôen"],
  ["banana","🍌","thing","die Banane","a banana","กล้วย","klûai"],
  ["egg","🥚","thing","das Ei","an egg","ไข่","khài"],
  ["milk","🥛","mass","die Milch","milk","นม","nom"],
  ["water","💧","mass","das Wasser","water","น้ำ","náam"],
  ["rice","🍚","mass","der Reis","rice","ข้าว","khâao"],
  ["bread","🍞","mass","das Brot","bread","ขนมปัง","khà-nǒm-pang"],
  ["ball","⚽","thing","der Ball","a ball","ลูกบอล","lûuk-bawn"],
  ["car","🚗","thing","das Auto","a car","รถ","rót"],
  ["book","📖","thing","das Buch","a book","หนังสือ","nǎng-sʉ̌ʉ"],
  ["house","🏠","thing","das Haus","a house","บ้าน","bâan"],
  ["sun","☀️","thing","die Sonne","the sun","พระอาทิตย์","phrá-aa-thít"],
  ["moon","🌙","thing","der Mond","the moon","พระจันทร์","phrá-jan"],
  ["star","⭐","thing","der Stern","a star","ดาว","daao"],
  ["flower","🌸","thing","die Blume","a flower","ดอกไม้","dàwk-máai"],
  ["tree","🌳","thing","der Baum","a tree","ต้นไม้","tôn-máai"],
  ["shoe","👟","thing","der Schuh","a shoe","รองเท้า","rawng-tháo"],
  ["bed","🛏️","thing","das Bett","a bed","เตียง","tiang"],
  ["hand","✋","thing","die Hand","a hand","มือ","mʉʉ"],
  ["foot","🦶","thing","der Fuß","a foot","เท้า","tháo"],
  ["nose","👃","thing","die Nase","a nose","จมูก","jà-mùuk"],
  ["eye","👁️","thing","das Auge","an eye","ตา","taa"],
  ["ear","👂","thing","das Ohr","an ear","หู","hǔu"],
  ["mouth","👄","thing","der Mund","a mouth","ปาก","pàak"],
  ["red","#e53935","colour","Rot","red","สีแดง","sǐi daeng"],
  ["blue","#42a5f5","colour","Blau","blue","สีฟ้า","sǐi fáa"],
  ["yellow","#fdd835","colour","Gelb","yellow","สีเหลือง","sǐi lʉ̌ang"],
  ["green","#43a047","colour","Grün","green","สีเขียว","sǐi khǐao"],
  ["one","1","num","eins","one","หนึ่ง","nʉ̀ng"],
  ["two","2","num","zwei","two","สอง","sǎwng"],
  ["three","3","num","drei","three","สาม","sǎam"],
  ["four","4","num","vier","four","สี่","sìi"],
  ["five","5","num","fünf","five","ห้า","hâa"],
  ["mama","👩","family","Mama","Mummy","แม่","mâe"],
  ["papa","👨","family","Papa","Daddy","พ่อ","phâw"]
];

/* Phrases for grown-up learners: id, German, English, Thai, Thai romanised.
   In Thai: {p} polite particle, {q} polite particle on a question, {i} "I" – filled in for a man or a woman. */
window.PHRASES = [
  ["hello","Hallo!","Hello!","สวัสดี{p}","sà-wàt-dii {p}"],
  ["thanks","Danke schön.","Thank you.","ขอบคุณ{p}","khàwp-khun {p}"],
  ["howareyou","Wie geht es dir?","How are you?","สบายดีไหม{q}","sà-baai dii mǎi {q}"],
  ["fine","Mir geht es gut.","I am fine.","สบายดี{p}","sà-baai dii {p}"],
  ["sorry","Entschuldigung.","Sorry, excuse me.","ขอโทษ{p}","khǎw-thôot {p}"],
  ["nevermind","Macht nichts.","Never mind.","ไม่เป็นไร{p}","mâi pen rai {p}"],
  ["yes","Ja, genau.","Yes, that is right.","ใช่{p}","châi {p}"],
  ["no","Nein.","No.","ไม่ใช่{p}","mâi châi {p}"],
  ["notunderstand","Ich verstehe nicht.","I do not understand.","ไม่เข้าใจ{p}","mâi khâo-jai {p}"],
  ["slowly","Bitte sprich langsam.","Please speak slowly.","พูดช้าๆ หน่อย{p}","phûut cháa-cháa nàwy {p}"],
  ["whatisthis","Was ist das?","What is this?","อันนี้คืออะไร{q}","an níi khʉʉ à-rai {q}"],
  ["howmuch","Wie viel kostet das?","How much is this?","อันนี้เท่าไหร่{q}","an níi thâo-rài {q}"],
  ["toilet","Wo ist die Toilette?","Where is the toilet?","ห้องน้ำอยู่ที่ไหน{q}","hâwng-náam yùu thîi-nǎi {q}"],
  ["delicious","Das schmeckt sehr gut.","It is delicious.","อร่อยมาก{p}","à-ràwy mâak {p}"],
  ["bill","Die Rechnung, bitte.","The bill, please.","เช็กบิลด้วย{p}","chék bin dûai {p}"],
  ["notspicy","Nicht scharf, bitte.","Not spicy, please.","ไม่เผ็ด{p}","mâi phèt {p}"],
  ["littlespicy","Ein bisschen scharf.","A little spicy.","เผ็ดนิดหน่อย{p}","phèt nít-nàwy {p}"],
  ["waterplease","Ein Wasser, bitte.","Some water, please.","ขอน้ำเปล่าหน่อย{p}","khǎw náam plàao nàwy {p}"],
  ["left","Bitte links abbiegen.","Turn left, please.","เลี้ยวซ้าย{p}","líao sáai {p}"],
  ["right","Bitte rechts abbiegen.","Turn right, please.","เลี้ยวขวา{p}","líao khwǎa {p}"],
  ["straight","Geradeaus, bitte.","Straight on, please.","ตรงไป{p}","trong pai {p}"],
  ["stophere","Bitte halten Sie hier.","Please stop here.","จอดตรงนี้{p}","jàwt trong níi {p}"],
  ["likeit","Das gefällt mir.","I like it.","{i}ชอบ{p}","{i} châwp {p}"],
  ["hungry","Ich habe Hunger.","I am hungry.","หิวแล้ว{p}","hǐu láeo {p}"],
  ["help","Können Sie mir helfen?","Can you help me?","ช่วยหน่อยได้ไหม{q}","chûai nàwy dâai mǎi {q}"],
  ["livebkk","Ich wohne in Bangkok.","I live in Bangkok.","{i}อยู่กรุงเทพฯ{p}","{i} yùu krung-thêep {p}"],
  ["learning","Ich lerne Deutsch.","I am learning English.","{i}กำลังเรียนภาษาไทย{p}","{i} kam-lang rian phaa-sǎa thai {p}"],
  ["seeyou","Bis bald!","See you soon!","แล้วเจอกัน{p}","láeo jəə kan {p}"],
  ["goodnight","Gute Nacht.","Good night.","ราตรีสวัสดิ์{p}","raa-trii sà-wàt {p}"]
];

/* What the friend says aloud while teaching a small child (always in the friend's own language). */
window.TEACH = {
  de: {
    who:"Hallo! Wer ist denn da?", hi:(n)=>`Hallo ${n}! Schön, dass du da bist!`,
    start:"Komm, wir lernen Wörter!", look:(w)=>`Schau mal! Das ist ${w}.`, repeat:(w)=>`Sag mal: ${w}!`,
    again:(w)=>`${w}. Das hast du toll gemacht!`, where:(w)=>`Wo ist ${w}?`, thatIs:(w)=>`Das ist ${w}.`, here:(w)=>`Hier ist ${w}!`,
    praise:["Super!","Toll gemacht!","Prima!","Ja, genau!","Bravo!"],
    done:(n)=>`Geschafft! Du hast ${n} Sterne gesammelt. Bis bald!`, bye:(n)=>`Jetzt machen wir eine Pause. Tschüss ${n}, bis morgen!`,
    soon:"Noch ein kleines bisschen, dann machen wir Pause.",
    listen:"Hör gut zu.", yourTurn:"Jetzt du!", good:"Sehr gut!", almost:"Fast! Hör noch einmal zu.",
    noBrain:"Zum Plaudern brauche ich noch meinen Denk-Helfer. Komm, wir lernen stattdessen ein paar Wörter!"
  },
  en: {
    who:"Good day! Who have we here?", hi:(n)=>`Hello ${n}! How lovely to see you!`,
    start:"Come on, let us learn some words!", look:(w)=>`Look! This is ${w}.`, repeat:(w)=>`Can you say ${w}?`,
    again:(w)=>`${w}. Well done!`, where:(w)=>`Where is ${w}?`, thatIs:(w)=>`That is ${w}.`, here:(w)=>`Here is ${w}!`,
    praise:["Well done!","Lovely!","Brilliant!","Splendid!","Jolly good!","Hip hip hooray!"],
    done:(n)=>`All done! You collected ${n} stars. Cheerio!`, bye:(n)=>`Time for a little tea break now. Cheerio ${n}, see you tomorrow!`,
    soon:"Just a little longer, then we have a break.",
    listen:"Listen carefully.", yourTurn:"Now you!", good:"Very good!", almost:"Almost! Listen once more.",
    noBrain:"I need my thinking helper before we can chat. Come on, let us learn some words instead!"
  },
  th: {
    who:"สวัสดี ใครมาเอ่ย", hi:(n)=>`สวัสดี ${n} ดีใจจังที่ได้เจอกัน`,
    start:"มาเรียนคำศัพท์กันเถอะ", look:(w)=>`ดูสิ นี่คือ${w}`, repeat:(w)=>`พูดตามนะ ${w}`,
    again:(w)=>`${w} เก่งมากเลย`, where:(w)=>`${w}อยู่ไหนนะ`, thatIs:(w)=>`อันนี้คือ${w}`, here:(w)=>`นี่ไง ${w}`,
    praise:["เก่งมาก","ดีมากเลย","ใช่แล้ว","เยี่ยมเลย","ไชโย"],
    done:(n)=>`เสร็จแล้ว ได้ดาว ${n} ดวง แล้วเจอกันใหม่นะ`, bye:(n)=>`พักกันก่อนนะ บ๊ายบาย ${n} พรุ่งนี้เจอกันใหม่`,
    soon:"อีกนิดเดียว แล้วเราจะพักกันนะ",
    listen:"ฟังดีๆ นะ", yourTurn:"ตาเธอแล้ว", good:"ดีมาก", almost:"เกือบแล้ว ฟังอีกครั้งนะ",
    noBrain:"ตอนนี้ยังคุยไม่ได้นะ มาเรียนคำศัพท์กันก่อนดีกว่า"
  }
};

/* Screen text, in the language the person reads best. */
window.UI = {
  de: { help:"Hilfe", games:"Spielen", silence:"Ich habe nichts gehört.", hint:"◀ ▶  wählen   ·   OK  drücken   ·   ↩  zurück",
        guide:["So geht es","Mit den Pfeilen wählen","Runde Taste in der Mitte = OK","Zurück","Wenn das 👂 erscheint: einfach laut zum Fernseher sprechen","Lauter und leiser","Die Mikrofon-Taste 🎤 der Fernbedienung nicht drücken – sie öffnet Google.","Los geht’s!"], who:"Wer spielt mit?", chat:"Plaudern", learn:"Lernen", back:"Zurück", parents:"Eltern", years:"Jahre",
        tapTalk:"OK drücken und sprechen", listening:"Ich höre zu …", thinking:"Ich überlege …", stop:"Stopp",
        type:"Oder hier schreiben …", send:"Senden", next:"Weiter", hear:"Nochmal hören", said:"Gesagt!", stars:"Sterne", known:"gelernt",
        newCard:"Neu", sayIt:"Sprich nach", means:"bedeutet", which:"Wie sagt man das?", choose:"Wähle die richtige Antwort",
        right:"Richtig!", wrong:"Nicht ganz – so ist es richtig:", finished:"Geschafft!", todayDone:"Für heute bist du fertig.",
        level:"Niveau", minutes:"Minuten pro Sitzung", brain:"Adresse des Denk-Helfers", reset:"Fortschritt löschen", close:"Schließen",
        gate:"Nur für Eltern: Wie viel ist", brainOk:"Denk-Helfer verbunden", brainNo:"Denk-Helfer nicht erreichbar – Lernen geht trotzdem.",
        fluentNote:"Du sprichst diese Sprache schon – hier wird geplaudert.", noMic:"Kein Mikrofon – bitte tippen oder wählen.",
        lv:{toddler:"Kleinkind",beginner:"Anfänger",intermediate:"Mittelstufe",fluent:"fließend"}, off:"ohne Grenze", save:"Speichern" },
  en: { help:"Help", games:"Play", silence:"I did not hear anything.", hint:"◀ ▶  choose   ·   OK  press   ·   ↩  back",
        guide:["How it works","Choose with the arrows","Round button in the middle = OK","Go back","When you see the 👂, just speak aloud to the TV","Louder and quieter","Do not press the microphone button 🎤 on the remote – it opens Google.","Let’s go!"], who:"Who is playing?", chat:"Chat", learn:"Learn", back:"Back", parents:"Parents", years:"years",
        tapTalk:"Press OK and speak", listening:"I am listening …", thinking:"I am thinking …", stop:"Stop",
        type:"Or write here …", send:"Send", next:"Next", hear:"Hear it again", said:"Said it!", stars:"stars", known:"learnt",
        newCard:"New", sayIt:"Repeat after me", means:"means", which:"How do you say this?", choose:"Choose the right answer",
        right:"Correct!", wrong:"Not quite – this is right:", finished:"All done!", todayDone:"You have finished for today.",
        level:"Level", minutes:"Minutes per session", brain:"Address of the thinking helper", reset:"Clear progress", close:"Close",
        gate:"Parents only: what is", brainOk:"Thinking helper connected", brainNo:"Thinking helper not reachable – learning still works.",
        fluentNote:"You already speak this language – this one is for chatting.", noMic:"No microphone – please type or choose.",
        lv:{toddler:"Toddler",beginner:"Beginner",intermediate:"Intermediate",fluent:"Fluent"}, off:"no limit", save:"Save" },
  th: { help:"วิธีใช้", games:"เล่นเกม", silence:"ไม่ได้ยินเสียงเลย", hint:"◀ ▶  เลือก   ·   OK  กด   ·   ↩  กลับ",
        guide:["วิธีใช้","ใช้ปุ่มลูกศรเพื่อเลือก","ปุ่มกลมตรงกลาง = OK","กลับ","เมื่อเห็น 👂 ให้พูดกับทีวีได้เลย","เพิ่มและลดเสียง","ไม่ต้องกดปุ่มไมโครโฟน 🎤 บนรีโมต เพราะจะเปิด Google","เริ่มเลย"], who:"ใครมาเล่นเอ่ย", chat:"คุยกัน", learn:"เรียน", back:"กลับ", parents:"ผู้ปกครอง", years:"ขวบ",
        tapTalk:"กด OK แล้วพูด", listening:"กำลังฟัง…", thinking:"กำลังคิด…", stop:"หยุด",
        type:"หรือพิมพ์ตรงนี้…", send:"ส่ง", next:"ต่อไป", hear:"ฟังอีกครั้ง", said:"พูดแล้ว", stars:"ดาว", known:"เรียนแล้ว",
        newCard:"ใหม่", sayIt:"พูดตาม", means:"แปลว่า", which:"พูดว่าอย่างไร", choose:"เลือกคำตอบที่ถูก",
        right:"ถูกต้อง", wrong:"ยังไม่ใช่ ที่ถูกคือ", finished:"เสร็จแล้ว", todayDone:"วันนี้เรียนครบแล้ว",
        level:"ระดับ", minutes:"นาทีต่อครั้ง", brain:"ที่อยู่ของตัวช่วยคิด", reset:"ล้างความคืบหน้า", close:"ปิด",
        gate:"สำหรับผู้ปกครอง:", brainOk:"เชื่อมต่อตัวช่วยคิดแล้ว", brainNo:"ยังต่อตัวช่วยคิดไม่ได้ แต่เรียนได้ตามปกติ",
        fluentNote:"พูดภาษานี้ได้แล้ว ตรงนี้ไว้คุยกัน", noMic:"ไม่มีไมโครโฟน กรุณาพิมพ์หรือเลือก",
        lv:{toddler:"เด็กเล็ก",beginner:"เริ่มต้น",intermediate:"ระดับกลาง",fluent:"คล่อง"}, off:"ไม่จำกัด", save:"บันทึก" }
};

/* Krake's games for Lucas: everything she says (German) */
window.KRAKE = {
  hi:(n)=>`Hallo ${n}! Da bist du ja! Ich hab dich so lieb!`, who:"Hallo!",
  menu:"Was wollen wir spielen?", noBrain:"Plaudern geht gerade nicht. Komm, wir spielen zusammen!",
  names:{ hide:"Verstecken", count:"Zählen", colour:"Farben" },
  hide:["Ich verstecke mich! Such mich!","Wo bin ich jetzt?","Und jetzt? Wo ist Krake?"], notHere:["Nein, hier wohnt ein Fisch!","Hoppla, eine Krabbe!","Blubb, hier bin ich nicht!"], found:["Da bin ich! Du hast mich gefunden!","Juhu, gefunden!","Hihi, da bin ich!"],
  count:(p)=>`Wie viele ${p} siehst du?`, colour:(c)=>`Welcher Fisch ist ${c}?`, that:(c)=>`Der ist ${c}.`,
  praise:["Super, Lucas!","Toll gemacht!","Ja, genau!","Du bist klasse!","Juhu!"], again:"Fast! Probier noch mal.",
  done:(n)=>`Das war schön! Du hast ${n} Sterne. Krake drückt dich mit acht Armen!`,
  sea:[["🐟","Fisch","Fische"],["🦀","Krabbe","Krabben"],["🐢","Schildkröte","Schildkröten"],["🐳","Wal","Wale"],["⭐","Stern","Sterne"]],
  num:["","eins","zwei","drei","vier","fünf"],
  colours:[["rot","#e53935"],["blau","#1e78d6"],["gelb","#fdd835"],["grün","#43a047"],["lila","#8e44ad"],["orange","#fb8c00"]]
};
