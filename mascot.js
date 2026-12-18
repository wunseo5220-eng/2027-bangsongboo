// 방송부 마스코트: 마이크 든 여우 + 헤드셋 낀 토끼 (오리지널 그림)
// duo(): 둘이 같이 / fox(), bunny(): 한 마리씩 (얼굴만)
const MASCOT = (() => {
  const S = 'stroke="#2B2A33" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"';
  const foxBody = `
    <path d="M44 136 C10 134 4 104 20 84 C26 100 34 108 48 112 Z" fill="#FF9A4D" ${S}/>
    <path d="M20 84 C16 92 16 100 20 106 C24 98 22 90 20 84Z" fill="#FFF4E6"/>
    <rect x="46" y="108" width="48" height="42" rx="20" fill="#FF9A4D" ${S}/>
    <ellipse cx="70" cy="132" rx="14" ry="13" fill="#FFF4E6"/>`;
  const foxHead = `
    <path d="M40 74 L44 30 L68 56 Z" fill="#FF9A4D" ${S}/><path d="M46 64 L48 42 L60 56 Z" fill="#FFD9BC"/>
    <path d="M100 74 L96 30 L72 56 Z" fill="#FF9A4D" ${S}/><path d="M94 64 L92 42 L80 56 Z" fill="#FFD9BC"/>
    <ellipse cx="70" cy="82" rx="36" ry="30" fill="#FF9A4D" ${S}/>
    <path d="M37 88 Q70 74 103 88 Q98 110 70 112 Q42 110 37 88Z" fill="#FFF4E6"/>
    <ellipse cx="57" cy="82" rx="3.6" ry="4.4" fill="#2B2A33"/><ellipse cx="83" cy="82" rx="3.6" ry="4.4" fill="#2B2A33"/>
    <circle cx="58.3" cy="80.4" r="1.3" fill="#fff"/><circle cx="84.3" cy="80.4" r="1.3" fill="#fff"/>
    <ellipse cx="70" cy="93" rx="4.6" ry="3.4" fill="#2B2A33"/>
    <path d="M64 99 Q67 102 70 99 Q73 102 76 99" fill="none" ${S} stroke-width="2"/>
    <ellipse cx="48" cy="95" rx="5" ry="3" fill="#FFB0A8" opacity=".85"/><ellipse cx="92" cy="95" rx="5" ry="3" fill="#FFB0A8" opacity=".85"/>`;
  const mic = `
    <rect x="98" y="112" width="7" height="22" rx="3" fill="#2B2A33" transform="rotate(18 101 123)"/>
    <circle cx="106" cy="108" r="9" fill="#FF6B6B" ${S}/>
    <path d="M101 105 h10 M100 109 h12" stroke="#fff" stroke-width="1.6" opacity=".7"/>
    <circle cx="92" cy="126" r="6" fill="#FF9A4D" ${S}/>`;
  const bunnyBody = `
    <rect x="128" y="110" width="44" height="40" rx="20" fill="#FFFDF8" ${S}/>
    <ellipse cx="150" cy="132" rx="12" ry="12" fill="#FFEFF2"/>
    <circle cx="132" cy="126" r="6" fill="#FFFDF8" ${S}/><circle cx="168" cy="126" r="6" fill="#FFFDF8" ${S}/>`;
  const bunnyHead = `
    <g transform="rotate(-10 138 46)"><ellipse cx="138" cy="44" rx="10" ry="30" fill="#FFFDF8" ${S}/><ellipse cx="138" cy="46" rx="5" ry="21" fill="#FFC9D3"/></g>
    <g transform="rotate(12 162 46)"><ellipse cx="162" cy="44" rx="10" ry="30" fill="#FFFDF8" ${S}/><ellipse cx="162" cy="46" rx="5" ry="21" fill="#FFC9D3"/></g>
    <ellipse cx="150" cy="86" rx="32" ry="28" fill="#FFFDF8" ${S}/>
    <path d="M117 82 A33 33 0 0 1 183 82" fill="none" stroke="#FFC93C" stroke-width="6" stroke-linecap="round"/>
    <rect x="111" y="74" width="12" height="20" rx="6" fill="#FFC93C" ${S}/><rect x="177" y="74" width="12" height="20" rx="6" fill="#FFC93C" ${S}/>
    <path d="M117 94 Q120 106 134 104" fill="none" stroke="#2B2A33" stroke-width="2.4" stroke-linecap="round"/><circle cx="135" cy="104" r="3" fill="#2B2A33"/>
    <ellipse cx="140" cy="86" rx="3.6" ry="4.4" fill="#2B2A33"/><ellipse cx="160" cy="86" rx="3.6" ry="4.4" fill="#2B2A33"/>
    <circle cx="141.3" cy="84.4" r="1.3" fill="#fff"/><circle cx="161.3" cy="84.4" r="1.3" fill="#fff"/>
    <path d="M147 94 h6 l-3 3.4 z" fill="#FF8FA3" stroke="#FF8FA3" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M150 97.5 v2 M146 100 Q148 102.5 150 100 Q152 102.5 154 100" fill="none" stroke="#2B2A33" stroke-width="1.8" stroke-linecap="round"/>
    <ellipse cx="132" cy="96" rx="5" ry="3" fill="#FFB0A8" opacity=".85"/><ellipse cx="168" cy="96" rx="5" ry="3" fill="#FFB0A8" opacity=".85"/>`;
  const svg = (vb, body, cls) => `<svg class="${cls || ""}" viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;
  return {
    duo: cls => svg("0 8 200 148", foxBody + bunnyBody + foxHead + bunnyHead + mic, cls),
    heads: cls => svg("28 10 166 110", foxHead + bunnyHead, cls),
    fox: cls => svg("30 22 80 96", foxHead, cls),
    bunny: cls => svg("106 10 86 110", bunnyHead, cls)
  };
})();
