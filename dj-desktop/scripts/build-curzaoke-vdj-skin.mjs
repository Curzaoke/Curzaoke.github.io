import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const defaultSkinDir = 'C:\\Users\\Bradl\\OneDrive\\Documents\\VirtualDJ\\Skins\\Default';
const outDir = path.resolve('public', 'vdj-skins');
const stageDir = path.resolve('build', '_curzaoke-skin-stage');
const outZip = path.join(outDir, 'Curzaoke Pro.zip');

if (!fs.existsSync(path.join(defaultSkinDir, 'Pro.xml'))) {
  console.error('Missing Default Pro.xml at', defaultSkinDir);
  process.exit(1);
}

fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

// Copy required VirtualDJ 2026 Pro graphic assets
for (const asset of ['gfx-pro.png', 'pro.png', 'icons_daylight.png']) {
  const src = path.join(defaultSkinDir, asset);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(stageDir, asset));
  }
}

let xml = fs.readFileSync(path.join(defaultSkinDir, 'Pro.xml'), 'utf8');

// 1. Rebrand skin header
xml = xml.replace(
  /<skin name="VirtualDJ • Pro"([^>]*)comment="[^"]*"([^>]*)author="[^"]*">/,
  '<skin name="Curzaoke • Pro"$1comment="Curzaoke Midnight Gold & Sapphire • Pro Karaoke Layout"$2author="Curzaoke">'
);

// Replace bitmap background tile with clean solid Curzaoke Midnight Navy so the whole chassis matches!
xml = xml.replace(
  /<background x="1817" y="0" width="100" height="100" repeat="true" condition="var_equal '@\$colorscheme' 0"\/>/,
  '<background color="#070c1e" condition="var_equal \'@$colorscheme\' 0"/>'
);
xml = xml.replace(
  /<background x="1817" y="210" width="100" height="100" repeat="true" condition="var_equal '@\$colorscheme' 1"\/>/,
  '<background color="#050814" condition="var_equal \'@$colorscheme\' 1"/>'
);

// 2. Apply Curzaoke Midnight-Navy, Electric Sapphire (Deck A), & Stage Gold (Deck B) color palette!
const colorReplacements = [
  // Deck 1 / Left -> Curzaoke Electric Sapphire
  ['<define color="deckcolor" value="#156c89" deck="left"/>', '<define color="deckcolor" value="#2563eb" deck="left"/>'],
  ['<define color="deckcolor" value="#156c89" deck="1"/>', '<define color="deckcolor" value="#2563eb" deck="1"/>'],
  ['<define color="deckcolorbright" value="#1e7b96" deck="1"/>', '<define color="deckcolorbright" value="#38bdf8" deck="1"/>'],
  ['<define color="deckcolordark" value="#0d5269" deck="1"/>', '<define color="deckcolordark" value="#1d4ed8" deck="1"/>'],
  ['<define color="deckcolor_invert" value="#1e7b96" deck="1"/>', '<define color="deckcolor_invert" value="#38bdf8" deck="1"/>'],
  ['<define color="buttonon" value="#156c89" deck="1"/>', '<define color="buttonon" value="#2563eb" deck="1"/>'],
  ['<define color="buttonover" value="#233d48" deck="1"/>', '<define color="buttonover" value="#162957" deck="1"/>'],
  ['<define color="buttonselected" value="#17313b" deck="1"/>', '<define color="buttonselected" value="#13244c" deck="1"/>'],
  ['<define color="padbuttonselected" value="#17313b" deck="1"/>', '<define color="padbuttonselected" value="#13244c" deck="1"/>'],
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

  // Deck 2 / Right -> Curzaoke Stage Gold
  ['<define color="deckcolor" value="#ac2f37" deck="right"/>', '<define color="deckcolor" value="#c9961f" deck="right"/>'],
  ['<define color="deckcolor" value="#ac2f37" deck="2"/>', '<define color="deckcolor" value="#c9961f" deck="2"/>'],
  ['<define color="deckcolorbright" value="#b73841" deck="2"/>', '<define color="deckcolorbright" value="#ecc968" deck="2"/>'],
  ['<define color="deckcolordark" value="#8e1e25" deck="2"/>', '<define color="deckcolordark" value="#996e14" deck="2"/>'],
  ['<define color="deckcolor_invert" value="#b73841" deck="2"/>', '<define color="deckcolor_invert" value="#ecc968" deck="2"/>'],
  ['<define color="buttonon" value="#ac2f37" deck="2"/>', '<define color="buttonon" value="#c9961f" deck="2"/>'],
  ['<define color="buttonon" value="#b03239" deck="right"/>', '<define color="buttonon" value="#c9961f" deck="right"/>'],
  ['<define color="buttonover" value="#502b2f" deck="2"/>', '<define color="buttonover" value="#3b2f12" deck="2"/>'],
  ['<define color="buttonselected" value="#53181e" deck="2"/>', '<define color="buttonselected" value="#423210" deck="2"/>'],
  ['<define color="padbuttonselected" value="#53181e" deck="2"/>', '<define color="padbuttonselected" value="#423210" deck="2"/>'],
  ['<define color="textdeck" value="#b73841" deck="2"/>', '<define color="textdeck" value="#f5dc86" deck="2"/>'],
  ['<define color="faderinon" value="#ac2f37" deck="2"/>', '<define color="faderinon" value="#d4af37" deck="2"/>'],
  ['<define color="faderinon" value="#b0333b" deck="right"/>', '<define color="faderinon" value="#d4af37" deck="right"/>'],
  ['<define color="faderinright" value="#bb3536" />', '<define color="faderinright" value="#ecc968" />'],
  ['<define color="knobfillon" value="#ac2f37" deck="2"/>', '<define color="knobfillon" value="#d4af37" deck="2"/>'],
  ['<define color="knobfillon" value="#b0333b" deck="right"/>', '<define color="knobfillon" value="#d4af37" deck="right"/>'],
  ['<define color="waveform_active2" value="#ac2f37"/>', '<define color="waveform_active2" value="#ecc968"/>'],
  ['<define color="waveform_passive2" value="#8e1e25"/>', '<define color="waveform_passive2" value="#996e14"/>'],
  ['<define color="colorhigh" value="#ac2f37" deck="2"/>', '<define color="colorhigh" value="#ecc968" deck="2"/>'],
  ['<define color="colormed" value="#8e1e25" deck="2"/>', '<define color="colormed" value="#c9961f" deck="2"/>'],
  ['<define color="colorbass" value="#7a121a" deck="2"/>', '<define color="colorbass" value="#78530d" deck="2"/>'],
  ['<define color="scratch1" value="#ff0013" deck="2"/>', '<define color="scratch1" value="#ecc968" deck="2"/>'],
  ['<define color="scratch2" value="#ff0013" deck="2"/>', '<define color="scratch2" value="#d4af37" deck="2"/>'],

  // Midnight Navy Chassis, Mixer, Browser & Master Gold accents
  ['<define color="background" value="#36373a"/>', '<define color="background" value="#0c1328"/>'],
  ['<define color="background2" value="#323336"/>', '<define color="background2" value="#090f22"/>'],
  ['<define color="background3" value="#3a3b3e"/>', '<define color="background3" value="#121b38"/>'],
  ['<define color="dropdown" value="#1d1e1f"/>', '<define color="dropdown" value="#070c1c"/>'],
  ['<define color="dropdownon" value="#191a1b"/>', '<define color="dropdownon" value="#142144"/>'],
  ['<define color="decktabs" value="#2b2c2f"/>', '<define color="decktabs" value="#0a1024"/>'],
  ['<define color="mixerbackground" value="#2f3033"/>', '<define color="mixerbackground" value="#0a1126"/>'],
  ['<define color="faderbackground" value="#2f3033"/>', '<define color="faderbackground" value="#0a1126"/>'],
  ['<define color="topmenu" value="#323234"/>', '<define color="topmenu" value="#070c1e"/>'],
  ['<define color="vubackground" value="#2b2c2f"/>', '<define color="vubackground" value="#080d1f"/>'],
  ['<define color="display" value="#131315"/>', '<define color="display" value="#050814"/>'],
  ['<define color="waveformbackground" value="#101113"/>', '<define color="waveformbackground" value="#040712"/>'],
  ['<define color="browserback" value="#131315"/>', '<define color="browserback" value="#060a18"/>'],
  ['<define color="browserstripe" value="#212224"/>', '<define color="browserstripe" value="#0b1228"/>'],
  ['<define color="browserover" value="#1b1e20"/>', '<define color="browserover" value="#111d3f"/>'],
  ['<define color="browseroverstripe" value="#1d2022"/>', '<define color="browseroverstripe" value="#14224a"/>'],
  ['<define color="browser_selected" value="#393a3b"/>', '<define color="browser_selected" value="#1c2f61"/>'],
  ['<define color="jogwheelbackground" value="#2f3033"/>', '<define color="jogwheelbackground" value="#0a1126"/>'],
  ['<define color="bordercolor" value="#1b1b1b"/>', '<define color="bordercolor" value="#1c2747"/>'],
  ['<define color="bordercolor2" value="#242424"/>', '<define color="bordercolor2" value="#2a3860"/>'],
  ['<define color="bordercolor3" value="#252628"/>', '<define color="bordercolor3" value="#243154"/>'],
  ['<define color="buttonoff" value="#292a2d"/>', '<define color="buttonoff" value="#101936"/>'],
  ['<define color="buttonon" value="#4f5076" deck="master"/>', '<define color="buttonon" value="#c9961f" deck="master"/>'],
  ['<define color="buttonselected" value="#4f5076" deck="master"/>', '<define color="buttonselected" value="#c9961f" deck="master"/>'],
  ['<define color="mbuttonon" value="#4f5076"/>', '<define color="mbuttonon" value="#c9961f"/>'],
  ['<define color="knobfillmaster" value="#4f5076" />', '<define color="knobfillmaster" value="#ecc968" />'],
];

for (const [from, to] of colorReplacements) {
  xml = xml.split(from).join(to);
}

// 3. Inject Curzaoke Pro Top-Bar Quick Booth Strip right before topbar_status (x="840" to "1285"!)
const curzaokeTopBarSnippet = `
		<group name="curzaoke_pro_strip" x="835" y="8">
			<visual>
				<pos x="+0" y="+0"/>
				<size width="142" height="27"/>
				<off shape="square" color="#0b1536" radius="5" border_size="1" border="#d4af37"/>
			</visual>
			<textzone>
				<pos x="+0" y="+0"/>
				<size width="142" height="27"/>
				<text fontsize="12" weight="bold" color="#f5dc86" align="center" text="CURZAOKE • PRO"/>
			</textzone>

			<button action="setting 'videoLogo' toggle" query="setting 'videoLogo'">
				<pos x="+150" y="+0"/>
				<size width="92" height="27"/>
				<off shape="square" color="#0d1736" radius="5" border_size="1" border="#2a3860"/>
				<over shape="square" color="#182a5e" radius="5" border_size="1" border="#38bdf8"/>
				<on shape="square" color="#c9961f" radius="5" border_size="1" border="#f5dc86"/>
				<text fontsize="11" weight="bold" color="#dbeafe" coloron="#050814" align="center" text="QR SCREEN"/>
			</button>

			<button action="browser_window karaoke">
				<pos x="+248" y="+0"/>
				<size width="86" height="27"/>
				<off shape="square" color="#0d1736" radius="5" border_size="1" border="#2a3860"/>
				<over shape="square" color="#182a5e" radius="5" border_size="1" border="#38bdf8"/>
				<down shape="square" color="#2563eb" radius="5" border_size="1" border="#60a5fa"/>
				<text fontsize="11" weight="bold" color="#f5dc86" align="center" text="KARAOKE"/>
			</button>

			<button action="browser_window sidelist">
				<pos x="+340" y="+0"/>
				<size width="74" height="27"/>
				<off shape="square" color="#0d1736" radius="5" border_size="1" border="#2a3860"/>
				<over shape="square" color="#182a5e" radius="5" border_size="1" border="#38bdf8"/>
				<down shape="square" color="#2563eb" radius="5" border_size="1" border="#60a5fa"/>
				<text fontsize="11" weight="bold" color="#dbeafe" align="center" text="SIDELIST"/>
			</button>

			<button action="video" query="video">
				<pos x="+420" y="+0"/>
				<size width="62" height="27"/>
				<off shape="square" color="#0d1736" radius="5" border_size="1" border="#2a3860"/>
				<over shape="square" color="#182a5e" radius="5" border_size="1" border="#38bdf8"/>
				<on shape="square" color="#2563eb" radius="5" border_size="1" border="#60a5fa"/>
				<text fontsize="11" weight="bold" color="#dbeafe" coloron="#ffffff" align="center" text="VIDEO"/>
			</button>
		</group>
		<group name="topbar_status" x="1300" y="8">`;

if (!xml.includes('<group name="topbar_status" x="1300" y="8">')) {
  console.error('Could not find topbar_status anchor in Pro.xml');
  process.exit(1);
}
xml = xml.replace('<group name="topbar_status" x="1300" y="8">', curzaokeTopBarSnippet);

fs.writeFileSync(path.join(stageDir, 'Curzaoke Pro.xml'), xml, 'utf8');

if (fs.existsSync(outZip)) fs.unlinkSync(outZip);
execFileSync('powershell.exe', [
  '-NoProfile',
  '-Command',
  `Compress-Archive -Path "${stageDir}\\*" -DestinationPath "${outZip}" -Force`,
]);

fs.rmSync(stageDir, { recursive: true, force: true });
const st = fs.statSync(outZip);
console.log(`Built bundled VirtualDJ skin: ${outZip} (${Math.round(st.size / 1024)} KB)`);
