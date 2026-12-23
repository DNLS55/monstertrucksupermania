/* Three original characters, drawn as vector art (sharp at any resolution).
   Shared animation hooks: .c-body (bob), .c-eye (blink), .c-pupil, .c-mouth (opens with --m), .c-wave (waving limb), .c-ear (flap). */
window.FRIEND_ART = {

adler: {
  scene: `
  <svg class="scene" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs>
      <linearGradient id="a-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc4f2"/><stop offset=".62" stop-color="#cfeeff"/><stop offset="1" stop-color="#eaf8ff"/></linearGradient>
      <linearGradient id="a-m1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fa3c4"/><stop offset="1" stop-color="#b9c8de"/></linearGradient>
      <linearGradient id="a-m2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6f86ad"/><stop offset="1" stop-color="#9fb2cf"/></linearGradient>
      <linearGradient id="a-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd46b"/><stop offset="1" stop-color="#4fa64a"/></linearGradient>
    </defs>
    <rect width="1600" height="900" fill="url(#a-sky)"/>
    <circle cx="1320" cy="150" r="70" fill="#fff3b0"/><circle cx="1320" cy="150" r="110" fill="#fff3b0" opacity=".35"/>
    <g class="cloud" fill="#fff" opacity=".95"><ellipse cx="260" cy="150" rx="110" ry="38"/><ellipse cx="330" cy="125" rx="70" ry="40"/><ellipse cx="200" cy="130" rx="60" ry="30"/></g>
    <g class="cloud slow" fill="#fff" opacity=".85"><ellipse cx="980" cy="230" rx="120" ry="34"/><ellipse cx="1040" cy="205" rx="70" ry="36"/></g>
    <path d="M-40 640 L260 300 L420 470 L600 250 L860 640 Z" fill="url(#a-m1)"/>
    <path d="M260 300 L205 365 L250 350 L275 385 L300 350 L330 380 Z M600 250 L540 325 L585 310 L610 350 L640 312 L672 350 Z" fill="#fff"/>
    <path d="M620 660 L980 260 L1180 500 L1330 360 L1660 680 Z" fill="url(#a-m2)"/>
    <path d="M980 260 L915 335 L962 318 L990 362 L1022 322 L1056 352 Z M1330 360 L1288 402 L1322 392 L1342 420 L1364 396 Z" fill="#fff"/>
    <path d="M-20 660 Q400 560 820 650 T1640 630 V900 H-20 Z" fill="url(#a-g)"/>
    <path d="M-20 760 Q500 690 1000 770 T1640 740 V900 H-20 Z" fill="#3f9440" opacity=".55"/>
    <g fill="#2f7d3b"><path d="M120 690 l28 -90 l28 90 z"/><path d="M190 705 l22 -70 l22 70 z"/><path d="M1420 690 l30 -100 l30 100 z"/><path d="M1490 700 l22 -72 l22 72 z"/></g>
    <g fill="#fff"><circle cx="420" cy="800" r="7"/><circle cx="470" cy="830" r="6"/><circle cx="1180" cy="810" r="7"/><circle cx="1240" cy="845" r="6"/></g>
    <g fill="#ffd54a"><circle cx="420" cy="800" r="2.6"/><circle cx="470" cy="830" r="2.4"/><circle cx="1180" cy="810" r="2.6"/><circle cx="1240" cy="845" r="2.4"/></g>
  </svg>`,
  figure: `
  <svg class="figure" viewBox="0 0 400 440" role="img" aria-label="Adi, a small round eagle with a white head and a yellow beak">
    <defs>
      <radialGradient id="a-b" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#8a5a3a"/><stop offset="1" stop-color="#5a3521"/></radialGradient>
      <radialGradient id="a-h" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e6edf4"/></radialGradient>
      <linearGradient id="a-bk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd84a"/><stop offset="1" stop-color="#f5a623"/></linearGradient>
    </defs>
    <ellipse cx="200" cy="418" rx="110" ry="14" fill="#000" opacity=".14"/>
    <g class="c-body">
      <!-- tail -->
      <path d="M170 372 L200 412 L230 372 Z" fill="#f4f7fa"/>
      <!-- feet -->
      <g fill="#f5a623"><path d="M150 388 q-22 6 -26 22 h18 l4 -8 l4 8 h14 l2 -8 l6 8 h10 q-4 -18 -32 -22z"/><path d="M250 388 q22 6 26 22 h-18 l-4 -8 l-4 8 h-14 l-2 -8 l-6 8 h-10 q4 -18 32 -22z"/></g>
      <!-- left wing (still) -->
      <path d="M98 250 q-58 20 -62 92 q24 -8 34 -24 q4 22 26 30 q-2 -24 10 -36 q8 22 30 22 q-22 -40 -38 -84z" fill="#4a2a19"/>
      <!-- right wing (waves) -->
      <g class="c-wave" style="transform-origin:300px 250px">
        <path d="M302 250 q58 -34 74 -102 q-26 4 -38 20 q0 -24 -20 -34 q-2 24 -14 36 q-6 -22 -26 -24 q14 44 24 104z" fill="#4a2a19"/>
      </g>
      <!-- body -->
      <ellipse cx="200" cy="292" rx="108" ry="104" fill="url(#a-b)"/>
      <!-- chest feathers -->
      <path d="M200 236 q-56 8 -60 74 q0 54 60 60 q60 -6 60 -60 q-4 -66 -60 -74z" fill="#a8744d"/>
      <g fill="none" stroke="#8a5a3a" stroke-width="5" stroke-linecap="round"><path d="M176 300 q8 10 16 0"/><path d="M208 300 q8 10 16 0"/><path d="M192 328 q8 10 16 0"/><path d="M160 326 q8 10 16 0"/><path d="M224 326 q8 10 16 0"/></g>
      <!-- scarf -->
      <path d="M112 222 q88 44 176 0 l6 26 q-94 48 -188 0z" fill="#1d1d1f"/>
      <path d="M110 236 q90 46 180 0 l4 14 q-94 46 -188 0z" fill="#d62f2f"/>
      <path d="M108 250 q92 46 184 0 l2 12 q-94 46 -188 0z" fill="#ffcf33"/>
      <path d="M252 252 l34 58 l-26 6 l-28 -52z" fill="#ffcf33"/><path d="M252 252 l22 38 l-12 4 l-20 -36z" fill="#d62f2f"/>
      <!-- head -->
      <ellipse cx="200" cy="150" rx="104" ry="96" fill="url(#a-h)"/>
      <path d="M150 62 q10 -30 28 -8 q10 -34 30 -4 q14 -28 28 4 q-40 -14 -86 8z" fill="#fff"/>
      <!-- brows -->
      <g fill="none" stroke="#5a3521" stroke-width="8" stroke-linecap="round"><path d="M126 112 q22 -14 46 -4"/><path d="M228 108 q24 -10 46 4"/></g>
      <!-- eyes -->
      <g class="c-eye"><ellipse cx="152" cy="150" rx="27" ry="31" fill="#fff" stroke="#d5dde6" stroke-width="3"/><g class="c-pupil"><circle cx="156" cy="154" r="15" fill="#2a1a12"/><circle cx="162" cy="147" r="5.5" fill="#fff"/></g></g>
      <g class="c-eye"><ellipse cx="248" cy="150" rx="27" ry="31" fill="#fff" stroke="#d5dde6" stroke-width="3"/><g class="c-pupil"><circle cx="244" cy="154" r="15" fill="#2a1a12"/><circle cx="250" cy="147" r="5.5" fill="#fff"/></g></g>
      <!-- cheeks -->
      <circle cx="116" cy="192" r="15" fill="#ffb3b3" opacity=".75"/><circle cx="284" cy="192" r="15" fill="#ffb3b3" opacity=".75"/>
      <!-- beak: lower part opens -->
      <g class="c-mouth" style="transform-origin:200px 196px"><path d="M172 196 q28 12 56 0 q-4 34 -28 34 q-24 0 -28 -34z" fill="#e58a12"/><ellipse cx="200" cy="218" rx="11" ry="6" fill="#ff8fa0"/></g>
      <path d="M160 184 q40 -34 80 0 q-10 26 -40 30 q-30 -4 -40 -30z" fill="url(#a-bk)"/>
      <path d="M186 180 q14 -10 28 0" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".6"/>
    </g>
  </svg>`
},

elefant: {
  scene: `
  <svg class="scene" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs>
      <linearGradient id="e-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd9a0"/><stop offset=".5" stop-color="#ffeccc"/><stop offset="1" stop-color="#e9f8e6"/></linearGradient>
      <linearGradient id="e-w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fe0d4"/><stop offset="1" stop-color="#5bbcb4"/></linearGradient>
      <linearGradient id="e-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8ed27a"/><stop offset="1" stop-color="#4c9d55"/></linearGradient>
    </defs>
    <rect width="1600" height="900" fill="url(#e-sky)"/>
    <circle cx="300" cy="190" r="86" fill="#ffb347"/><circle cx="300" cy="190" r="130" fill="#ffb347" opacity=".25"/>
    <!-- temple silhouette, far away -->
    <g fill="#f3c98b" opacity=".8"><path d="M1180 560 h220 v-60 h-30 v-50 h-34 l-46 -90 l-46 90 h-34 v50 h-30z"/><rect x="1284" y="300" width="12" height="70"/></g>
    <path d="M-20 600 Q300 520 700 590 T1640 560 V900 H-20Z" fill="#b6e3a1"/>
    <path d="M-20 680 Q420 600 860 680 T1640 660 V900 H-20Z" fill="url(#e-g)"/>
    <!-- pond -->
    <ellipse cx="1220" cy="800" rx="330" ry="70" fill="url(#e-w)"/>
    <g><ellipse cx="1120" cy="800" rx="46" ry="14" fill="#3f9b5a"/><ellipse cx="1310" cy="820" rx="52" ry="15" fill="#3f9b5a"/>
      <g fill="#ff9ec4"><path d="M1120 792 q-18 -26 0 -40 q18 14 0 40z"/><path d="M1120 794 q-34 -12 -30 -34 q24 2 30 34z"/><path d="M1120 794 q34 -12 30 -34 q-24 2 -30 34z"/></g>
      <g fill="#ffc2db"><path d="M1310 812 q-16 -24 0 -36 q16 12 0 36z"/><path d="M1310 814 q-30 -10 -26 -30 q20 2 26 30z"/><path d="M1310 814 q30 -10 26 -30 q-20 2 -26 30z"/></g>
    </g>
    <!-- palms -->
    <g class="palm" style="transform-origin:110px 700px"><path d="M100 720 q14 -220 44 -330" fill="none" stroke="#8a5a3a" stroke-width="22" stroke-linecap="round"/>
      <g fill="#3d9c52"><path d="M144 392 q-110 -60 -190 10 q110 -20 190 -10z"/><path d="M144 392 q-60 -110 -170 -100 q100 30 170 100z"/><path d="M144 392 q20 -120 130 -140 q-70 60 -130 140z"/><path d="M144 392 q110 -50 190 20 q-110 -30 -190 -20z"/><path d="M144 392 q80 30 100 120 q-60 -70 -100 -120z"/></g></g>
    <g class="palm" style="transform-origin:1500px 700px"><path d="M1510 720 q-10 -180 -34 -270" fill="none" stroke="#8a5a3a" stroke-width="18" stroke-linecap="round"/>
      <g fill="#49a85b"><path d="M1476 452 q-90 -50 -160 10 q90 -16 160 -10z"/><path d="M1476 452 q-40 -100 -140 -90 q84 26 140 90z"/><path d="M1476 452 q30 -100 120 -110 q-60 50 -120 110z"/><path d="M1476 452 q90 -30 150 30 q-90 -30 -150 -30z"/></g></g>
  </svg>`,
  figure: `
  <svg class="figure" viewBox="0 0 400 440" role="img" aria-label="Nong Fah, a small light-blue elephant with big ears and a flower garland">
    <defs>
      <radialGradient id="e-b" cx=".4" cy=".3" r=".85"><stop offset="0" stop-color="#a9dcff"/><stop offset="1" stop-color="#6fb7ec"/></radialGradient>
      <radialGradient id="e-ear" cx=".5" cy=".4" r=".7"><stop offset="0" stop-color="#ffd0e0"/><stop offset="1" stop-color="#ffaecb"/></radialGradient>
    </defs>
    <ellipse cx="200" cy="420" rx="120" ry="14" fill="#000" opacity=".14"/>
    <g class="c-body">
      <!-- legs -->
      <g fill="#6fb7ec"><rect x="118" y="340" width="62" height="76" rx="28"/><rect x="220" y="340" width="62" height="76" rx="28"/></g>
      <g fill="#fff" opacity=".9"><ellipse cx="134" cy="410" rx="7" ry="5"/><ellipse cx="149" cy="412" rx="7" ry="5"/><ellipse cx="164" cy="410" rx="7" ry="5"/><ellipse cx="236" cy="410" rx="7" ry="5"/><ellipse cx="251" cy="412" rx="7" ry="5"/><ellipse cx="266" cy="410" rx="7" ry="5"/></g>
      <!-- body -->
      <ellipse cx="200" cy="318" rx="98" ry="82" fill="url(#e-b)"/>
      <ellipse cx="200" cy="336" rx="56" ry="46" fill="#cfeaff" opacity=".7"/>
      <!-- arms -->
      <path d="M112 296 q-34 22 -22 62 q20 8 30 -8 q-6 -22 10 -34z" fill="#7fc0f0"/>
      <path d="M288 296 q34 22 22 62 q-20 8 -30 -8 q6 -22 -10 -34z" fill="#7fc0f0"/>
      <!-- ears -->
      <g class="c-ear" style="transform-origin:120px 160px"><path d="M124 96 q-96 -24 -108 70 q-6 78 92 62 q22 -60 16 -132z" fill="#7fc0f0"/><path d="M112 118 q-66 -10 -74 54 q-2 48 58 42 q18 -44 16 -96z" fill="url(#e-ear)"/></g>
      <g class="c-ear r" style="transform-origin:280px 160px"><path d="M276 96 q96 -24 108 70 q6 78 -92 62 q-22 -60 -16 -132z" fill="#7fc0f0"/><path d="M288 118 q66 -10 74 54 q2 48 -58 42 q-18 -44 -16 -96z" fill="url(#e-ear)"/></g>
      <!-- garland -->
      <g><path d="M118 246 q82 52 164 0" fill="none" stroke="#fff" stroke-width="5"/>
        <g fill="#ffb300"><circle cx="126" cy="252" r="10"/><circle cx="174" cy="270" r="10"/><circle cx="226" cy="270" r="10"/><circle cx="274" cy="252" r="10"/></g>
        <g fill="#ff7043"><circle cx="150" cy="263" r="10"/><circle cx="200" cy="274" r="11"/><circle cx="250" cy="263" r="10"/></g>
        <g fill="#fff8e1"><circle cx="150" cy="263" r="3.5"/><circle cx="200" cy="274" r="4"/><circle cx="250" cy="263" r="3.5"/></g></g>
      <!-- head -->
      <ellipse cx="200" cy="158" rx="104" ry="98" fill="url(#e-b)"/>
      <path d="M176 66 q10 -22 24 -4 q12 -20 24 4" fill="none" stroke="#5aa3dc" stroke-width="7" stroke-linecap="round"/>
      <!-- eyes -->
      <g class="c-eye"><ellipse cx="150" cy="150" rx="24" ry="28" fill="#fff"/><g class="c-pupil"><circle cx="154" cy="154" r="14" fill="#1f2f4a"/><circle cx="159" cy="148" r="5" fill="#fff"/></g></g>
      <g class="c-eye"><ellipse cx="250" cy="150" rx="24" ry="28" fill="#fff"/><g class="c-pupil"><circle cx="246" cy="154" r="14" fill="#1f2f4a"/><circle cx="251" cy="148" r="5" fill="#fff"/></g></g>
      <g fill="none" stroke="#3d78ad" stroke-width="5" stroke-linecap="round"><path d="M124 122 q8 -8 18 -6"/><path d="M276 122 q-8 -8 -18 -6"/></g>
      <circle cx="112" cy="196" r="17" fill="#ffaecb" opacity=".8"/><circle cx="288" cy="196" r="17" fill="#ffaecb" opacity=".8"/>
      <!-- mouth -->
      <g class="c-mouth" style="transform-origin:232px 222px"><path d="M214 222 q18 8 36 0 q-2 24 -18 24 q-16 0 -18 -24z" fill="#274766"/><ellipse cx="232" cy="238" rx="8" ry="4.5" fill="#ff8fa0"/></g>
      <!-- trunk (waves) -->
      <g class="c-wave trunk" style="transform-origin:200px 196px">
        <path d="M172 176 q28 -14 56 0 q6 62 -6 96 q-10 30 -44 28 q-34 -2 -40 -34 q-2 -18 14 -20 q14 0 14 16 q2 12 14 10 q10 -2 10 -22 q0 -40 -18 -74z" fill="#8cc9f5"/>
        <g fill="none" stroke="#5aa3dc" stroke-width="4" stroke-linecap="round" opacity=".8"><path d="M184 206 q16 -6 32 0"/><path d="M188 230 q14 -5 28 0"/><path d="M192 254 q10 -4 22 0"/></g>
      </g>
    </g>
  </svg>`
},

teddy: {
  scene: `
  <svg class="scene" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs>
      <linearGradient id="t-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fd6f7"/><stop offset=".7" stop-color="#e3f5ff"/><stop offset="1" stop-color="#f6fbe9"/></linearGradient>
      <linearGradient id="t-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a5dc7d"/><stop offset="1" stop-color="#63b257"/></linearGradient>
    </defs>
    <rect width="1600" height="900" fill="url(#t-sky)"/>
    <g class="cloud" fill="#fff"><ellipse cx="320" cy="170" rx="120" ry="40"/><ellipse cx="390" cy="140" rx="80" ry="44"/><ellipse cx="250" cy="150" rx="64" ry="32"/></g>
    <g class="cloud slow" fill="#fff" opacity=".9"><ellipse cx="1180" cy="120" rx="110" ry="34"/><ellipse cx="1240" cy="96" rx="66" ry="34"/></g>
    <path d="M-20 620 Q260 500 620 600 T1640 560 V900 H-20Z" fill="#c4e8a2"/>
    <!-- London: houses, the clock tower, a bridge, all far away -->
    <g fill="#b9c9dc"><path d="M560 600 v-70 h60 v-34 l24 -20 l24 20 v34 h70 v-54 h54 v54 h40 v70z"/><path d="M1400 600 v-120 h46 v-30 l20 -26 l20 26 v30 h60 v120z"/></g>
    <g><rect x="1206" y="250" width="84" height="350" fill="#d9b877"/><rect x="1196" y="236" width="104" height="104" fill="#e6c98c"/><circle cx="1248" cy="288" r="38" fill="#fff" stroke="#8a6a35" stroke-width="6"/>
      <path d="M1248 288 v-24 M1248 288 l16 10" stroke="#1f2a44" stroke-width="6" stroke-linecap="round"/><path d="M1200 236 L1248 130 L1296 236Z" fill="#5f7d6d"/><path d="M1248 130 v-24" stroke="#5f7d6d" stroke-width="6"/>
      <g stroke="#c2a05f" stroke-width="5"><path d="M1226 350 v240"/><path d="M1248 350 v240"/><path d="M1270 350 v240"/></g></g>
    <g><rect x="60" y="430" width="50" height="190" fill="#c7b48f"/><path d="M56 430 l29 -56 l29 56z" fill="#6f8aa5"/><path d="M110 500 h120 M110 560 h260" stroke="#6f8aa5" stroke-width="12"/></g>
    <path d="M-20 700 Q420 610 860 690 T1640 670 V900 H-20Z" fill="url(#t-g)"/>
    <!-- red double-decker bus and a phone box -->
    <g><rect x="1330" y="560" width="250" height="150" rx="16" fill="#c8202f"/><rect x="1330" y="630" width="250" height="10" fill="#fff3dc"/>
      <g fill="#cfe9f8"><rect x="1346" y="576" width="48" height="40" rx="5"/><rect x="1402" y="576" width="48" height="40" rx="5"/><rect x="1458" y="576" width="48" height="40" rx="5"/><rect x="1514" y="576" width="50" height="40" rx="5"/><rect x="1346" y="650" width="48" height="34" rx="5"/><rect x="1402" y="650" width="48" height="34" rx="5"/><rect x="1458" y="650" width="48" height="34" rx="5"/></g>
      <rect x="1518" y="648" width="42" height="60" rx="5" fill="#7d121c"/><g fill="#22262e"><circle cx="1388" cy="712" r="22"/><circle cx="1500" cy="712" r="22"/></g><g fill="#c9d0d8"><circle cx="1388" cy="712" r="9"/><circle cx="1500" cy="712" r="9"/></g></g>
    <!-- bunting -->
    <path d="M0 60 Q800 220 1600 60" fill="none" stroke="#7a8a99" stroke-width="3"/>
    <g><path d="M150 86 l40 6 l-28 44z" fill="#c8202f"/><path d="M330 116 l40 5 l-26 46z" fill="#fff"/><path d="M510 138 l40 3 l-24 48z" fill="#25408f"/><path d="M700 150 l40 1 l-21 49z" fill="#c8202f"/><path d="M880 150 l40 -1 l-19 49z" fill="#fff"/><path d="M1060 140 l40 -3 l-16 49z" fill="#25408f"/><path d="M1240 120 l40 -5 l-13 48z" fill="#c8202f"/><path d="M1420 92 l40 -6 l-11 47z" fill="#fff"/></g>
    <g fill="#fff"><circle cx="520" cy="800" r="7"/><circle cx="590" cy="840" r="6"/><circle cx="1100" cy="820" r="7"/></g><g fill="#ffd54a"><circle cx="520" cy="800" r="2.6"/><circle cx="590" cy="840" r="2.4"/><circle cx="1100" cy="820" r="2.6"/></g>
  </svg>`,
  figure: `
  <svg class="figure" viewBox="0 0 400 440" role="img" aria-label="Teddy, a honey-coloured teddy bear from London with a black bowler hat">
    <defs>
      <radialGradient id="t-b" cx=".4" cy=".3" r=".85"><stop offset="0" stop-color="#e2a960"/><stop offset="1" stop-color="#bf7f3a"/></radialGradient>
      <radialGradient id="t-m" cx=".5" cy=".35" r=".8"><stop offset="0" stop-color="#fff3dc"/><stop offset="1" stop-color="#f2dbb4"/></radialGradient>
    </defs>
    <ellipse cx="200" cy="420" rx="120" ry="14" fill="#000" opacity=".14"/>
    <g class="c-body">
      <!-- legs -->
      <ellipse cx="140" cy="388" rx="46" ry="34" fill="#bf7f3a"/><ellipse cx="260" cy="388" rx="46" ry="34" fill="#bf7f3a"/>
      <ellipse cx="132" cy="392" rx="22" ry="18" fill="#f2dbb4"/><ellipse cx="268" cy="392" rx="22" ry="18" fill="#f2dbb4"/>
      <!-- left arm -->
      <path d="M108 262 q-46 20 -40 74 q22 16 40 -2 q-4 -28 16 -46z" fill="#c98843"/>
      <!-- right arm waves -->
      <g class="c-wave" style="transform-origin:290px 268px"><path d="M286 270 q54 -18 66 -74 q-18 -22 -42 -8 q-4 30 -34 44z" fill="#c98843"/><ellipse cx="338" cy="198" rx="14" ry="12" fill="#f2dbb4"/></g>
      <!-- body -->
      <ellipse cx="200" cy="312" rx="96" ry="90" fill="url(#t-b)"/>
      <ellipse cx="200" cy="330" rx="58" ry="54" fill="url(#t-m)"/>
      <!-- ears -->
      <circle cx="112" cy="78" r="40" fill="#bf7f3a"/><circle cx="112" cy="80" r="22" fill="#f2c9a0"/>
      <circle cx="288" cy="78" r="40" fill="#bf7f3a"/><circle cx="288" cy="80" r="22" fill="#f2c9a0"/>
      <!-- head -->
      <ellipse cx="200" cy="152" rx="108" ry="98" fill="url(#t-b)"/>
      <!-- bowler hat -->
      <path d="M132 74 q-6 -84 68 -84 q74 0 68 84 q-68 -22 -136 0z" fill="#23262e"/><path d="M131 58 q69 -22 138 0 l0 17 q-69 -22 -138 0z" fill="#c8202f"/>
      <path d="M102 74 q-10 16 12 18 q86 -28 172 0 q22 -2 12 -18 q-10 8 -26 4 q-72 -22 -144 0 q-16 4 -26 -4z" fill="#15171c"/><path d="M156 38 q6 -26 30 -32" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".28"/>
      <!-- scarf -->
      <path d="M112 226 q88 40 176 0 l8 30 q-96 44 -192 0z" fill="#25408f"/>
      <g fill="#fdf6e3"><path d="M128 236 l8 28 l14 5 l-8 -29z"/><path d="M168 248 l4 28 l14 2 l-4 -28z"/><path d="M212 250 l0 28 l14 -2 l0 -28z"/><path d="M254 240 l-4 29 l14 -5 l4 -28z"/></g>
      <path d="M107 240 q93 44 186 0 l2 9 q-95 45 -190 0z" fill="#c8202f"/><path d="M150 262 l-22 70 l34 8 l18 -70z" fill="#25408f"/><path d="M134 310 l34 8 l-3 12 l-34 -8z" fill="#fdf6e3"/><path d="M132 316 l34 8 l-1 4 l-34 -8z" fill="#c8202f"/>
      <!-- muzzle -->
      <ellipse cx="200" cy="190" rx="52" ry="42" fill="url(#t-m)"/>
      <!-- eyes -->
      <g class="c-eye"><ellipse cx="152" cy="140" rx="21" ry="25" fill="#fff"/><g class="c-pupil"><circle cx="155" cy="144" r="13" fill="#2b1a10"/><circle cx="160" cy="138" r="4.8" fill="#fff"/></g></g>
      <g class="c-eye"><ellipse cx="248" cy="140" rx="21" ry="25" fill="#fff"/><g class="c-pupil"><circle cx="245" cy="144" r="13" fill="#2b1a10"/><circle cx="250" cy="138" r="4.8" fill="#fff"/></g></g>
      <g fill="none" stroke="#8a5424" stroke-width="6" stroke-linecap="round"><path d="M132 108 q18 -10 36 -2"/><path d="M232 106 q18 -8 36 2"/></g>
      <circle cx="116" cy="186" r="15" fill="#ff9d9d" opacity=".7"/><circle cx="284" cy="186" r="15" fill="#ff9d9d" opacity=".7"/>
      <!-- nose and mouth -->
      <ellipse cx="200" cy="172" rx="17" ry="12" fill="#3a2416"/><ellipse cx="195" cy="168" rx="5" ry="3" fill="#fff" opacity=".5"/>
      <path d="M200 184 v10" stroke="#3a2416" stroke-width="4" stroke-linecap="round"/>
      <g class="c-mouth" style="transform-origin:200px 194px"><path d="M178 194 q22 10 44 0 q-2 28 -22 28 q-20 0 -22 -28z" fill="#3a2416"/><ellipse cx="200" cy="213" rx="10" ry="5.5" fill="#ff8fa0"/></g>
    </g>
  </svg>`
},

krake: {
  scene: `
  <svg class="scene" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs><linearGradient id="k-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9f1fb"/><stop offset=".55" stop-color="#7fd0ea"/><stop offset="1" stop-color="#3f9fce"/></linearGradient>
      <linearGradient id="k-sand" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbeec4"/><stop offset="1" stop-color="#e6c98a"/></linearGradient></defs>
    <rect width="1600" height="900" fill="url(#k-sea)"/>
    <g fill="#fff" opacity=".16"><path d="M200 0 h120 l-160 900 h-220z"/><path d="M640 0 h90 l-60 900 h-170z"/><path d="M1080 0 h130 l90 900 h-210z"/></g>
    <g class="cloud"><path d="M980 150 q50 -40 100 0 q-50 40 -100 0z M1070 150 l36 -24 v48z" fill="#ff9f43"/><circle cx="1004" cy="146" r="5" fill="#0f3340"/></g>
    <g class="cloud slow"><path d="M560 110 q40 -30 80 0 q-40 30 -80 0z M632 110 l28 -20 v40z" fill="#ffd54a"/><circle cx="580" cy="107" r="4" fill="#0f3340"/></g>
    <g fill="#2f8f76"><path class="palm" style="transform-origin:90px 780px" d="M70 800 q-40 -110 10 -200 q-20 -80 30 -150 q-10 90 14 150 q30 100 -14 200z"/><path class="palm" style="transform-origin:1500px 780px" d="M1480 800 q-40 -110 10 -190 q-10 -80 34 -140 q-14 90 8 150 q30 90 -10 180z"/></g>
    <path d="M-20 760 Q400 680 860 750 T1640 730 V900 H-20Z" fill="url(#k-sand)"/>
    <g fill="#ff8a7a"><path d="M1370 770 q-8 -70 -40 -96 q34 -2 44 30 q0 -60 26 -84 q12 40 -4 90 q22 -34 50 -30 q-30 30 -36 90z"/></g>
    <g fill="#fff" opacity=".65"><circle cx="720" cy="330" r="10"/><circle cx="750" cy="280" r="7"/><circle cx="60" cy="260" r="12"/><circle cx="96" cy="200" r="7"/><circle cx="1500" cy="300" r="11"/><circle cx="1470" cy="240" r="6"/></g>
    <path d="M690 830 l10 -22 l10 22 l24 2 l-18 16 l6 24 l-22 -13 l-22 13 l6 -24 l-18 -16z" fill="#ff9f43"/>
  </svg>`,
  figure: `
  <svg class="figure" viewBox="0 0 400 440" role="img" aria-label="Krake, a laughing turquoise octopus with eight arms">
    <defs><radialGradient id="k-b" cx=".4" cy=".28" r=".85"><stop offset="0" stop-color="#4fdcd0"/><stop offset="1" stop-color="#12a3a4"/></radialGradient></defs>
    <ellipse cx="200" cy="424" rx="140" ry="12" fill="#000" opacity=".12"/>
    <g class="c-body" >
      <g fill="none" stroke="#19b3ad" stroke-width="31" stroke-linecap="round">
        <path class="k-arm" style="transform-origin:122px 258px" d="M122 258 C70 265 40 230 52 190"/>
        <path class="k-arm" style="transform-origin:135px 285px" d="M135 285 C90 320 50 320 34 365"/>
        <path class="k-arm" style="transform-origin:158px 300px" d="M158 300 C135 350 100 365 92 402"/>
        <path class="k-arm" style="transform-origin:185px 308px" d="M185 308 C180 355 160 380 168 410"/>
        <path class="k-arm" style="transform-origin:215px 308px" d="M215 308 C220 355 240 380 232 410"/>
        <path class="k-arm" style="transform-origin:242px 300px" d="M242 300 C265 350 300 365 308 402"/>
        <path class="k-arm" style="transform-origin:265px 285px" d="M265 285 C310 320 350 320 366 365"/>
        <g class="c-wave" style="transform-origin:278px 258px"><path d="M278 258 C330 265 372 220 352 160"/></g>
      </g>
      <ellipse cx="200" cy="190" rx="116" ry="122" fill="url(#k-b)"/>
      <ellipse cx="158" cy="114" rx="42" ry="20" fill="#a5f3e8" opacity=".6" transform="rotate(-22 158 114)"/>
      <g fill="#0d8f97" opacity=".5"><circle cx="236" cy="98" r="6"/><circle cx="150" cy="282" r="6"/><circle cx="250" cy="284" r="8"/></g>
      <path d="M268 74 l9 -22 l11 21 l23 0 l-16 17 l8 22 l-22 -10 l-20 13 l3 -24 l-18 -15z" fill="#ff9fb2" stroke="#fff" stroke-width="4" stroke-linejoin="round"/>
      <g class="c-eye"><ellipse cx="156" cy="186" rx="28" ry="33" fill="#fff"/><g class="c-pupil"><circle cx="160" cy="191" r="16" fill="#0d2c38"/><circle cx="166" cy="183" r="6" fill="#fff"/></g></g>
      <g class="c-eye"><ellipse cx="244" cy="186" rx="28" ry="33" fill="#fff"/><g class="c-pupil"><circle cx="240" cy="191" r="16" fill="#0d2c38"/><circle cx="246" cy="183" r="6" fill="#fff"/></g></g>
      <g fill="none" stroke="#0b5c68" stroke-width="6" stroke-linecap="round"><path d="M131 164 l-12 -8"/><path d="M140 153 l-8 -12"/><path d="M269 164 l12 -8"/><path d="M260 153 l8 -12"/></g>
      <circle cx="116" cy="232" r="17" fill="#ff9fb2" opacity=".85"/><circle cx="284" cy="232" r="17" fill="#ff9fb2" opacity=".85"/>
      <g class="c-mouth" style="transform-origin:200px 236px"><path d="M164 236 q36 14 72 0 q-6 48 -36 48 q-30 0 -36 -48z" fill="#0b3d4a"/><ellipse cx="200" cy="272" rx="16" ry="8" fill="#ff7f93"/></g>
    </g>
  </svg>`
}
};
