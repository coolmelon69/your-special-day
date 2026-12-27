/**
 * The drawings on the diary's built-in postcards, all original to this app.
 *
 * Kept as SVG strings, not components, so `postcardDesigns.check.ts` can read
 * them under plain `node`. They are constants written here, never built from
 * anything a person typed, which is what makes it safe for PostcardFace to
 * place them as markup. The check file refuses scripts and outside addresses.
 */
const S = (w: number, h: number, s: string): string =>
  `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${s}</svg>`;
const rep = (n: number, f: (i: number) => string): string =>
  Array.from({length:n},(_,i)=>f(i)).join('');
const postmark = (x: number, y: number, c: string): string =>
  `<g fill="none" stroke="${c}" stroke-width="2.4" opacity=".75"><circle cx="${x}" cy="${y}" r="34"/><circle cx="${x}" cy="${y}" r="24"/>${rep(4,i=>`<path d="M${x+38} ${y-18+i*12}q14 -9 28 0t28 0t28 0"/>`)}</g>`;
const palm = (x: number, y: number, s: number, c: string): string =>
  `<g transform="translate(${x} ${y}) scale(${s})" fill="${c}"><path d="M-7 0C-2 -70 4 -130 34 -196l12 5C22 -130 14 -70 12 0z"/>${[[-160,1],[-125,.9],[-88,.8],[-48,.95],[-12,1],[24,.8]].map(([r,k])=>`<path transform="translate(40 -194) rotate(${r}) scale(${k})" d="M0 0C30 -26 78 -24 112 14C92 6 82 8 74 16C66 6 56 6 48 14C38 4 20 2 0 0z"/>`).join('')}<circle cx="34" cy="-184" r="9"/><circle cx="50" cy="-180" r="9"/></g>`;

const seaFront = S(600,400,`<path fill="#ffcf8f" d="M0 0h600v400H0z"/><path fill="#ffb27d" d="M0 78h600v150H0z"/><path fill="#ff9670" d="M0 150h600v80H0z"/><circle cx="330" cy="206" r="78" fill="#f4503f"/><path fill="#1f7f8e" d="M0 222h600v178H0z"/><path fill="#2f9aa5" d="M0 252q50 -12 100 0t100 0t100 0t100 0t100 0t100 0v148H0z"/><path fill="#4fb5b8" d="M0 296q50 -12 100 0t100 0t100 0t100 0t100 0t100 0v104H0z"/><g fill="#f4503f"><rect x="292" y="230" width="78" height="6" rx="3"/><rect x="304" y="244" width="56" height="5" rx="2.5"/><rect x="316" y="262" width="34" height="5" rx="2.5"/></g><g transform="translate(150 262)"><path fill="#13323c" d="M-62 0C-30 20 40 20 76 -8C64 24 40 34 0 34C-34 34 -54 24 -62 0z"/><path fill="#13323c" d="M-24 4v-24h44v24z"/><path fill="#fff3df" d="M-34 -18Q-2 -44 30 -18z"/><path fill="#13323c" d="M46 2l3 -38h3l3 34z"/><circle cx="50" cy="-41" r="7" fill="#13323c"/></g><path fill="#f7dfae" d="M0 400V352Q160 330 330 362T600 340V400z"/>${palm(500,372,1.25,'#13323c')}${palm(556,380,.86,'#1d4650')}<text x="34" y="84" font-family="Dancing Script" font-weight="600" font-size="62" fill="#13323c">Wish you</text><text x="62" y="138" font-family="Dancing Script" font-weight="600" font-size="62" fill="#13323c">were here</text>`);

const seaBack = S(600,400,`<path fill="#fbfaf6" d="M0 0h600v400H0z"/><path d="M364 40v320" stroke="#1f7f8e" stroke-width="2"/><text x="364" y="28" text-anchor="middle" font-family="DM Mono" font-size="11" letter-spacing="3" fill="#1f7f8e">POSTCARD</text><g><path fill="#fff" stroke="#1f7f8e" stroke-width="1.5" stroke-dasharray="4 3" d="M490 28h82v98h-82z"/><path fill="#ffb27d" d="M498 36h66v82h-66z"/><circle cx="531" cy="78" r="18" fill="#f4503f"/><path fill="#1f7f8e" d="M498 82q11 -5 22 0t22 0t22 0v36h-66z"/></g>${postmark(438,84,'#13323c')}<g stroke="#b9cdd0" stroke-width="1.6"><path d="M388 236h184M388 276h184M388 316h184"/></g>`);
/** The red, white and blue edge of an airmail envelope, `t` thick. */
const stripes = (w: number, h: number, t: number): string => {
  const colours = ["#d8344a", "#fff", "#23407f", "#fff"];
  const n = 28;
  const out: string[] = [];
  for (let i = -1; i < w / n + 1; i++) {
    const c = colours[(i + 1) % 4], x = i * n + t;
    out.push(`<path fill="${c}" d="M${x} 0h${n}l${-t} ${t}h${-n}z"/><path fill="${c}" d="M${x} ${h - t}h${n}l${-t} ${t}h${-n}z"/>`);
  }
  for (let i = 0; t + i * n < h - t; i++) {
    const c = colours[(i + 1) % 4], y = t + i * n + t / 2;
    out.push(`<path fill="${c}" d="M0 ${y}l${t} ${-t / 2}v${n}l${-t} ${t / 2}z"/><path fill="${c}" d="M${w - t} ${y}l${t} ${-t / 2}v${n}l${-t} ${t / 2}z"/>`);
  }
  return out.join("");
};

const airFront = S(600,400,`<path fill="#fff" d="M0 0h600v400H0z"/>${stripes(600,400,20)}<path fill="#e8f0f8" d="M20 20h560v360H20z"/><path d="M20 20l280 190L580 20" fill="none" stroke="#c3d3e5" stroke-width="2"/><g transform="translate(44 44)"><path fill="#23407f" d="M0 0h150v40H0z"/><text x="75" y="26" text-anchor="middle" font-family="DM Mono" font-size="15" letter-spacing="2" fill="#fff">BY AIR MAIL</text></g><g><path fill="#fff" d="M470 40h88v104h-88z"/><path fill="#d8344a" d="M478 48h72v88h-72z"/><path fill="#fff" d="M514 112C486 94 488 72 501 71c7 0 11 5 13 10c2 -5 6 -10 13 -10c13 1 15 23 -13 41z"/></g>${postmark(392,92,'#23407f')}<g stroke="#a9bdd6" stroke-width="1.6"><path d="M170 262h280M170 306h280"/></g>`);

const airBack = S(600,400,`<path fill="#fff" d="M0 0h600v400H0z"/>${stripes(600,400,20)}<path fill="#f3f7fb" d="M20 20h560v360H20z"/><g transform="translate(520 48) rotate(-18)" fill="#23407f"><path d="M-24 4L30 -12L4 22L-2 8z"/></g>`);

const petal = 'M0 0C-62 -34 -78 -112 -34 -142C-18 -154 -8 -140 0 -146C8 -140 18 -154 34 -142C78 -112 62 -34 0 0z';
const flower = (x: number, y: number, s: number, a: string, b: string, c: string): string =>
  `<g transform="translate(${x} ${y}) scale(${s})">${rep(5,i=>`<g transform="rotate(${i*72+12})"><path d="${petal}" fill="${i%2?a:b}"/><path d="M0 -18C-4 -60 -6 -90 -2 -122M0 -18C-16 -54 -28 -78 -32 -108M0 -18C16 -54 28 -78 30 -108" stroke="${c}" stroke-width="2.5" fill="none" opacity=".45"/></g>`)}<circle r="26" fill="${c}"/><path d="M0 0C34 -20 66 -58 84 -104" stroke="#ffd34f" stroke-width="9" stroke-linecap="round" fill="none"/>${[[84,-108],[70,-100],[94,-92],[76,-84],[62,-80],[84,-72],[92,-116],[74,-118]].map(p=>`<circle cx="${p[0]}" cy="${p[1]}" r="6.5" fill="#ffb700"/>`).join('')}</g>`;
const leaf = (x: number, y: number, r: number, s: number, c: string): string =>
  `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><path fill="${c}" d="M0 0C-52 -40 -56 -110 0 -176C56 -110 52 -40 0 0z"/><path d="M0 0V-160M0 -40l-26 -26M0 -40l26 -26M0 -80l-28 -28M0 -80l28 -28" stroke="#fff" stroke-width="2.5" opacity=".3" fill="none"/></g>`;

const bungaFront = S(400,560,`<path fill="#ffc9d6" d="M0 0h400v560H0z"/>${leaf(60,330,-52,1.25,'#1f6b4a')}${leaf(330,390,118,1.2,'#1f6b4a')}${leaf(300,190,38,1.15,'#2f8a5f')}${leaf(360,520,-24,.9,'#2f8a5f')}${flower(196,270,1.22,'#e0304f','#ee4562','#8f1233')}${flower(68,92,.5,'#e0304f','#ee4562','#8f1233')}<path fill="none" stroke="#fff" stroke-width="16" d="M8 8h384v544H8z"/><path fill="#fff" d="M62 474h276v62H62z"/><text x="200" y="518" text-anchor="middle" font-family="Cormorant Garamond" font-style="italic" font-weight="500" font-size="44" fill="#8f1233">for you, from me</text>`);

const bungaBack = S(400,560,`<path fill="#fff" d="M0 0h400v560H0z"/><path fill="none" stroke="#ffc9d6" stroke-width="16" d="M8 8h384v544H8z"/>${leaf(350,556,-40,.62,'#2f8a5f')}${leaf(318,560,-86,.5,'#1f6b4a')}${flower(330,496,.36,'#e0304f','#ee4562','#8f1233')}`);

const stars = [[40,60],[96,34],[150,96],[210,44],[62,140],[250,120],[180,168],[352,190],[30,220],[372,60],[120,206],[300,220]];

const bld = [[0,300,46],[42,262,40],[80,320,50],[126,236,34],[158,290,48],[204,256,40],[240,310,44],[282,226,36],[316,280,44],[358,300,46]];

const nightFront = S(400,560,`<path fill="#1b1a48" d="M0 0h400v560H0z"/><path fill="#28266a" d="M0 170h400v390H0z"/><path fill="#3a3590" d="M0 260h400v300H0z"/><circle cx="304" cy="92" r="44" fill="#fff0c2"/><circle cx="286" cy="82" r="38" fill="#1b1a48"/>${stars.map((p,i)=>`<circle cx="${p[0]}" cy="${p[1]}" r="${i%3?2:3.4}" fill="#fff0c2"/>`).join('')}${bld.map(([x,y,w],i)=>`<path fill="${i%2?'#151338':'#1f1c52'}" d="M${x} ${y}h${w}v${420-y}h${-w}z"/>${rep(3,r=>rep(2,c=>(r+c+i)%3?`<rect x="${x+8+c*16}" y="${y+14+r*22}" width="8" height="11" fill="#ffcf5c"/>`:''))}`).join('')}<path fill="#141230" d="M0 396h400v164H0z"/><path fill="#2a2750" d="M176 396h48L400 560H0z"/><g fill="#fff0c2"><path d="M198 404h4l1 14h-6zM196 430h8l2 22h-12zM193 470h14l4 32h-22zM187 524h26l5 36h-36z"/></g><g transform="translate(262 476)"><path fill="#ff5d73" d="M-52 0C-52 -22 -44 -26 -34 -28L-22 -50Q-18 -56 -10 -56H14Q24 -56 28 -48L38 -28C50 -26 56 -20 56 0V16H-52z"/><path fill="#ffd9a0" d="M-24 -30L-15 -46Q-13 -49 -9 -49H15Q20 -49 22 -45L29 -30z"/><circle cx="-34" cy="-8" r="7" fill="#fff0c2"/><circle cx="38" cy="-8" r="7" fill="#fff0c2"/><path fill="#141230" d="M-46 14h22v12h-22zM28 14h22v12H28zM-18 -4h40v6h-40z"/></g>`);

const nightBack = S(400,560,`<path fill="#1b1a48" d="M0 0h400v560H0z"/><path fill="none" stroke="#5a54b8" stroke-width="1.6" d="M18 18h364v524H18z"/><circle cx="342" cy="60" r="20" fill="#fff0c2"/><circle cx="333" cy="55" r="18" fill="#1b1a48"/>${[[300,44],[286,72],[360,96],[316,92]].map(p=>`<circle cx="${p[0]}" cy="${p[1]}" r="2.4" fill="#fff0c2"/>`).join('')}<path fill="#28266a" d="M20 498h24v-20h22v12h26v-28h18v36h30v-22h20v14h28v-34h16v42h34v-18h24v10h30v-26h20v34h32v-14h22v14h14v42H20z"/>`);

const snapFront = S(500,600,`<path fill="#fff" d="M0 0h500v600H0z"/><path fill="#e9e4f0" d="M30 30h440v440H30z"/>`);

const snapBack = S(500,600,`<path fill="#fff" d="M0 0h500v600H0z"/><path d="M40 74h420" stroke="#e0669f" stroke-width="2"/>`);

/** Plain card stock for the side a photo design has no picture of. Stretches to
 *  whatever shape the real card is. */
const stock = (s: string): string =>
  `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path fill="#fcfbfd" d="M0 0h100v100H0z"/>${s}</svg>`;
const rule = (d: string): string => `<path d="${d}" stroke="#cfc4dd" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`;

export const POSTCARD_ART: Record<string, string> = {
  "seaside-front": seaFront,
  "seaside-back": seaBack,
  "airmail-front": airFront,
  "airmail-back": airBack,
  "bunga-raya-front": bungaFront,
  "bunga-raya-back": bungaBack,
  "night-drive-front": nightFront,
  "night-drive-back": nightBack,
  "your-photo-front": snapFront,
  "your-photo-back": snapBack,
  "stock-front": stock(""),
  "stock-back-wide": stock(rule("M61 10v80")),
  "stock-back-tall": stock(rule("M9 80h82")),
};
