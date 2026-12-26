import fs from 'node:fs';
import path from 'node:path';

const defaultSkinDir = 'C:\\Users\\Bradl\\OneDrive\\Documents\\VirtualDJ\\Skins\\Default';
const renderedAssetsDir = path.resolve('build', '_curzaoke-skin-assets');
const outSkinsRoot = path.resolve('public', 'vdj-skins');
const outSkinFolder = path.join(outSkinsRoot, 'Curzaoke Pro');
const oldZipPath = path.join(outSkinsRoot, 'Curzaoke Pro.zip');

if (!fs.existsSync(path.join(defaultSkinDir, 'Pro.xml'))) {
  console.error('Missing Default Pro.xml at', defaultSkinDir);
  process.exit(1);
}

const metaPath = path.join(renderedAssetsDir, 'meta.json');
const renderedGfxPath = path.join(renderedAssetsDir, 'gfx-pro.png');
if (!fs.existsSync(metaPath) || !fs.existsSync(renderedGfxPath)) {
  console.error('Missing rendered 3D sprites! Run render-curzaoke-assets.mjs first.');
  process.exit(1);
}
const { baseY } = JSON.parse(fs.readFileSync(metaPath, 'utf8'));

// Build directly as an UNPACKED VirtualDJ skin folder (ZERO manual unzipping needed!)
fs.rmSync(outSkinFolder, { recursive: true, force: true });
if (fs.existsSync(oldZipPath)) fs.unlinkSync(oldZipPath);
fs.mkdirSync(outSkinFolder, { recursive: true });

fs.copyFileSync(renderedGfxPath, path.join(outSkinFolder, 'gfx-pro.png'));
for (const asset of ['pro.png', 'icons_daylight.png']) {
  const src = path.join(defaultSkinDir, asset);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(outSkinFolder, asset));
  }
}

let xml = fs.readFileSync(path.join(defaultSkinDir, 'Pro.xml'), 'utf8');

// 1. Rebrand skin header
xml = xml.replace(
  /<skin name="VirtualDJ • Pro"([^>]*)comment="[^"]*"([^>]*)author="[^"]*">/,
  '<skin name="Curzaoke • Pro"$1comment="Curzaoke 3D Midnight Sapphire & Gold • Pro Karaoke Layout"$2author="Curzaoke">'
);

// Replace bitmap background tile with clean deep Curzaoke Midnight Navy
xml = xml.replace(
  /<background x="1817" y="0" width="100" height="100" repeat="true" condition="var_equal '@\$colorscheme' 0"\/>/,
  '<background color="#050a1a" condition="var_equal \'@$colorscheme\' 0"/>'
);
xml = xml.replace(
  /<background x="1817" y="210" width="100" height="100" repeat="true" condition="var_equal '@\$colorscheme' 1"\/>/,
  '<background color="#030712" condition="var_equal \'@$colorscheme\' 1"/>'
);

// 2. Apply Curzaoke Midnight Sapphire (Deck A) & Liquid Gold (Deck B) + Elevated 3D Contrast Palette
const colorReplacements = [
  ['<define color="deckcolor" value="#156c89" deck="left"/>', '<define color="deckcolor" value="#2563eb" deck="left"/>'],
  ['<define color="deckcolor" value="#156c89" deck="1"/>', '<define color="deckcolor" value="#2563eb" deck="1"/>'],
  ['<define color="deckcolorbright" value="#1e7b96" deck="1"/>', '<define color="deckcolorbright" value="#38bdf8" deck="1"/>'],
  ['<define color="deckcolordark" value="#0d5269" deck="1"/>', '<define color="deckcolordark" value="#1d4ed8" deck="1"/>'],
  ['<define color="deckcolor_invert" value="#1e7b96" deck="1"/>', '<define color="deckcolor_invert" value="#38bdf8" deck="1"/>'],
  ['<define color="buttonon" value="#156c89" deck="1"/>', '<define color="buttonon" value="#2563eb" deck="1"/>'],
  ['<define color="buttonover" value="#233d48" deck="1"/>', '<define color="buttonover" value="#1d3b85" deck="1"/>'],
  ['<define color="buttonselected" value="#17313b" deck="1"/>', '<define color="buttonselected" value="#1b3473" deck="1"/>'],
  ['<define color="padbuttonselected" value="#17313b" deck="1"/>', '<define color="padbuttonselected" value="#1b3473" deck="1"/>'],
  ['<define color="textdeck" value="#1e7b96" deck="1"/>', '<define color="textdeck" value="#60a5fa" deck="1"/>'],
  ['<define color="faderinon" value="#156c89" deck="1"/>', '<define color="faderinon" value="#2563eb" deck="1"/>'],
  ['<define color="faderinon" value="#136b87" deck="left"/>', '<define color="faderinon" value="#2563eb" deck="left"/>'],
  ['<define color="faderinleft" value="#1e7695" />', '<define color="faderinleft" value="#38bdf8" />'],
  ['<define color="knobfillon" value="#156c89" deck="1"/>', '<define color="knobfillon" value="#2563eb" deck="1"/>'],
  ['<define color="knobfillon" value="#106b81" deck="left"/>', '<define color="knobfillon" value="#2563eb" deck="left"/>'],
  ['<define color="waveform_active1" value="#156c89"/>', '<define color="waveform_active1" value="#38bdf8"/>'],
  ['<define color="waveform_passive1" value="#0d5269"/>', '<define color="waveform_passive1" value="#1d4ed8"/>'],
  ['<define color="colorhigh" value="#156c89" deck="1"/>', '<define color="colorhigh" value="#38bdf8" deck="1"/>'],
  ['<define color="colormed" value="#0d5269" deck="1"/>', '<define color="colormed" value="#2563eb" deck="1"/>'],
  ['<define color="colorbass" value="#0b4051" deck="1"/>', '<define color="colorbass" value="#1e3a8a" deck="1"/>'],

  ['<define color="deckcolor" value="#ac2f37" deck="right"/>', '<define color="deckcolor" value="#d4a024" deck="right"/>'],
  ['<define color="deckcolor" value="#ac2f37" deck="2"/>', '<define color="deckcolor" value="#d4a024" deck="2"/>'],
  ['<define color="deckcolorbright" value="#b73841" deck="2"/>', '<define color="deckcolorbright" value="#f8e49c" deck="2"/>'],
  ['<define color="deckcolordark" value="#8e1e25" deck="2"/>', '<define color="deckcolordark" value="#996e14" deck="2"/>'],
  ['<define color="deckcolor_invert" value="#b73841" deck="2"/>', '<define color="deckcolor_invert" value="#f8e49c" deck="2"/>'],
  ['<define color="buttonon" value="#ac2f37" deck="2"/>', '<define color="buttonon" value="#d4a024" deck="2"/>'],
  ['<define color="buttonon" value="#b03239" deck="right"/>', '<define color="buttonon" value="#d4a024" deck="right"/>'],
  ['<define color="buttonover" value="#502b2f" deck="2"/>', '<define color="buttonover" value="#4d3b14" deck="2"/>'],
  ['<define color="buttonselected" value="#53181e" deck="2"/>', '<define color="buttonselected" value="#544012" deck="2"/>'],
  ['<define color="padbuttonselected" value="#53181e" deck="2"/>', '<define color="padbuttonselected" value="#544012" deck="2"/>'],
  ['<define color="textdeck" value="#b73841" deck="2"/>', '<define color="textdeck" value="#f8e49c" deck="2"/>'],
  ['<define color="faderinon" value="#ac2f37" deck="2"/>', '<define color="faderinon" value="#ecc968" deck="2"/>'],
  ['<define color="faderinon" value="#b0333b" deck="right"/>', '<define color="faderinon" value="#ecc968" deck="right"/>'],
  ['<define color="faderinright" value="#bb3536" />', '<define color="faderinright" value="#f8e49c" />'],
  ['<define color="knobfillon" value="#ac2f37" deck="2"/>', '<define color="knobfillon" value="#ecc968" deck="2"/>'],
  ['<define color="knobfillon" value="#b0333b" deck="right"/>', '<define color="knobfillon" value="#ecc968" deck="right"/>'],
  ['<define color="waveform_active2" value="#ac2f37"/>', '<define color="waveform_active2" value="#f8e49c"/>'],
  ['<define color="waveform_passive2" value="#8e1e25"/>', '<define color="waveform_passive2" value="#a17415"/>'],
  ['<define color="colorhigh" value="#ac2f37" deck="2"/>', '<define color="colorhigh" value="#f8e49c" deck="2"/>'],
  ['<define color="colormed" value="#8e1e25" deck="2"/>', '<define color="colormed" value="#d4a024" deck="2"/>'],
  ['<define color="colorbass" value="#7a121a" deck="2"/>', '<define color="colorbass" value="#78530d" deck="2"/>'],
  ['<define color="scratch1" value="#ff0013" deck="2"/>', '<define color="scratch1" value="#f8e49c" deck="2"/>'],
  ['<define color="scratch2" value="#ff0013" deck="2"/>', '<define color="scratch2" value="#d4a024" deck="2"/>'],

  ['<define color="background" value="#36373a"/>', '<define color="background" value="#0c1532"/>'],
  ['<define color="background2" value="#323336"/>', '<define color="background2" value="#080e24"/>'],
  ['<define color="background3" value="#3a3b3e"/>', '<define color="background3" value="#152452"/>'],
  ['<define color="dropdown" value="#1d1e1f"/>', '<define color="dropdown" value="#070d22"/>'],
  ['<define color="dropdownon" value="#191a1b"/>', '<define color="dropdownon" value="#192e66"/>'],
  ['<define color="decktabs" value="#2b2c2f"/>', '<define color="decktabs" value="#0a122b"/>'],
  ['<define color="mixerbackground" value="#2f3033"/>', '<define color="mixerbackground" value="#0a122b"/>'],
  ['<define color="faderbackground" value="#2f3033"/>', '<define color="faderbackground" value="#0a122b"/>'],
  ['<define color="topmenu" value="#323234"/>', '<define color="topmenu" value="#060b1e"/>'],
  ['<define color="vubackground" value="#2b2c2f"/>', '<define color="vubackground" value="#070d22"/>'],
  ['<define color="display" value="#131315"/>', '<define color="display" value="#040714"/>'],
  ['<define color="waveformbackground" value="#101113"/>', '<define color="waveformbackground" value="#030611"/>'],
  ['<define color="browserback" value="#131315"/>', '<define color="browserback" value="#060a1a"/>'],
  ['<define color="browserstripe" value="#212224"/>', '<define color="browserstripe" value="#0c1533"/>'],
  ['<define color="browserover" value="#1b1e20"/>', '<define color="browserover" value="#152759"/>'],
  ['<define color="browseroverstripe" value="#1d2022"/>', '<define color="browseroverstripe" value="#182d66"/>'],
  ['<define color="browser_selected" value="#393a3b"/>', '<define color="browser_selected" value="#1f3b85"/>'],
  ['<define color="jogwheelbackground" value="#2f3033"/>', '<define color="jogwheelbackground" value="#0a122b"/>'],
  ['<define color="bordercolor" value="#1b1b1b"/>', '<define color="bordercolor" value="#2d4c91"/>'],
  ['<define color="bordercolor2" value="#242424"/>', '<define color="bordercolor2" value="#4267bd"/>'],
  ['<define color="bordercolor3" value="#252628"/>', '<define color="bordercolor3" value="#3657a6"/>'],
  ['<define color="buttonoff" value="#292a2d"/>', '<define color="buttonoff" value="#142454"/>'],
  ['<define color="buttonon" value="#4f5076" deck="master"/>', '<define color="buttonon" value="#d4a024" deck="master"/>'],
  ['<define color="buttonselected" value="#4f5076" deck="master"/>', '<define color="buttonselected" value="#d4a024" deck="master"/>'],
  ['<define color="mbuttonon" value="#4f5076"/>', '<define color="mbuttonon" value="#d4a024"/>'],
  ['<define color="knobfillmaster" value="#4f5076" />', '<define color="knobfillmaster" value="#f8e49c" />'],
];

for (const [from, to] of colorReplacements) {
  xml = xml.split(from).join(to);
}

// 3. Soften sharp corners across ALL deck/mixer/pad buttons into sculpted 3D rounded pads!
xml = xml.replace(/border_size="1" radius="2"\/>/g, 'border_size="1" radius="7"/>');
xml = xml.replace(
  /<selected color="buttonon" shape="square" border="bordercolor" border_size="1" radius="7"\/>/g,
  '<selected color="buttonon" shape="square" border="deckcolorbright" border_size="2" radius="7"/>'
);
xml = xml.replace(
  /<down color="buttonon" shape="square" border="bordercolor" border_size="1" radius="7"\/>/g,
  '<down color="buttonon" shape="square" border="deckcolorbright" border_size="2" radius="7"/>'
);

// 4. Inject 3D Glossy Curzaoke Top-Bar Controls in the 100% OPEN zones (ZERO overlap with Beat Matcher or Master!)
const yOff = baseY + 8;
const yOver = baseY + 44;
const yOn = baseY + 80;

const curzaokeTopBarSnippet = `
		<!-- Curzaoke 3D Left Top-Bar Badge & QR Toggle (x=618..820 — 100% Clear of Beat Analyser!) -->
		<group name="curzaoke_pro_left" x="618" y="8">
			<visual>
				<pos x="+0" y="+0"/>
				<size width="124" height="28"/>
				<off x="10" y="${yOff}"/>
			</visual>

			<button action="setting 'videoLogo' toggle" query="setting 'videoLogo'">
				<pos x="+130" y="+0"/>
				<size width="74" height="28"/>
				<off x="150" y="${yOff}"/>
				<over x="150" y="${yOver}"/>
				<on x="150" y="${yOn}"/>
				<down x="150" y="${yOn}"/>
			</button>
		</group>

		<!-- Curzaoke 3D Right Top-Bar Karaoke & Video Buttons (x=1104..1250 — 100% Clear of Beat Matcher & Master!) -->
		<group name="curzaoke_pro_right" x="1104" y="8">
			<button action="browser_window karaoke">
				<pos x="+0" y="+0"/>
				<size width="74" height="28"/>
				<off x="240" y="${yOff}"/>
				<over x="240" y="${yOver}"/>
				<down x="240" y="${yOn}"/>
			</button>

			<button action="video" query="video">
				<pos x="+80" y="+0"/>
				<size width="66" height="28"/>
				<off x="330" y="${yOff}"/>
				<over x="330" y="${yOver}"/>
				<on x="330" y="${yOn}"/>
				<down x="330" y="${yOn}"/>
			</button>
		</group>
		<group name="topbar_status" x="1300" y="8">`;

if (!xml.includes('<group name="topbar_status" x="1300" y="8">')) {
  console.error('Could not find topbar_status anchor in Pro.xml');
  process.exit(1);
}
xml = xml.replace('<group name="topbar_status" x="1300" y="8">', curzaokeTopBarSnippet);

fs.writeFileSync(path.join(outSkinFolder, 'Curzaoke Pro.xml'), xml, 'utf8');
console.log(`Built unpacked 3D Curzaoke VirtualDJ skin folder: ${outSkinFolder}`);
