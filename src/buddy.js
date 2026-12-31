// Papelo, the paper buddy. One drawing, many colours and moods.
const FACE = {
  happy: '<g class="eyes"><circle cx="46" cy="60" r="4.600"/><circle cx="74" cy="60" r="4.600"/></g><path class="ln" d="M52 69c3 6 13 6 16 0"/>',
  wow: '<g class="eyes"><circle cx="46" cy="58" r="4.600"/><circle cx="74" cy="58" r="4.600"/></g><ellipse class="eyes" cx="60" cy="73" rx="4.500" ry="5.500"/>',
  sleepy: '<path class="ln" d="M40 60c3 4 9 4 12 0M68 60c3 4 9 4 12 0M56 72h8"/>',
  wink: '<g class="eyes"><circle cx="46" cy="60" r="4.600"/></g><path class="ln" d="M68 61c3-4 9-4 12 0M52 69c3 6 13 6 16 0"/>',
};
const ARMS = { wave: 'M24 74c-9 2-13 9-11 17M96 70c10-3 14-12 11-23', up: 'M24 70c-10-4-13-13-10-23M96 70c10-4 13-13 10-23', down: 'M24 74c-8 3-11 10-9 18M96 74c8 3 11 10 9 18' };
export const buddy = (mood = 'happy', arms = 'wave', cls = '') => `<svg class="pal ${cls}" viewBox="0 0 120 130" aria-hidden="true"><path class="ln" d="M48 106v14h-6M72 106v14h6"/><path class="ln arm" d="${ARMS[arms]}"/><path class="page" d="M34 12h38l24 24v62a10 10 0 01-10 10H34a10 10 0 01-10-10V22a10 10 0 0110-10z"/><path class="fold" d="M72 12v16a8 8 0 008 8h16z"/>${FACE[mood]}<ellipse class="blush" cx="37" cy="71" rx="6" ry="3.800"/><ellipse class="blush" cx="83" cy="71" rx="6" ry="3.800"/></svg>`;
// Small file icon: a coloured sheet with a face and its file type.
export const mini = (label = '') => `<svg viewBox="0 0 44 50" aria-hidden="true"><path class="mp" d="M9 2h18l14 14v25a7 7 0 01-7 7H9a7 7 0 01-7-7V9a7 7 0 017-7z"/><path class="mf" d="M27 2v8a6 6 0 006 6h8z"/><circle cx="14" cy="21" r="2.200"/><circle cx="28" cy="21" r="2.200"/><path class="ms" d="M18 25c1.500 2.500 4.500 2.500 6 0"/><text x="21.500" y="42" text-anchor="middle">${label.replace(/[^a-z0-9]/gi, '')}</text></svg>`;
