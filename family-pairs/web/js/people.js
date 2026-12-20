/* Family Pairs – the people (and cats) on the family cards and in the player list.
 *
 * The cards show each person's real photo once the family photos are unlocked on the TV
 * (see photos.js); the drawn portrait below is only the stand-in until then.
 * To change a stand-in portrait, edit its line:
 *   skin:    'light' | 'fair' | 'tan' | 'medium' | 'brown' | 'deep'
 *   hair:    any colour, e.g. '#1d1714' (black), '#5a3a22' (brown), '#c8a050' (blond), '#d8d8d8' (grey)
 *   style:   'short' | 'spiky' | 'side' | 'swept' | 'long' | 'ponytail' | 'bob' | 'curly' | 'bun' | 'bald'
 *   glasses / beard / bow: true, a colour, or false
 * For a pet, use kind: 'cat' with fur (and optionally patch) colours.
 * play: false keeps someone off the player list (the cats).
 * To add someone, copy a line, give it a new id (lowercase letters) and a name of up to 11 letters,
 * then add their photo with tools/add-photos.mjs under the same id.
 */
(function (JD) {
  'use strict';
  const skinT = 'fair';
  JD.People = [
    { id: 'lucas', name: 'LUCAS', col: '#7cc8ff', skin: skinT, hair: '#5a3a22', style: 'spiky', shirt: '#3f7fd0', bg: '#cfe6ff' },
    { id: 'vanessa', name: 'VANESSA', col: '#ff9ae0', skin: 'tan', hair: '#24170f', style: 'long', shirt: '#d05aa0', bg: '#ffd9ef' },
    { id: 'daniel', name: 'DANIEL', col: '#ff9a5c', skin: 'light', hair: '#6a5240', style: 'side', shirt: '#d0642c', bg: '#ffe2c8', glasses: true },
    { id: 'omamama', name: 'OMA MAMA', col: '#ffb0c0', skin: 'tan', hair: '#3a2a22', style: 'bob', shirt: '#c04a6a', bg: '#ffe0e6' },
    { id: 'omasilvia', name: 'OMA SILVIA', col: '#e0a0ff', skin: 'light', hair: '#d8d0c8', style: 'bob', shirt: '#7a4ab0', bg: '#efe0ff', glasses: true },
    { id: 'opaleo', name: 'OPA LEO', col: '#a0d0a0', skin: 'light', hair: '#d0d0d0', style: 'bald', shirt: '#4a7a4a', bg: '#e0f0e0', glasses: true },
    { id: 'opamanfred', name: 'OPA MANFRED', col: '#a0c0e0', skin: 'light', hair: '#c8c8c8', style: 'side', shirt: '#3a5a8a', bg: '#dde8f4', beard: '#d0d0d0' },
    { id: 'londoncat', name: 'LONDON CAT', col: '#c0c0d0', kind: 'cat', fur: '#8a8a96', patch: '#e8e8ee', eyes: '#e0c030', bg: '#d8e0f0', play: false },
    { id: 'tokyocat', name: 'TOKYO CAT', col: '#ffc080', kind: 'cat', fur: '#f0a040', patch: '#fff0dc', eyes: '#40a060', bg: '#ffe4ec', play: false },
    { id: 'leon', name: 'LEON', col: '#80e0d0', skin: skinT, hair: '#c8a050', style: 'spiky', shirt: '#2fa48f', bg: '#d4f4ee' },
    { id: 'charo', name: 'CHARO', col: '#ffa0a0', skin: 'medium', hair: '#24170f', style: 'long', shirt: '#d04848', bg: '#ffdede' },
    { id: 'pepe', name: 'PEPE', col: '#ffd080', skin: 'medium', hair: '#2a1d16', style: 'short', shirt: '#e0a030', bg: '#fff0cc' },
    { id: 'tatay', name: 'TATAY', col: '#b0d0ff', skin: 'brown', hair: '#c0c0c0', style: 'short', shirt: '#4a6ab0', bg: '#e0eaff' },
    { id: 'tata', name: 'TATA', col: '#ffb8a0', skin: 'brown', hair: '#4a4040', style: 'bun', shirt: '#c06040', bg: '#ffe6dc' },
    { id: 'andi', name: 'ANDI', col: '#c0e080', skin: 'light', hair: '#7a5a3a', style: 'short', shirt: '#6a9a30', bg: '#ecf6d8' },
    { id: 'david', name: 'DAVID', col: '#90b0ff', skin: 'light', hair: '#3a2a1a', style: 'short', shirt: '#3a50a0', bg: '#dfe6ff', beard: '#3a2a1a' },
    { id: 'simon', name: 'SIMON', col: '#ffe070', skin: 'light', hair: '#a07040', style: 'side', shirt: '#b08a20', bg: '#fff4cc' },
    { id: 'jule', name: 'JULE', col: '#ffa0d0', skin: 'light', hair: '#c89050', style: 'ponytail', shirt: '#d05a90', bg: '#ffe0f0' },
    { id: 'aimee', name: 'AIMEE', col: '#9be05a', skin: 'tan', hair: '#16110e', style: 'ponytail', shirt: '#4fae4a', bg: '#dcf5c8', bow: '#ff5a8a' },
  ];
  // Guests can play but have no card of their own.
  JD.Guests = [
    { id: 'guest1', name: 'GUEST 1', col: '#ffd23f', guest: true },
    { id: 'guest2', name: 'GUEST 2', col: '#c8a0ff', guest: true },
  ];
})(window.JD = window.JD || {});
