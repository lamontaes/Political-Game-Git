import { makeButton } from "./button.mjs";

// The side menu's pictures: small drawings in the room art's own ink and colors, on a
// 48-unit grid. The names are the screens' own titles, shown on hover and read by a
// screen reader.
const ICONS = {
  who: [
    '<rect x="4.5" y="9.5" width="39" height="29" rx="3.5" fill="#ecdcb4" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M4.5 17v-4a3.5 3.5 0 0 1 3.5-3.500h32a3.5 3.5 0 0 1 3.5 3.500v4z" fill="#4c6f78" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<rect x="9" y="21" width="12.5" height="13" rx="1" fill="#b7c6bd" stroke="#1b130b" stroke-width="1.4"/>',
    '<path d="M10 34c.3-3.6 2.2-5 5.2-5s5 1.4 5.3 5z" fill="#86352b"/>',
    '<circle cx="15.25" cy="25.8" r="3" fill="#a96b42"/>',
    '<path d="M26 23.500h12M26 28.200h12M26 32.900h7.5" fill="none" stroke="#5d4b32" stroke-width="2.2" stroke-linecap="round"/>',
  ],
  journal: [
    '<path d="M12 5.500h23a3 3 0 0 1 3 3V39H13a4 4 0 0 1-4-4V8.500a3 3 0 0 1 3-3z" fill="#93402f" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M38 35H13a3.7 3.7 0 0 0 0 7.500h25z" fill="#ecdfc0" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M15 5.500V35" stroke="#6a2a20" stroke-width="2.4"/>',
    '<path d="M27 35v10.500l3-2.6 3 2.600V35z" fill="#d6a64e" stroke="#1b130b" stroke-width="1.6" stroke-linejoin="round"/>',
    '<rect x="20" y="12" width="13" height="8.5" rx="1" fill="#dcb869" stroke="#1b130b" stroke-width="1.4"/>',
    '<path d="M23 16.200h7" stroke="#5d4b32" stroke-width="1.8" stroke-linecap="round"/>',
  ],
  calendar: [
    '<rect x="6.5" y="9" width="35" height="33" rx="3" fill="#efe4c6" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M6.5 19v-7a3 3 0 0 1 3-3h29a3 3 0 0 1 3 3v7z" fill="#a5402f" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<rect x="14" y="4.5" width="4" height="9" rx="2" fill="#d6a64e" stroke="#1b130b" stroke-width="1.6"/>',
    '<rect x="30" y="4.5" width="4" height="9" rx="2" fill="#d6a64e" stroke="#1b130b" stroke-width="1.6"/>',
    '<g fill="#bfae86"><rect x="11.5" y="23.5" width="5" height="4.5"/><rect x="18.2" y="23.5" width="5" height="4.5"/><rect x="24.9" y="23.5" width="5" height="4.5"/><rect x="31.6" y="23.5" width="5" height="4.5"/><rect x="11.5" y="31.5" width="5" height="4.5"/><rect x="18.2" y="31.5" width="5" height="4.5"/><rect x="31.6" y="31.5" width="5" height="4.5"/></g>',
    '<rect x="24.4" y="31" width="6" height="5.5" fill="#a5402f"/>',
  ],
  money: [
    '<g transform="rotate(-9 22 20)"><rect x="3.5" y="10" width="37" height="20" rx="2" fill="#7c9565" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><rect x="7" y="13.3" width="30" height="13.4" fill="none" stroke="#4d6340" stroke-width="1.5"/><ellipse cx="22" cy="20" rx="5" ry="5.5" fill="#c8d0a4" stroke="#4d6340" stroke-width="1.5"/></g>',
    '<g fill="#d6a64e" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M22 33.500v6.200c0 2.1 4.3 3.8 9.7 3.800s9.7-1.7 9.7-3.800v-6.200z"/><path d="M22 36.700c0 2.1 4.3 3.8 9.7 3.800s9.7-1.7 9.7-3.8" fill="none" stroke-width="1.7"/><ellipse cx="31.7" cy="33.3" rx="9.7" ry="3.9" fill="#edca7c"/></g>',
  ],
  politics: [
    '<path d="M24 8V2.800h7.500l-2 2.3 2 2.300H24" fill="#a5402f" stroke="#1b130b" stroke-width="1.7" stroke-linejoin="round"/>',
    '<rect x="21.5" y="8" width="5" height="4.5" fill="#e9dcb9" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M14.5 22.500c0-6.5 3.9-10.3 9.5-10.300s9.5 3.8 9.5 10.300z" fill="#d9c799" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M20 21.500c0-4 1.5-7 4-8.5 2.5 1.5 4 4.5 4 8.5" fill="none" stroke="#8e7a50" stroke-width="1.5"/>',
    '<rect x="13" y="22.5" width="22" height="5" fill="#efe4c6" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<rect x="7" y="27.5" width="34" height="10.5" fill="#e9dcb9" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M12.5 30.500v7M18 30.500v7M30 30.500v7M35.5 30.500v7" stroke="#8e7a50" stroke-width="2.2"/>',
    '<path d="M21.5 38v-5.500a2.5 2.5 0 0 1 5 0V38z" fill="#5a4028"/>',
    '<path d="M4 38h40v5H4z" fill="#cbb98c" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
  ],
  news: [
    '<path d="M36 14h6.500v23.500A4.5 4.5 0 0 1 38 42H33z" fill="#cdbf9b" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M5.5 7H36v31a4 4 0 0 0 3 4H10a4.5 4.5 0 0 1-4.5-4.500z" fill="#efe6cf" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<rect x="10" y="11.5" width="21.5" height="5" fill="#2c2318"/>',
    '<rect x="10" y="20.5" width="10" height="9" fill="#6f8f92" stroke="#1b130b" stroke-width="1.3"/>',
    '<path d="M24 22h7.500M24 26h7.500M24 30h7.500M10 34.200h21.500M10 38h15" stroke="#7b6a4c" stroke-width="2" stroke-linecap="round"/>',
  ],
  people: [
    '<path d="M20.5 41.500c.7-9.5 4.7-13.5 11.5-13.500s11 4 11.7 13.500z" fill="#4c6f78" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<circle cx="32" cy="18.5" r="6.8" fill="#e2b48c" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M25 18.500c-.6-6 2.8-9 7-9s7.6 3 7 9c-1.8-3.3-4.2-4.7-7-4.700s-5.2 1.4-7 4.700z" fill="#8a5a2e" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M3.8 43.500c.8-10 5.2-14.3 12.7-14.300s11.9 4.3 12.7 14.300z" fill="#8c392d" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M13 29.800l3.5 5 3.5-5z" fill="#efe6cf" stroke="#1b130b" stroke-width="1.4" stroke-linejoin="round"/>',
    '<circle cx="16.5" cy="19.5" r="7.4" fill="#8f5637" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M9 19c-.4-6.5 3-9.8 7.5-9.800S24.4 12.5 24 19c-1.9-3-4.4-4.2-7.5-4.200S10.9 16 9 19z" fill="#2a1d14" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
  ],
  travel: [
    '<path d="M4.5 13.500l12.5-4.500v29.500L4.5 43z" fill="#d8caa0" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M17 9l14 4.500V43l-14-4.500z" fill="#efe4c6" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M31 13.500L43.5 9v29.500L31 43z" fill="#d8caa0" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M5.5 33.500l10.5-5v9.300l-10.5 3.800z" fill="#8ea274"/>',
    '<path d="M8 24c5-4 7 1.5 12 .5s5 6 10 7" fill="none" stroke="#a5402f" stroke-width="2.2" stroke-linecap="round" stroke-dasharray=".1 4.2"/>',
    '<path d="M33.5 5c4.6 0 7.5 3.1 7.5 7.2 0 5.3-7.5 13.3-7.5 13.300S26 17.5 26 12.200C26 8.1 28.9 5 33.5 5z" fill="#b8432f" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<circle cx="33.5" cy="12.2" r="2.9" fill="#efe4c6" stroke="#1b130b" stroke-width="1.4"/>',
  ],
  guide: [
    '<path d="M3.5 13.500v27c8.5-.6 15 .3 20.5 3 5.5-2.7 12-3.6 20.5-3v-27z" fill="#3f6470" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M24 12.500C19.5 8.7 13.8 7.3 6.5 7.500V36c7.3-.2 13 .9 17.5 4z" fill="#f1e7cd" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M24 12.500c4.5-3.8 10.2-5.2 17.5-5V36c-7.3-.2-13 .9-17.5 4z" fill="#e2d5b2" stroke="#1b130b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    '<path d="M10.5 15c3.5 0 6.3.7 9 2.200M10.5 20.500c3.5 0 6.3.7 9 2.200M10.5 26c3.5 0 6.3.7 9 2.2" fill="none" stroke="#7b6a4c" stroke-width="2" stroke-linecap="round"/>',
    '<path d="M29.5 18.500c.2-2.3 1.7-3.6 3.8-3.6 2.2 0 3.7 1.3 3.7 3.2 0 2.9-3.6 3-3.6 6" fill="none" stroke="#a5402f" stroke-width="2.8" stroke-linecap="round"/>',
    '<circle cx="33.4" cy="29" r="1.9" fill="#a5402f"/>',
  ],
};

/**
 * The one side menu: a single framed column, one button per screen in this order, each
 * opening its screen through `data-tab`. `titles` names each key.
 */
export function mountRail(host, keys, titles) {
  host.replaceChildren(
    ...keys.map((key) => {
      const button = makeButton({ className: "side-button" });
      button.dataset.tab = key;
      button.dataset.name = titles[key];
      button.setAttribute("aria-label", titles[key]);
      button.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">${ICONS[key].join("")}</svg>`;
      return button;
    }),
  );
}
