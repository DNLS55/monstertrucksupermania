/* Family Pairs – the people (and cats) on the family cards and in the player list.
 *
 * Each card shows the person's real photo once the family photos are unlocked on the TV
 * (see photos.js and tools/add-photos.mjs); until then it shows their initials on their colour.
 * To add someone, copy a line, give it a new id (lowercase letters, no spaces) and a name,
 * then add their photo with tools/add-photos.mjs under the same id.
 * kind: 'cat' or 'dog' shows an animal as the stand-in; play: false keeps someone off the player list.
 */
(function (JD) {
  'use strict';
  JD.People = [
    { id: 'lucas', name: 'Lucas', col: '#4C8DF6' },
    { id: 'vanessa', name: 'Vanessa', col: '#E0679A' },
    { id: 'daniel', name: 'Daniel', col: '#F08A4B' },
    { id: 'omamama', name: 'Oma Mama', col: '#C76D8E' },
    { id: 'omasilvia', name: 'Oma Silvia', col: '#9B7BD4' },
    { id: 'opaleo', name: 'Opa Leo', col: '#5FA77A' },
    { id: 'opamanfred', name: 'Opa Manfred', col: '#5C86B8' },
    { id: 'londoncat', name: 'London Cat', col: '#8D93A6', kind: 'cat', play: false },
    { id: 'tokyocat', name: 'Tokyo Cat', col: '#E7A24B', kind: 'cat', play: false },
    { id: 'leon', name: 'Leon', col: '#3FB3A3' },
    { id: 'charo', name: 'Charo', col: '#E06A5F' },
    { id: 'pepe', name: 'Pepe', col: '#D9A23C' },
    { id: 'tatay', name: 'Tatay', col: '#6F7FD8' },
    { id: 'tata', name: 'Tata', col: '#CF7B5C' },
    { id: 'andi', name: 'Andi', col: '#7DA84A' },
    { id: 'david', name: 'David', col: '#4F6FB0' },
    { id: 'simon', name: 'Simon', col: '#C9A13A' },
    { id: 'jule', name: 'Jule', col: '#D86FB5' },
    { id: 'aimee', name: 'Aimee', col: '#45B36B' },
    // friends (cards only; visitors can play as a guest)
    { id: 'carola', name: 'Carola', col: '#D9738F', play: false, friend: true },
    { id: 'vera', name: 'Vera', col: '#8E7CC3', play: false, friend: true },
    { id: 'eva', name: 'Eva', col: '#E58A5C', play: false, friend: true },
    { id: 'roel', name: 'Roel', col: '#4F8FBF', play: false, friend: true },
    { id: 'pattoni', name: 'Pattoni', col: '#C9667A', play: false, friend: true },
    { id: 'stefan', name: 'Stefan', col: '#5AA0A8', play: false, friend: true },
    { id: 'thorsten', name: 'Thorsten', col: '#3E8FB5', play: false, friend: true },
    { id: 'tina', name: 'Tina', col: '#D88A3D', play: false, friend: true },
    { id: 'ina', name: 'Ina', col: '#B07CC6', play: false, friend: true },
    { id: 'marloes', name: 'Marloes', col: '#E0645C', play: false, friend: true },
    { id: 'carlos', name: 'Carlos', col: '#7E9C4A', play: false, friend: true },
    { id: 'vincent', name: 'Vincent', col: '#5D7DB8', play: false, friend: true },
    { id: 'andrew', name: 'Andrew', col: '#4FA66F', play: false, friend: true },
    { id: 'vicky', name: 'Vicky', col: '#CC79A7', play: false, friend: true },
    { id: 'evelyn', name: 'Evelyn', col: '#C98A4B', play: false, friend: true },
    { id: 'blair', name: 'Blair', col: '#6A86C9', play: false, friend: true },
    { id: 'dubravka', name: 'Dubravka', col: '#C0504D', play: false, friend: true },
    { id: 'flo', name: 'Flo', col: '#47A39A', play: false, friend: true },
    { id: 'julian', name: 'Julian', col: '#B9913A', play: false, friend: true },
    { id: 'xugar', name: 'Xugar', col: '#A68A6D', kind: 'dog', play: false, friend: true },
  ];
  // Guests can play but have no card of their own.
  JD.Guests = [
    { id: 'guest1', name: 'Guest 1', col: '#9A9AA6', guest: true },
    { id: 'guest2', name: 'Guest 2', col: '#7E8796', guest: true },
  ];
})(window.JD = window.JD || {});
