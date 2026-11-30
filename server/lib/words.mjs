/**
 * Family-friendly common 3-letter English words used in customer tracking codes.
 * Excludes I, L, and O (easy to confuse with 1 and 0) and offensive or harsh words.
 */
const RAW = `
ACE ACT ADD AGE AND ANT ANY APE ARC ARK ARM ART ASH ASK ATE AUK AWE AXE AYE
BAG BAM BAN BAR BAT BAY BED BEE BEG BET BUD BUG BUN BUS BUT BUY BYE
CAB CAM CAN CAP CAR CAT CAW CUB CUE CUP CUT
DAB DAD DAM DAY DEN DEW DRY DUB DUE DUG DYE
EAR EAT EGG EMU END ERA EVE EWE EYE
FAN FAR FED FEN FEW FEZ FRY FUN FUR
GAB GAP GAS GEE GEM GET GNU GUM GUT GYM
HAD HAM HAS HAT HAY HEM HEN HER HEW HEX HEY HUB HUE HUG HUM HUT
JAB JAM JAR JAW JAY JET JUG JUT
KEG KEN KEY
MAD MAN MAP MAT MAX MAY MEN MET MUD MUG MUM
NAB NAG NAP NET NEW NUB NUN NUT
PAD PAN PAR PAT PAW PAY PEA PEA PEG PEN PEP PER PET PEW PRY PUB PUG PUN PUP PUT
RAM RAN RAT RAW RAY RED REX RUE RUG RUM RUN RUT RYE
SAC SAD SAG SAP SAT SAW SAY SEA SEE SET SEW SHE SHY SKY SPY STY SUB SUE SUM SUN SUP
TAB TAD TAG TAN TAP TAR TAT TAX TEA TEE TEN THE THY TRY TUB TUG TUT TUX
URN USE
VAN VAT VEX
WAD WAG WAN WAS WAX WAY WEB WED WEE WET WHY WRY
YAK YAM YAP YAW YAY YEA YEP YES YET YEW YUM
ZAG ZAP ZED ZEN

AMP APT ARF ASP AWK
BAH BAP BEY
CAY CUE
DUN
EBB EFT ERR ETA
FAD FER FEY
GAD GAR GAT GUY
HAH HAJ HAP HEH HET HUN
JAG JUS
KAT KAY KEA KEX
MAC MAE MAG MAR MAS MAW MEM MEW MUS MUT
NAE NAH NAW NEB NED NEE NTH
PAC PAH PAM PAS PAV PEC PEP PER PUR PYE
RAG RAH RAJ RAS REC REF REM REN REP RET REV
SAE SAX SEC SEN SER SEZ SHA SPA SYN
TAE TAM TAU TAV TAW TED TEG TET TEW TSK TWA TYE
UGH UKE UME UTA UTE
VAC VAR VAS VAW VEE VET VUG
WAE WEN WEY WYE
YAH YAR YAS YEN YER
ZAX ZEE
`;

function clean(word) {
  return String(word || "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

const BANNED = new Set(
  // Extra safety: never allow these even if they slipped into RAW.
  "ASS SEX FAG CUM TIT PEE BUM GAY GOD GUN DIE WAR RAP GIT SOD WET PUS FAT HAG GAG CUR DAM".split(
    /\s+/
  )
);

const unique = new Set();
for (const token of RAW.split(/\s+/)) {
  const w = clean(token);
  if (w.length !== 3) continue;
  if (/[ILO]/.test(w)) continue;
  if (BANNED.has(w)) continue;
  unique.add(w);
}

export const WORDS = Object.freeze([...unique].sort());
export const WORD_SET = new Set(WORDS);

if (WORDS.length < 200) {
  throw new Error(`Word list too short (${WORDS.length}); need a few hundred entries`);
}

export function isAllowedWord(word) {
  return WORD_SET.has(clean(word));
}

export function pickWord(avoid) {
  const skip = clean(avoid);
  const pool = skip ? WORDS.filter((w) => w !== skip) : WORDS;
  return pool[Math.floor(Math.random() * pool.length)];
}
