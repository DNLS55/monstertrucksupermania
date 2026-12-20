// Items, documents and story text. All characters, companies and events are fictional.

export const ITEMS = {
  pistol: { name: 'Service Pistol', kind: 'weapon', desc: 'A 9 mm police sidearm. Holds 15 rounds.', mag: 15, ammo: 'ammo', dmg: 14, rate: 0.32, spread: 0.02 },
  compact: { name: 'Compact Pistol', kind: 'weapon', desc: 'A small 9 mm pistol from the glovebox of a press car. Holds 12 rounds.', mag: 12, ammo: 'ammo', dmg: 12, rate: 0.28, spread: 0.025 },
  shotgun: { name: 'Pump Shotgun', kind: 'weapon', desc: 'The hotel security pump-action. Holds 6 shells. Close range is everything.', mag: 6, ammo: 'shells', dmg: 13, pellets: 7, rate: 0.95, spread: 0.12 },
  knife: { name: 'Combat Knife', kind: 'weapon', desc: 'Always with you. Quiet, desperate.', mag: 0, dmg: 6, rate: 0.45 },
  ammo: { name: 'Handgun Ammo', kind: 'ammo', desc: '9 mm rounds for either pistol.', stack: 60 },
  shells: { name: 'Shotgun Shells', kind: 'ammo', desc: '12-gauge buckshot.', stack: 24 },
  lagundi: { name: 'Lagundi Leaves', kind: 'heal', desc: 'A bundle of lagundi, the herbal remedy every Filipino grandmother swears by. Restores some health.', heal: 35, stack: 3 },
  bandage: { name: 'Pressure Bandage', kind: 'heal', desc: 'Sterile dressing from a first aid station. Restores a good amount of health.', heal: 60, stack: 2 },
  aidkit: { name: 'First Aid Kit', kind: 'heal', desc: 'A full trauma kit. Restores all health.', heal: 100, stack: 1 },
  champKey: { name: 'Champagne Room Key', kind: 'key', desc: 'A heavy brass key on a gold tassel. Engraved: CHAMPAGNE ROOM.' },
  secCard: { name: 'Security Keycard', kind: 'key', desc: 'A blood-smeared keycard. "Hotel Security – Level 2".' },
  sun: { name: 'Sun Medallion', kind: 'key', desc: 'A gold medallion with an eight-rayed sun. One of three pieces of the Centennial Plaque.' },
  star: { name: 'Star Medallion', kind: 'key', desc: 'A silver medallion engraved with a five-pointed star.' },
  sea: { name: 'Sea Medallion', kind: 'key', desc: 'A bronze medallion showing waves breaking against a seawall.' },
  pavKey: { name: 'Pavilion Key', kind: 'key', desc: 'A long iron key. The tag reads: FIESTA PAVILION – MAIN DOORS.' },
  gateKey: { name: 'Seawall Gate Key', kind: 'key', desc: 'A salt-crusted key. "Garden terrace / seawall gate".' },
};

export const FILES = {
  deskNotice: {
    title: 'Front Desk – Night Notice', pages: [
      ['<h2>Front Desk – Night Notice</h2><p>To all night staff,</p><p>With the Halcyon summit in the house and the typhoon signal raised, the Heritage Lock on the private lift is ON for the night. Only the summit chair, Dr Aranas, has business on the fifth floor.</p><p>Reminder of how the old lock works: the three medallions of the Centennial Plaque – <b>Sun, Star and Sea</b> – must all be seated in the plaque before the lift will answer. Management has put them in three different rooms so no one opens the lift on a dare again.</p><p class="sig">– R. Villanueva, Night Manager</p>'],
    ],
  },
  bartender: {
    title: 'Note on the Till', pages: [
      ['<h2>Note on the Till</h2><p>Jun –</p><p>The summit people came in from the Pavilion coughing and grey. One of them bit Ramon when he tried to help him to a chair. A guest BIT him. Ramon is lying down in the back. He is so cold.</p><p>I locked the Champagne Room and put the key in the till, under the tray. If you are reading this, do not go in there. Go home.</p><p class="sig">– Bea</p>'],
    ],
  },
  chef: {
    title: 'Kitchen Order Slip', pages: [
      ['<h2>Kitchen Order Slip – Table 14, Fiesta Pavilion</h2><p>Gala dinner, 220 covers. Welcome drink: calamansi spritz, "Sampaguita blend" from Halcyon to be added at service – their staff will handle it, do NOT taste it.</p><p>Handwritten underneath:</p><p><i>They put something in the welcome drink. Half the room was on the floor before the soup. Rico from security came through with his card and went to help. He has not come back. The walk-in door will not hold.</i></p>'],
    ],
  },
  secLog: {
    title: 'Security Log', pages: [
      ['<h2>Security Log – Night Shift</h2><p><b>21:40</b> Medical call to Fiesta Pavilion. Multiple guests collapsed. Summit staff refusing paramedics.</p><p><b>22:15</b> Guests who collapsed are up again. Violent. Two officers bitten.</p><p><b>22:30</b> Front doors and terrace on storm shutters (typhoon procedure). Nobody out, nobody in.</p><p><b>23:05</b> Mr Villanueva says the guests are "still guests" and must be "attended to". He walked into the Pavilion. CCTV lost him.</p>'],
      ['<p><b>23:50</b> Villanueva is back on camera 6. He is taller. I am not joking. He is ringing the service bell at the front desk over and over.</p><p><b>00:20</b> Rico has gone for the kitchen with his card. Shotgun is in the locker, shells in the drawer. If he does not come back I am taking it and going for the seawall. Coast Guard says they will try the seawall gate at first light.</p>'],
    ],
  },
  archivist: {
    title: "Archivist's Note", pages: [
      ['<h2>Archivist\'s Note</h2><p>For the night porter –</p><p>The Star medallion is in the cornerstone case for the anniversary display. I changed its combination to something even you can remember: <b>the year our doors first opened</b>.</p><p>If you have forgotten that too, the photograph of opening day is on the east wall. The date is written on the mount.</p><p class="sig">– Archives, Mezzanine</p>'],
    ],
  },
  aranas: {
    title: "Dr Aranas's Journal", pages: [
      ['<h2>Journal – V. Aranas</h2><p>The board calls it a demonstration. Halcyon\'s Sampaguita strain was meant to be a vaccine carrier: fast, sweet-smelling, harmless. In the lab it made the mice calm and hungry. Then just hungry.</p><p>Tonight, in front of the region\'s ministers and buyers, the "blend" goes into the welcome drink. A low dose. They will feel euphoric, and the press will write about the future.</p>'],
      ['<p>Later.</p><p>It was not a low dose. Someone at head office wanted a real field result. I have watched two hundred people fall and rise again. I have injected myself with the counter-agent – the only vial. It is not working the way it should. My hand is not my hand.</p><p>I am leaving the Pavilion key here. Whoever finds this: the gala is where it began. End it there. Then get to the seawall.</p>'],
    ],
  },
  radioNote: {
    title: 'Police Radio – Dispatch', pages: [
      ['<h2>Dispatch, 00:58</h2><p>"All units: Manila Hotel is under quarantine order. The typhoon has grounded air support. The Coast Guard will attempt a pickup at the hotel seawall gate at first light. Any officer inside – get to the seawall. Do not let anything follow you out."</p>'],
    ],
  },
};

export const CHARACTERS = {
  raf: {
    name: 'Rafael Santos', short: 'Raf', role: 'Manila Police District – Rookie',
    desc: 'First night on patrol. Sent to check on "a disturbance at a gala" in the middle of a typhoon. Starts with the service pistol and a flashlight. Tougher in a fight.',
    weapon: 'pistol', hp: 110, female: false,
  },
  mira: {
    name: 'Mira Velasco', short: 'Mira', role: 'Freelance Photojournalist',
    desc: 'Covering the Halcyon summit after a tip about the "welcome drink". Starts with a compact pistol and her camera flash torch. Quicker on her feet.',
    weapon: 'compact', hp: 95, female: true,
  },
};

export const DIFFICULTY = {
  assisted: { name: 'Assisted', desc: 'More ammunition, weaker infected, stronger auto-aim. For enjoying the story.', dmgTaken: 0.55, enemyHp: 0.7, ammoMul: 1.6, aim: 1.4 },
  standard: { name: 'Standard', desc: 'The intended survival horror balance.', dmgTaken: 1, enemyHp: 1, ammoMul: 1, aim: 1 },
  hardcore: { name: 'Hardcore', desc: 'Scarce ammunition, hungry infected, no mercy.', dmgTaken: 1.5, enemyHp: 1.35, ammoMul: 0.65, aim: 0.8 },
};
