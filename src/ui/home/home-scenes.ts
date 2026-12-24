// Un fichier à part (`no-inline`) : ce dessin ne pèse pas sur le JS du lancement, le navigateur le charge à l’affichage.
import stadeScene from '../../assets/scene-stade.svg?url&no-inline';

/**
 * Fonds de l'écran d'accueil : des scènes dessinées dans la direction graphique du jeu, qui se relaient toutes les minutes.
 * Référence : docs/design/accueil-appareils.md. Les `id` internes de chaque dessin sont uniques (ils partagent le même document).
 */
export interface HomeScene {
  name: string;
  description: string;
  /** Contenu d'un `<svg viewBox="0 0 800 420">` : 800 × 420, recadré pour remplir l'écran. */
  svg: string;
}

export const HOME_SCENES: HomeScene[] = [
  {
    name: 'Rive du lac',
    description: 'Couchant · un parcours régulier le long de l’eau, fait pour tenir une puissance.',
    svg: `
<defs>
<linearGradient id="skyA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3B4690"/><stop offset=".55" stop-color="#8A6FA8"/><stop offset="1" stop-color="#F6C08F"/></linearGradient>
<linearGradient id="lakeA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E9A36F"/><stop offset=".3" stop-color="#5A5C9E"/><stop offset="1" stop-color="#3F4C8A"/></linearGradient>
<radialGradient id="sunA"><stop offset="0" stop-color="#FFE3A8"/><stop offset=".4" stop-color="#FFC27A" stop-opacity=".85"/><stop offset="1" stop-color="#FFC27A" stop-opacity="0"/></radialGradient>
</defs>
<rect width="800" height="420" fill="url(#skyA)"/>
<circle cx="560" cy="246" r="170" fill="url(#sunA)"/>
<circle cx="560" cy="246" r="36" fill="#FFD9A0"/>
<g fill="#F6A58F" opacity=".9"><rect x="50" y="86" width="230" height="14" rx="7"/><rect x="104" y="110" width="160" height="10" rx="5"/><rect x="440" y="62" width="270" height="14" rx="7"/><rect x="500" y="86" width="160" height="10" rx="5"/><rect x="250" y="150" width="140" height="9" rx="4.5"/></g>
<g fill="#FFD0A8" opacity=".7"><rect x="80" y="96" width="120" height="6" rx="3"/><rect x="480" y="70" width="150" height="6" rx="3"/></g>
<path d="M0 266 L60 240 L140 260 L230 234 L330 260 L420 246 L520 264 L640 242 L720 258 L800 248 V272 H0Z" fill="#4A4F93"/>
<g fill="#363F7C"><circle cx="20" cy="248" r="10"/><circle cx="54" cy="249" r="6"/><circle cx="88" cy="248" r="9"/><circle cx="122" cy="251" r="6"/><circle cx="156" cy="249" r="6"/><circle cx="190" cy="252" r="9"/><circle cx="224" cy="248" r="10"/><circle cx="258" cy="248" r="7"/><circle cx="292" cy="253" r="11"/><circle cx="326" cy="252" r="6"/><circle cx="360" cy="252" r="10"/><circle cx="394" cy="251" r="6"/><circle cx="428" cy="249" r="6"/><circle cx="462" cy="252" r="7"/><circle cx="496" cy="250" r="9"/><circle cx="530" cy="249" r="10"/><circle cx="564" cy="248" r="10"/><circle cx="598" cy="250" r="10"/><circle cx="632" cy="253" r="7"/><circle cx="666" cy="248" r="10"/><circle cx="700" cy="252" r="11"/><circle cx="734" cy="249" r="8"/><circle cx="768" cy="248" r="10"/></g>
<rect y="262" width="800" height="158" fill="url(#lakeA)"/>
<g fill="#FFC27A" opacity=".8"><rect x="513" y="268" width="92" height="4" rx="2"/><rect x="519" y="277" width="74" height="4" rx="2"/><rect x="510" y="286" width="100" height="4" rx="2"/><rect x="534" y="295" width="60" height="4" rx="2"/><rect x="512" y="304" width="84" height="4" rx="2"/><rect x="530" y="313" width="50" height="4" rx="2"/><rect x="527" y="322" width="70" height="4" rx="2"/><rect x="535" y="331" width="40" height="4" rx="2"/><rect x="531" y="340" width="56" height="4" rx="2"/><rect x="548" y="349" width="30" height="4" rx="2"/></g>
<path d="M0 346 C100 312 240 336 336 420 H0Z" fill="#6F8F52"/>
<path d="M560 420 C600 352 720 304 800 288 V420Z" fill="#5E7F47"/>
<path d="M336 420 C400 348 560 300 800 276 V288 C720 304 600 352 560 420Z" fill="#4D4A5C"/>
<path d="M336 420 C400 348 560 300 800 276" stroke="#fff" stroke-width="3" fill="none"/>
<path d="M448 420 C490 360 620 318 800 282" stroke="#F2C230" stroke-width="4" stroke-dasharray="16 14" fill="none"/>
<g fill="#3E5A3A"><circle cx="46" cy="318" r="30"/><circle cx="84" cy="330" r="22"/><circle cx="20" cy="340" r="24"/><circle cx="150" cy="352" r="18"/></g>
<g fill="#4F7040"><circle cx="40" cy="306" r="18"/><circle cx="148" cy="344" r="10"/></g>
<g stroke="#2E3770" stroke-width="3" fill="none"><path d="M700 330 V300"/><path d="M740 322 V294"/></g>
`,
  },
  {
    name: 'Quais de nuit',
    description: 'La ville illuminée, ses quais et ses barrières néon.',
    svg: `
<defs>
<linearGradient id="skyB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#090D26"/><stop offset="1" stop-color="#2A3468"/></linearGradient>
<linearGradient id="waterB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#27316A"/><stop offset="1" stop-color="#0F1440"/></linearGradient>
<radialGradient id="lampB"><stop offset="0" stop-color="#FFE2B0" stop-opacity=".9"/><stop offset="1" stop-color="#FFB861" stop-opacity="0"/></radialGradient>
<radialGradient id="moonB"><stop offset="0" stop-color="#F3F1E6" stop-opacity=".5"/><stop offset="1" stop-color="#F3F1E6" stop-opacity="0"/></radialGradient>
<pattern id="winB" width="9" height="11" patternUnits="userSpaceOnUse"><rect x="2" y="3" width="3.5" height="4.5" fill="#FFB861"/></pattern>
<pattern id="winB2" width="11" height="9" patternUnits="userSpaceOnUse"><rect x="3" y="2" width="4" height="3.5" fill="#FFE2B0"/></pattern>
<filter id="glowB" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5"/></filter>
</defs>
<rect width="800" height="420" fill="url(#skyB)"/>
<g fill="#fff"><circle cx="463" cy="143" r="1" opacity="0.7"/><circle cx="520" cy="150" r="0.8" opacity="0.5"/><circle cx="524" cy="121" r="1.3" opacity="0.9"/><circle cx="190" cy="24" r="1" opacity="0.7"/><circle cx="145" cy="23" r="1.3" opacity="0.9"/><circle cx="649" cy="10" r="1.3" opacity="0.7"/><circle cx="463" cy="167" r="1.3" opacity="0.9"/><circle cx="665" cy="40" r="1.3" opacity="0.5"/><circle cx="541" cy="16" r="0.8" opacity="0.5"/><circle cx="194" cy="61" r="1.3" opacity="0.5"/><circle cx="796" cy="118" r="1" opacity="0.7"/><circle cx="605" cy="50" r="1.3" opacity="0.5"/><circle cx="655" cy="75" r="1" opacity="0.5"/><circle cx="678" cy="21" r="1" opacity="0.9"/><circle cx="284" cy="104" r="1.3" opacity="0.5"/><circle cx="724" cy="65" r="1" opacity="0.5"/><circle cx="525" cy="73" r="0.8" opacity="0.5"/><circle cx="576" cy="27" r="1" opacity="0.5"/><circle cx="297" cy="98" r="0.8" opacity="0.5"/><circle cx="701" cy="0" r="0.8" opacity="0.5"/><circle cx="53" cy="120" r="1" opacity="0.9"/><circle cx="406" cy="107" r="0.8" opacity="0.9"/><circle cx="644" cy="50" r="1.3" opacity="0.7"/><circle cx="344" cy="22" r="1" opacity="0.7"/><circle cx="15" cy="104" r="0.8" opacity="0.5"/><circle cx="252" cy="25" r="0.8" opacity="0.5"/><circle cx="476" cy="124" r="0.8" opacity="0.9"/><circle cx="572" cy="48" r="1" opacity="0.9"/><circle cx="195" cy="33" r="1" opacity="0.9"/><circle cx="392" cy="29" r="1" opacity="0.7"/><circle cx="217" cy="0" r="1" opacity="0.9"/><circle cx="311" cy="5" r="0.8" opacity="0.5"/><circle cx="403" cy="154" r="1.3" opacity="0.9"/><circle cx="102" cy="10" r="0.8" opacity="0.5"/><circle cx="452" cy="66" r="0.8" opacity="0.9"/><circle cx="336" cy="75" r="1" opacity="0.5"/><circle cx="76" cy="23" r="0.8" opacity="0.9"/><circle cx="651" cy="62" r="0.8" opacity="0.9"/><circle cx="377" cy="95" r="1.3" opacity="0.7"/><circle cx="130" cy="150" r="1" opacity="0.9"/><circle cx="138" cy="98" r="0.8" opacity="0.9"/><circle cx="157" cy="79" r="0.8" opacity="0.9"/><circle cx="255" cy="48" r="0.8" opacity="0.9"/><circle cx="644" cy="141" r="0.8" opacity="0.9"/><circle cx="397" cy="123" r="1.3" opacity="0.5"/><circle cx="431" cy="12" r="0.8" opacity="0.5"/><circle cx="39" cy="131" r="1" opacity="0.5"/><circle cx="757" cy="100" r="1" opacity="0.7"/></g>
<circle cx="150" cy="68" r="60" fill="url(#moonB)"/><circle cx="150" cy="68" r="22" fill="#F3F1E6"/><circle cx="158" cy="62" r="22" fill="#2A3468" opacity=".0"/>
<rect y="276" width="800" height="144" fill="url(#waterB)"/>
<rect x="0" y="158" width="52" height="118" fill="#141A44"/><rect x="0" y="158" width="52" height="118" fill="url(#winB2)" opacity="0.8"/><rect x="25" y="148" width="2" height="10" fill="#141A44"/><circle cx="26" cy="147" r="1.8" fill="#FF5FA2"/><rect x="50" y="188" width="40" height="88" fill="#1B2150"/><rect x="50" y="188" width="40" height="88" fill="url(#winB)" opacity="0.6"/><rect x="69" y="178" width="2" height="10" fill="#1B2150"/><circle cx="70" cy="177" r="1.8" fill="#FF5FA2"/><rect x="88" y="124" width="62" height="152" fill="#141A44"/><rect x="88" y="124" width="62" height="152" fill="url(#winB)" opacity="0.6"/><rect x="118" y="114" width="2" height="10" fill="#141A44"/><circle cx="119" cy="113" r="1.8" fill="#FF5FA2"/><rect x="148" y="168" width="46" height="108" fill="#1B2150"/><rect x="148" y="168" width="46" height="108" fill="url(#winB2)" opacity="0.8"/><rect x="170" y="158" width="2" height="10" fill="#1B2150"/><circle cx="171" cy="157" r="1.8" fill="#FF5FA2"/><rect x="192" y="90" width="72" height="186" fill="#141A44"/><rect x="192" y="90" width="72" height="186" fill="url(#winB)" opacity="0.45"/><rect x="227" y="80" width="2" height="10" fill="#141A44"/><circle cx="228" cy="79" r="1.8" fill="#FF5FA2"/><rect x="262" y="146" width="50" height="130" fill="#1B2150"/><rect x="262" y="146" width="50" height="130" fill="url(#winB)" opacity="0.8"/><rect x="286" y="136" width="2" height="10" fill="#1B2150"/><circle cx="287" cy="135" r="1.8" fill="#FF5FA2"/><rect x="310" y="178" width="60" height="98" fill="#141A44"/><rect x="310" y="178" width="60" height="98" fill="url(#winB2)" opacity="0.45"/><rect x="339" y="168" width="2" height="10" fill="#141A44"/><circle cx="340" cy="167" r="1.8" fill="#FF5FA2"/><rect x="368" y="114" width="46" height="162" fill="#1B2150"/><rect x="368" y="114" width="46" height="162" fill="url(#winB)" opacity="0.45"/><rect x="390" y="104" width="2" height="10" fill="#1B2150"/><circle cx="391" cy="103" r="1.8" fill="#FF5FA2"/><rect x="412" y="156" width="72" height="120" fill="#141A44"/><rect x="412" y="156" width="72" height="120" fill="url(#winB)" opacity="0.45"/><rect x="447" y="146" width="2" height="10" fill="#141A44"/><circle cx="448" cy="145" r="1.8" fill="#FF5FA2"/><rect x="482" y="98" width="54" height="178" fill="#1B2150"/><rect x="482" y="98" width="54" height="178" fill="url(#winB2)" opacity="0.6"/><rect x="508" y="88" width="2" height="10" fill="#1B2150"/><circle cx="509" cy="87" r="1.8" fill="#FF5FA2"/><rect x="534" y="172" width="46" height="104" fill="#141A44"/><rect x="534" y="172" width="46" height="104" fill="url(#winB)" opacity="0.8"/><rect x="556" y="162" width="2" height="10" fill="#141A44"/><circle cx="557" cy="161" r="1.8" fill="#FF5FA2"/><rect x="586" y="134" width="66" height="142" fill="#1B2150"/><rect x="586" y="134" width="66" height="142" fill="url(#winB)" opacity="0.8"/><rect x="618" y="124" width="2" height="10" fill="#1B2150"/><circle cx="619" cy="123" r="1.8" fill="#FF5FA2"/><rect x="650" y="180" width="50" height="96" fill="#141A44"/><rect x="650" y="180" width="50" height="96" fill="url(#winB2)" opacity="0.8"/><rect x="674" y="170" width="2" height="10" fill="#141A44"/><circle cx="675" cy="169" r="1.8" fill="#FF5FA2"/><rect x="698" y="144" width="62" height="132" fill="#1B2150"/><rect x="698" y="144" width="62" height="132" fill="url(#winB)" opacity="0.8"/><rect x="728" y="134" width="2" height="10" fill="#1B2150"/><circle cx="729" cy="133" r="1.8" fill="#FF5FA2"/><rect x="758" y="164" width="44" height="112" fill="#141A44"/><rect x="758" y="164" width="44" height="112" fill="url(#winB)" opacity="0.45"/><rect x="779" y="154" width="2" height="10" fill="#141A44"/><circle cx="780" cy="153" r="1.8" fill="#FF5FA2"/>
<g fill="#FFB861" opacity=".28"><rect x="6" y="282" width="5" height="11" rx="2"/><rect x="28" y="285" width="4" height="9" rx="2"/><rect x="50" y="282" width="7" height="15" rx="2"/><rect x="72" y="281" width="4" height="8" rx="2"/><rect x="94" y="281" width="6" height="13" rx="2"/><rect x="116" y="284" width="8" height="10" rx="2"/><rect x="138" y="280" width="6" height="10" rx="2"/><rect x="160" y="283" width="6" height="18" rx="2"/><rect x="182" y="285" width="9" height="16" rx="2"/><rect x="204" y="284" width="5" height="17" rx="2"/><rect x="226" y="280" width="4" height="15" rx="2"/><rect x="248" y="282" width="9" height="12" rx="2"/><rect x="270" y="280" width="4" height="17" rx="2"/><rect x="292" y="285" width="4" height="15" rx="2"/><rect x="314" y="280" width="9" height="12" rx="2"/><rect x="336" y="282" width="5" height="9" rx="2"/><rect x="358" y="280" width="7" height="16" rx="2"/><rect x="380" y="282" width="9" height="8" rx="2"/><rect x="402" y="285" width="9" height="19" rx="2"/><rect x="424" y="281" width="6" height="13" rx="2"/><rect x="446" y="280" width="9" height="15" rx="2"/><rect x="468" y="280" width="7" height="20" rx="2"/><rect x="490" y="280" width="7" height="17" rx="2"/><rect x="512" y="280" width="8" height="18" rx="2"/><rect x="534" y="283" width="7" height="17" rx="2"/><rect x="556" y="280" width="8" height="9" rx="2"/><rect x="578" y="280" width="4" height="18" rx="2"/><rect x="600" y="280" width="6" height="14" rx="2"/><rect x="622" y="285" width="6" height="14" rx="2"/><rect x="644" y="285" width="9" height="17" rx="2"/><rect x="666" y="283" width="7" height="15" rx="2"/><rect x="688" y="286" width="8" height="9" rx="2"/><rect x="710" y="284" width="8" height="8" rx="2"/><rect x="732" y="282" width="8" height="9" rx="2"/><rect x="754" y="283" width="4" height="11" rx="2"/><rect x="776" y="285" width="4" height="15" rx="2"/><rect x="798" y="286" width="8" height="18" rx="2"/></g>
<path d="M0 312 L396 286 L322 420 H0Z" fill="#2E3150"/>
<path d="M0 306 L395 283" stroke="#8A90B0" stroke-width="2.5" fill="none"/>
<path d="M404 286 L800 304 V420 H636Z" fill="#232640"/>
<path d="M396 284 L404 284 L636 420 H322Z" fill="#3A3D50"/>
<path d="M396 284 L322 420 M404 284 L636 420" stroke="#F3F6FA" stroke-width="3" fill="none"/>
<path d="M400 292 V304 M400 318 V338 M400 356 V384 M400 402 V420" stroke="#F3F6FA" stroke-width="4" fill="none" opacity=".85"/>
<g filter="url(#glowB)" opacity=".8"><path d="M416 288 L656 420" stroke="#5BE3C9" stroke-width="12" stroke-dasharray="30 30" fill="none"/><path d="M416 288 L656 420" stroke="#FF5FA2" stroke-width="12" stroke-dasharray="30 30" stroke-dashoffset="30" fill="none"/></g>
<path d="M416 288 L656 420" stroke="#5BE3C9" stroke-width="9" stroke-dasharray="30 30" fill="none"/>
<path d="M416 288 L656 420" stroke="#FF5FA2" stroke-width="9" stroke-dasharray="30 30" stroke-dashoffset="30" fill="none"/>
<circle cx="170" cy="176" r="64" fill="url(#lampB)"/>
<path d="M96 408 V196 Q96 178 124 175 L164 172" stroke="#8A90B0" stroke-width="5" stroke-linecap="round" fill="none"/>
<ellipse cx="168" cy="173" rx="12" ry="5" fill="#FFE2B0"/>
`,
  },
  {
    name: 'Col des Érables',
    description: 'Automne · la montée du col sous les érables roux.',
    svg: `
<defs>
<linearGradient id="skyC" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5E9AD6"/><stop offset="1" stop-color="#FBE3C0"/></linearGradient>
<radialGradient id="sunC"><stop offset="0" stop-color="#FFF4D6"/><stop offset="1" stop-color="#FFF4D6" stop-opacity="0"/></radialGradient>
</defs>
<rect width="800" height="420" fill="url(#skyC)"/>
<circle cx="660" cy="96" r="110" fill="url(#sunC)" opacity=".85"/>
<g fill="#fff" opacity=".95"><ellipse cx="130" cy="74" rx="66" ry="22"/><ellipse cx="180" cy="62" rx="40" ry="20"/><ellipse cx="520" cy="112" rx="70" ry="20"/><ellipse cx="566" cy="100" rx="38" ry="18"/></g>
<path d="M0 238 L70 176 L150 226 L250 150 L360 236 L470 172 L580 232 L690 158 L800 232 V290 H0Z" fill="#A9A7C2"/>
<path d="M250 150 L274 176 L260 172 L248 188 L236 172 L224 178Z M690 158 L712 182 L700 178 L688 192 L676 178 L664 182Z" fill="#F3F6FA"/>
<path d="M0 262 L90 214 L190 256 L300 220 L400 262 L520 222 L640 258 L730 226 L800 256 V300 H0Z" fill="#8A8F97"/>
<path d="M0 276 C120 238 260 252 400 268 C540 250 680 232 800 272 V420 H0Z" fill="#C9A24A"/>
<path d="M0 306 C140 276 280 290 360 330 L330 420 H0Z" fill="#B58532"/>
<path d="M800 300 C700 270 560 286 440 330 L490 420 H800Z" fill="#B58532"/>
<circle cx="250" cy="263" r="10" fill="#357552"/><circle cx="267" cy="263" r="8" fill="#357552"/><circle cx="284" cy="265" r="10" fill="#D9531E"/><circle cx="301" cy="266" r="6" fill="#F2C230"/><circle cx="318" cy="264" r="10" fill="#E8892B"/><circle cx="335" cy="263" r="9" fill="#357552"/><circle cx="352" cy="266" r="9" fill="#F2C230"/><circle cx="369" cy="267" r="7" fill="#E8892B"/><circle cx="436" cy="267" r="7" fill="#357552"/><circle cx="453" cy="265" r="6" fill="#D9531E"/><circle cx="470" cy="263" r="10" fill="#D9531E"/><circle cx="487" cy="264" r="6" fill="#C2331F"/><circle cx="504" cy="265" r="10" fill="#F2C230"/><circle cx="521" cy="267" r="9" fill="#F2C230"/><circle cx="538" cy="267" r="10" fill="#F2C230"/><circle cx="555" cy="263" r="8" fill="#D9531E"/>
<path d="M350 420 L388 266 L412 266 L580 420Z" fill="#4C505B"/>
<path d="M388 266 L350 420 M412 266 L580 420" stroke="#fff" stroke-width="3" fill="none"/>
<path d="M400 274 V292 M400 312 V340 M400 366 V420" stroke="#F2C230" stroke-width="5" fill="none"/>
<rect x="297.6" y="295.2" width="4.8" height="8.0" fill="#5A3A22"/><path d="M280.8 296.8 L300.0 256.8 L319.2 296.8Z" fill="#357552"/><path d="M284.8 274.4 L300.0 237.6 L315.2 274.4Z" fill="#2E6B4A"/><rect x="517.6" y="301.2" width="4.8" height="8.0" fill="#5A3A22"/><path d="M500.8 302.8 L520.0 262.8 L539.2 302.8Z" fill="#357552"/><path d="M504.8 280.4 L520.0 243.6 L535.2 280.4Z" fill="#2E6B4A"/>
<rect x="66.5" y="355.5" width="6.9" height="39.1" fill="#7A4A2A"/><circle cx="70" cy="323.3" r="39.1" fill="#D9531E"/><circle cx="44.7" cy="341.7" r="27.6" fill="#E8892B"/><circle cx="97.6" cy="339.4" r="29.9" fill="#C2331F"/><circle cx="72.3" cy="295.7" r="23.0" fill="#F2C230"/><rect x="187.4" y="326.5" width="5.1" height="28.9" fill="#7A4A2A"/><circle cx="190" cy="302.7" r="28.9" fill="#D9531E"/><circle cx="171.3" cy="316.3" r="20.4" fill="#E8892B"/><circle cx="210.4" cy="314.6" r="22.1" fill="#C2331F"/><circle cx="191.7" cy="282.3" r="17.0" fill="#F2C230"/><rect x="668.7" y="347.0" width="6.6" height="37.4" fill="#7A4A2A"/><circle cx="672" cy="316.2" r="37.4" fill="#D9531E"/><circle cx="647.8" cy="333.8" r="26.4" fill="#E8892B"/><circle cx="698.4" cy="331.6" r="28.6" fill="#C2331F"/><circle cx="674.2" cy="289.8" r="22.0" fill="#F2C230"/><rect x="747.6" y="322.0" width="4.8" height="27.2" fill="#7A4A2A"/><circle cx="750" cy="299.6" r="27.2" fill="#D9531E"/><circle cx="732.4" cy="312.4" r="19.2" fill="#E8892B"/><circle cx="769.2" cy="310.8" r="20.8" fill="#C2331F"/><circle cx="751.6" cy="280.4" r="16.0" fill="#F2C230"/><rect x="597.0" y="340.0" width="6.0" height="10.0" fill="#5A3A22"/><path d="M576.0 342.0 L600.0 292.0 L624.0 342.0Z" fill="#357552"/><path d="M581.0 314.0 L600.0 268.0 L619.0 314.0Z" fill="#2E6B4A"/>
<g fill="#B9BCC4"><ellipse cx="255" cy="372" rx="22" ry="9"/><ellipse cx="560" cy="384" rx="26" ry="10"/></g>
`,
  },
  {
    name: 'Alpe d’Huez',
    description: 'Les 21 virages, du Bourg-d’Oisans à la station.',
    svg: `
<defs>
<linearGradient id="skyA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3F86D2"/><stop offset="1" stop-color="#CFE6F6"/></linearGradient>
<radialGradient id="sunA"><stop offset="0" stop-color="#FFFBE8"/><stop offset="1" stop-color="#FFFBE8" stop-opacity="0"/></radialGradient>
</defs>
<rect width="800" height="420" fill="url(#skyA)"/>
<circle cx="140" cy="80" r="100" fill="url(#sunA)" opacity=".9"/>
<g fill="#fff" opacity=".95"><ellipse cx="610" cy="64" rx="62" ry="18"/><ellipse cx="652" cy="54" rx="36" ry="16"/><ellipse cx="300" cy="96" rx="48" ry="14"/></g>
<path d="M0 200 L80 150 L150 182 L250 96 L330 150 L420 70 L520 138 L610 88 L700 146 L800 110 V260 H0Z" fill="#8E97AE"/>
<path d="M250 96 L282 128 L266 124 L254 140 L240 126 L224 120Z M420 70 L458 108 L440 104 L426 122 L410 106 L392 100Z M610 88 L640 118 L626 114 L612 130 L598 116 L582 112Z" fill="#F4F7FB"/>
<path d="M420 70 L458 108 L520 138 L470 150 L430 128Z" fill="#7A8399"/>
<path d="M0 236 L120 196 L230 226 L340 186 L470 222 L590 190 L700 218 L800 196 V300 H0Z" fill="#5F8F5A"/>
<path d="M0 270 C140 236 300 244 420 262 C560 240 690 232 800 256 V420 H0Z" fill="#7DAA55"/>
<path d="M0 320 C160 290 300 300 380 330 L340 420 H0Z" fill="#6A9A4A"/>
<path d="M800 316 C680 288 560 300 460 336 L500 420 H800Z" fill="#6A9A4A"/>
<path d="M548 238 L626 246 L520 258 L636 270 L500 284 L650 300 L470 318 L420 420" stroke="#fff" stroke-width="9" stroke-linejoin="round" stroke-linecap="round" fill="none"/>
<path d="M548 238 L626 246 L520 258 L636 270 L500 284 L650 300 L470 318 L420 420" stroke="#4C505B" stroke-width="6" stroke-linejoin="round" stroke-linecap="round" fill="none"/>
<path d="M350 420 L392 330 L414 330 L560 420Z" fill="#4C505B"/>
<path d="M392 330 L350 420 M414 330 L560 420" stroke="#fff" stroke-width="3" fill="none"/>
<path d="M403 338 V352 M403 368 V390 M403 404 V420" stroke="#F2C230" stroke-width="5" fill="none"/>
<g fill="#2E6B4A"><path d="M60 352 L84 296 L108 352Z"/><path d="M66 322 L84 278 L102 322Z"/><path d="M160 330 L180 284 L200 330Z"/><path d="M700 344 L724 290 L748 344Z"/><path d="M706 314 L724 272 L742 314Z"/><path d="M610 330 L628 290 L646 330Z"/><path d="M250 306 L264 274 L278 306Z"/></g>
<g fill="#5A3A22"><rect x="81" y="350" width="6" height="12"/><rect x="177" y="328" width="6" height="10"/><rect x="721" y="342" width="6" height="12"/><rect x="625" y="328" width="6" height="10"/></g>
<rect x="452" y="356" width="40" height="30" rx="4" fill="#fff" stroke="#4C505B" stroke-width="2"/>
<text x="472" y="378" font-family="Barlow, system-ui, sans-serif" font-size="18" font-weight="700" fill="#1D4E8F" text-anchor="middle">21</text>
<rect x="470" y="386" width="4" height="22" fill="#8A90B0"/>
`,
  },
  {
    name: 'Montréal',
    description: 'Fin d’été au pied du mont Royal : sa croix, les tours du centre-ville, la ligne d’arrivée sur l’avenue du Parc.',
    svg: `
<defs>
<linearGradient id="skyM" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3F86CF"/><stop offset="1" stop-color="#F3E6CB"/></linearGradient>
<radialGradient id="sunM"><stop offset="0" stop-color="#FFF1CC"/><stop offset="1" stop-color="#FFF1CC" stop-opacity="0"/></radialGradient>
</defs>
<rect width="800" height="420" fill="url(#skyM)"/>
<circle cx="150" cy="80" r="110" fill="url(#sunM)" opacity=".9"/>
<g fill="#fff" opacity=".95"><ellipse cx="560" cy="64" rx="62" ry="16"/><ellipse cx="604" cy="54" rx="34" ry="14"/><ellipse cx="300" cy="104" rx="48" ry="12"/><ellipse cx="332" cy="97" rx="26" ry="10"/></g>
<path d="M0 232 C90 222 170 230 250 224 C330 218 420 228 520 222 C620 216 720 226 800 222 V280 H0Z" fill="#9AA8BE"/>
<path d="M60 270 C150 230 230 150 330 128 C380 118 430 124 476 146 C540 178 600 230 690 270Z" fill="#4E8A4C"/>
<path d="M200 270 C260 226 300 196 350 180 C400 166 444 176 488 204 C520 226 560 250 600 270Z" fill="#5E9C55" opacity=".9"/>
<g opacity=".9"><circle cx="250" cy="226" r="15" fill="#3F7A3E"/><circle cx="282" cy="204" r="13" fill="#6AAE58"/><circle cx="312" cy="178" r="12" fill="#3F7A3E"/><circle cx="452" cy="160" r="12" fill="#6AAE58"/><circle cx="494" cy="186" r="15" fill="#3F7A3E"/><circle cx="534" cy="214" r="14" fill="#6AAE58"/><circle cx="574" cy="238" r="16" fill="#3F7A3E"/><circle cx="214" cy="248" r="14" fill="#6AAE58"/></g>
<g stroke="#F4F7FB" stroke-linecap="square" fill="none"><path d="M392 58 V128" stroke-width="5"/><path d="M378 76 H406" stroke-width="5"/></g>
<path d="M286 250 C330 232 364 214 404 204 C430 198 452 206 470 218" stroke="#7D8291" stroke-width="5" fill="none" stroke-linecap="round"/>
<g fill="#7C8BA6"><rect x="40" y="200" width="34" height="80"/><rect x="80" y="176" width="28" height="104"/><rect x="112" y="214" width="40" height="66"/><rect x="590" y="190" width="30" height="90"/><rect x="626" y="160" width="36" height="120"/><rect x="668" y="206" width="30" height="74"/><rect x="704" y="182" width="40" height="98"/><rect x="748" y="214" width="34" height="66"/></g>
<path d="M626 160 L644 140 L662 160Z" fill="#5F6E8C"/>
<g fill="#E6EDF6" opacity=".75"><rect x="46" y="212" width="22" height="4"/><rect x="46" y="232" width="22" height="4"/><rect x="84" y="190" width="20" height="4"/><rect x="630" y="176" width="28" height="4"/><rect x="630" y="200" width="28" height="4"/><rect x="710" y="198" width="28" height="4"/></g>
<path d="M0 276 C150 266 300 272 400 280 C520 270 680 266 800 276 V420 H0Z" fill="#7DB55C"/>
<path d="M0 304 C140 284 270 296 348 318 L318 420 H0Z" fill="#6AA24F"/>
<path d="M800 302 C700 284 560 294 452 318 L500 420 H800Z" fill="#6AA24F"/>
<path d="M340 420 L386 282 L414 282 L580 420Z" fill="#4C505B"/>
<path d="M386 282 L340 420 M414 282 L580 420" stroke="#fff" stroke-width="3" fill="none"/>
<path d="M400 292 V308 M400 326 V352 M400 372 V420" stroke="#F2C230" stroke-width="5" fill="none"/>
<g fill="#E4E7EC" stroke="#8A90B0" stroke-width="1.5"><rect x="236" y="330" width="96" height="10" rx="2"/><rect x="486" y="330" width="96" height="10" rx="2"/></g>
<g stroke="#8A90B0" stroke-width="2"><path d="M244 340 V356 M324 340 V356 M494 340 V356 M574 340 V356"/></g>
<path d="M354 322 H454" stroke="#2E3A55" stroke-width="4" stroke-dasharray="10 10"/>
<rect x="318" y="244" width="6" height="88" fill="#5A5F66"/><rect x="476" y="244" width="6" height="88" fill="#5A5F66"/>
<rect x="318" y="244" width="164" height="26" rx="3" fill="#C2331F"/>
<text x="400" y="263" font-family="Barlow, system-ui, sans-serif" font-size="16" font-weight="700" fill="#fff" text-anchor="middle" letter-spacing="2">ARRIVÉE</text>
<g fill="#2E6B4A"><path d="M30 352 L54 290 L78 352Z"/><path d="M36 320 L54 274 L72 320Z"/><path d="M724 348 L748 290 L772 348Z"/><path d="M730 318 L748 272 L766 318Z"/></g>
<g fill="#5A3A22"><rect x="51" y="350" width="6" height="12"/><rect x="745" y="346" width="6" height="12"/></g>
<rect x="150.5" y="350" width="7" height="40" fill="#7A4A2A"/><circle cx="154" cy="318" r="36" fill="#4E8A4C"/><circle cx="130" cy="336" r="25" fill="#6AAE58"/><circle cx="180" cy="334" r="27" fill="#3F7A3E"/>
<rect x="646.5" y="346" width="7" height="40" fill="#7A4A2A"/><circle cx="650" cy="314" r="34" fill="#6AAE58"/><circle cx="628" cy="330" r="23" fill="#3F7A3E"/><circle cx="674" cy="328" r="25" fill="#4E8A4C"/>
`,
  },
  {
    name: 'Mont-Tremblant',
    description: 'Les Laurentides en automne : le mont et ses pistes au-dessus du lac, la 117 qui file vers Labelle.',
    svg: `
<defs>
<linearGradient id="skyT" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4E8FD0"/><stop offset="1" stop-color="#F4E3C6"/></linearGradient>
<linearGradient id="lakeT" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8CBFE0"/><stop offset="1" stop-color="#3D74A4"/></linearGradient>
<radialGradient id="sunT"><stop offset="0" stop-color="#FFF4D6"/><stop offset="1" stop-color="#FFF4D6" stop-opacity="0"/></radialGradient>
</defs>
<rect width="800" height="420" fill="url(#skyT)"/>
<circle cx="640" cy="86" r="104" fill="url(#sunT)" opacity=".85"/>
<g fill="#fff" opacity=".95"><ellipse cx="150" cy="68" rx="60" ry="17"/><ellipse cx="192" cy="58" rx="36" ry="15"/><ellipse cx="560" cy="122" rx="54" ry="14"/><ellipse cx="598" cy="114" rx="30" ry="12"/></g>
<path d="M0 214 C70 196 140 204 210 190 C290 176 350 198 430 188 C520 176 600 194 680 182 C740 176 780 186 800 184 V262 H0Z" fill="#93A2BC"/>
<path d="M90 256 C180 214 250 132 336 112 C392 100 446 116 498 150 C560 190 630 230 720 256Z" fill="#4F7B4C"/>
<g opacity=".85"><circle cx="230" cy="214" r="16" fill="#D9531E"/><circle cx="262" cy="196" r="13" fill="#E8892B"/><circle cx="292" cy="170" r="11" fill="#C2331F"/><circle cx="446" cy="150" r="12" fill="#F2C230"/><circle cx="486" cy="176" r="15" fill="#D9531E"/><circle cx="530" cy="200" r="14" fill="#E8892B"/><circle cx="574" cy="222" r="16" fill="#C2331F"/><circle cx="198" cy="236" r="14" fill="#F2C230"/><circle cx="620" cy="238" r="13" fill="#F2C230"/></g>
<g stroke="#F4F7FB" stroke-width="7" stroke-linecap="round" fill="none" opacity=".92"><path d="M326 122 C318 156 302 192 290 238"/><path d="M356 114 C360 150 368 196 378 244"/><path d="M398 120 C414 152 434 194 452 238"/></g>
<rect x="344" y="96" width="3" height="18" fill="#5A5F66"/>
<g><rect x="300" y="236" width="18" height="16" fill="#D9531E"/><path d="M298 237 L309 226 L320 237Z" fill="#2E3A55"/><rect x="322" y="232" width="16" height="20" fill="#F2C230"/><path d="M320 233 L330 222 L340 233Z" fill="#2E3A55"/><rect x="342" y="238" width="18" height="14" fill="#3F95DB"/><path d="M340 239 L351 229 L362 239Z" fill="#2E3A55"/><rect x="364" y="234" width="14" height="18" fill="#C2331F"/><path d="M362 235 L371 225 L380 235Z" fill="#2E3A55"/><rect x="382" y="238" width="18" height="14" fill="#6AA852"/><path d="M380 239 L391 229 L402 239Z" fill="#2E3A55"/></g>
<rect y="252" width="800" height="58" fill="url(#lakeT)"/>
<g fill="#E6F1F8" opacity=".7"><rect x="90" y="266" width="110" height="3" rx="1.5"/><rect x="300" y="276" width="160" height="3" rx="1.5"/><rect x="560" y="266" width="120" height="3" rx="1.5"/><rect x="200" y="292" width="90" height="3" rx="1.5"/><rect x="620" y="290" width="100" height="3" rx="1.5"/></g>
<path d="M0 298 C140 280 280 290 400 300 C540 288 680 282 800 296 V420 H0Z" fill="#C9A24A"/>
<path d="M0 326 C140 300 280 314 360 340 L330 420 H0Z" fill="#B58532"/>
<path d="M800 324 C700 300 560 312 440 340 L490 420 H800Z" fill="#B58532"/>
<path d="M350 420 L390 302 L410 302 L570 420Z" fill="#4C505B"/>
<path d="M390 302 L350 420 M410 302 L570 420" stroke="#fff" stroke-width="3" fill="none"/>
<path d="M400 310 V326 M400 344 V370 M400 390 V420" stroke="#F2C230" stroke-width="5" fill="none"/>
<g fill="#2E6B4A"><path d="M40 350 L64 290 L88 350Z"/><path d="M46 318 L64 272 L82 318Z"/><path d="M150 334 L170 288 L190 334Z"/><path d="M700 346 L724 290 L748 346Z"/><path d="M706 316 L724 272 L742 316Z"/><path d="M620 332 L638 292 L656 332Z"/></g>
<g fill="#5A3A22"><rect x="61" y="348" width="6" height="12"/><rect x="167" y="332" width="6" height="10"/><rect x="721" y="344" width="6" height="12"/><rect x="635" y="330" width="6" height="10"/></g>
<rect x="104.5" y="356" width="7" height="38" fill="#7A4A2A"/><circle cx="108" cy="326" r="36" fill="#D9531E"/><circle cx="84" cy="344" r="25" fill="#E8892B"/><circle cx="133" cy="342" r="27" fill="#C2331F"/><circle cx="110" cy="300" r="21" fill="#F2C230"/>
<rect x="246.5" y="334" width="5" height="26" fill="#7A4A2A"/><circle cx="249" cy="312" r="26" fill="#E8892B"/><circle cx="232" cy="324" r="18" fill="#F2C230"/><circle cx="268" cy="322" r="20" fill="#D9531E"/>
<rect x="772.5" y="340" width="6" height="34" fill="#7A4A2A"/><circle cx="776" cy="312" r="32" fill="#C2331F"/><circle cx="754" cy="328" r="22" fill="#D9531E"/><circle cx="778" cy="288" r="19" fill="#F2C230"/>
<rect x="574.5" y="344" width="5" height="26" fill="#7A4A2A"/><circle cx="577" cy="322" r="25" fill="#F2C230"/><circle cx="560" cy="334" r="17" fill="#E8892B"/><circle cx="595" cy="332" r="18" fill="#D9531E"/>
`,
  },
  {
    name: 'Route arc-en-ciel',
    description: 'Nuit · l’ascenseur céleste, puis une route de lumière dans le ciel.',
    svg: `
<defs>
<linearGradient id="skyR" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070A1F"/><stop offset=".7" stop-color="#1B2250"/><stop offset="1" stop-color="#2B3568"/></linearGradient>
<radialGradient id="moonR"><stop offset="0" stop-color="#DFE6FF" stop-opacity=".55"/><stop offset="1" stop-color="#DFE6FF" stop-opacity="0"/></radialGradient>
<radialGradient id="liftR"><stop offset="0" stop-color="#FFF3C4" stop-opacity=".55"/><stop offset="1" stop-color="#FFE28A" stop-opacity="0"/></radialGradient>
<filter id="glowR" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="6"/></filter>
<filter id="mwR" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="18"/></filter>
</defs>
<rect width="800" height="420" fill="url(#skyR)"/>
<ellipse cx="430" cy="120" rx="420" ry="34" transform="rotate(-18 430 120)" fill="#9AA6E8" opacity=".16" filter="url(#mwR)"/>
<g fill="#fff"><circle cx="0.1" cy="111.7" r="0.8" opacity="0.38"/><circle cx="688.4" cy="102.1" r="0.8" opacity="0.63"/><circle cx="377.8" cy="70.4" r="0.8" opacity="0.78"/><circle cx="112.5" cy="95.1" r="0.8" opacity="0.85"/><circle cx="306.1" cy="21.2" r="0.8" opacity="0.79"/><circle cx="473.9" cy="138.6" r="0.8" opacity="0.49"/><circle cx="246.3" cy="199.1" r="0.8" opacity="0.47"/><circle cx="460.8" cy="178.3" r="0.8" opacity="0.58"/><circle cx="709.6" cy="130.5" r="0.8" opacity="0.72"/><circle cx="767.2" cy="80.1" r="1.4" opacity="0.36"/><circle cx="573.9" cy="202" r="1.4" opacity="0.52"/><circle cx="133.4" cy="199.9" r="1.4" opacity="0.79"/><circle cx="799.8" cy="200.1" r="0.8" opacity="0.50"/><circle cx="492.4" cy="6" r="1.4" opacity="0.85"/><circle cx="281.4" cy="218.6" r="0.8" opacity="0.75"/><circle cx="760.9" cy="137.4" r="0.8" opacity="0.66"/><circle cx="682.5" cy="108.4" r="1.4" opacity="0.95"/><circle cx="340.3" cy="202.8" r="0.8" opacity="0.49"/><circle cx="38.3" cy="13" r="0.8" opacity="0.42"/><circle cx="280.6" cy="137.7" r="0.8" opacity="0.63"/><circle cx="84.8" cy="94.8" r="0.8" opacity="0.69"/><circle cx="440.6" cy="231.2" r="0.8" opacity="0.94"/><circle cx="795.2" cy="193.6" r="0.8" opacity="0.57"/><circle cx="688.9" cy="161.5" r="0.8" opacity="0.53"/><circle cx="426.3" cy="64.2" r="1.4" opacity="0.69"/><circle cx="728.3" cy="36.8" r="0.8" opacity="0.93"/><circle cx="552.7" cy="72.1" r="0.8" opacity="0.57"/><circle cx="703.2" cy="120.8" r="0.8" opacity="0.49"/><circle cx="80.3" cy="199.5" r="1.4" opacity="0.51"/><circle cx="606" cy="85.1" r="1.4" opacity="0.61"/><circle cx="0.7" cy="5.1" r="0.8" opacity="0.68"/><circle cx="236.5" cy="202" r="0.8" opacity="0.73"/><circle cx="791.9" cy="123.2" r="0.8" opacity="0.45"/><circle cx="522.9" cy="123.7" r="0.8" opacity="0.51"/><circle cx="397.7" cy="155.7" r="0.8" opacity="0.53"/><circle cx="393" cy="127.4" r="0.8" opacity="0.73"/><circle cx="653.1" cy="124.1" r="0.8" opacity="0.48"/><circle cx="618.7" cy="93.4" r="0.8" opacity="0.69"/><circle cx="309.1" cy="49.3" r="0.8" opacity="0.90"/><circle cx="315.1" cy="40.9" r="0.8" opacity="0.85"/><circle cx="581" cy="60.2" r="0.8" opacity="0.49"/><circle cx="249.7" cy="229.6" r="0.8" opacity="0.69"/><circle cx="337.9" cy="128.4" r="0.8" opacity="0.80"/><circle cx="11.1" cy="196" r="0.8" opacity="0.36"/><circle cx="626.9" cy="121.6" r="0.8" opacity="0.36"/><circle cx="675.8" cy="243.8" r="1.4" opacity="0.50"/><circle cx="134.5" cy="91.9" r="0.8" opacity="0.95"/><circle cx="601.1" cy="117.4" r="0.8" opacity="0.69"/><circle cx="483.5" cy="248.3" r="0.8" opacity="0.40"/><circle cx="372" cy="240" r="0.8" opacity="0.39"/><circle cx="463" cy="181.1" r="1.4" opacity="0.65"/><circle cx="291.2" cy="45.6" r="1.4" opacity="0.75"/><circle cx="110.2" cy="138.6" r="0.8" opacity="0.74"/><circle cx="672.3" cy="6.8" r="0.8" opacity="0.87"/><circle cx="646.3" cy="193" r="0.8" opacity="0.48"/><circle cx="597.1" cy="193.7" r="0.8" opacity="0.78"/><circle cx="678.1" cy="94.6" r="0.8" opacity="0.65"/><circle cx="156.1" cy="20.7" r="0.8" opacity="0.82"/><circle cx="786.7" cy="132.8" r="1.4" opacity="0.88"/><circle cx="296.7" cy="226.6" r="0.8" opacity="0.75"/><circle cx="557.2" cy="209.2" r="0.8" opacity="0.87"/><circle cx="13.4" cy="81.7" r="1.4" opacity="0.76"/><circle cx="748.3" cy="195" r="0.8" opacity="0.36"/><circle cx="405.5" cy="0.2" r="0.8" opacity="0.71"/><circle cx="405.9" cy="121.5" r="0.8" opacity="0.47"/><circle cx="638.5" cy="28.9" r="0.8" opacity="0.89"/><circle cx="323.2" cy="231.3" r="0.8" opacity="0.56"/><circle cx="713.3" cy="69.3" r="0.8" opacity="0.60"/><circle cx="230.7" cy="240.3" r="0.8" opacity="0.42"/><circle cx="436.4" cy="155.6" r="0.8" opacity="0.41"/><circle cx="106.9" cy="31.1" r="0.8" opacity="0.84"/><circle cx="547.7" cy="4.2" r="0.8" opacity="0.58"/><circle cx="488.9" cy="236.4" r="0.8" opacity="0.79"/><circle cx="693.8" cy="207.2" r="0.8" opacity="0.42"/><circle cx="330.8" cy="245.5" r="0.8" opacity="0.80"/><circle cx="526.9" cy="70.6" r="0.8" opacity="0.93"/><circle cx="496.7" cy="145.1" r="0.8" opacity="0.65"/><circle cx="558.5" cy="73" r="0.8" opacity="0.82"/><circle cx="74.4" cy="117" r="0.8" opacity="0.79"/><circle cx="458.8" cy="194.6" r="0.8" opacity="0.63"/><circle cx="756.7" cy="31.3" r="0.8" opacity="0.64"/><circle cx="390.9" cy="203.5" r="0.8" opacity="0.63"/><circle cx="559.1" cy="184.8" r="0.8" opacity="0.39"/><circle cx="258.6" cy="228.9" r="0.8" opacity="0.51"/><circle cx="57.8" cy="215.2" r="0.8" opacity="0.83"/><circle cx="311.7" cy="109.7" r="0.8" opacity="0.36"/><circle cx="742.8" cy="98.1" r="0.8" opacity="0.56"/><circle cx="429.7" cy="16.2" r="0.8" opacity="0.51"/><circle cx="336.1" cy="165.5" r="1.4" opacity="0.74"/><circle cx="296.9" cy="195.5" r="1.4" opacity="0.80"/><circle cx="97.3" cy="41.1" r="0.8" opacity="0.39"/><circle cx="6" cy="24.1" r="1.4" opacity="0.75"/><circle cx="571.3" cy="70.9" r="0.8" opacity="0.36"/><circle cx="790.5" cy="60.7" r="0.8" opacity="0.82"/><circle cx="628.9" cy="200.8" r="0.8" opacity="0.51"/><circle cx="725.5" cy="163.1" r="0.8" opacity="0.53"/><circle cx="706.4" cy="11.7" r="0.8" opacity="0.88"/><circle cx="635.1" cy="234.1" r="0.8" opacity="0.48"/><circle cx="640.5" cy="17.4" r="0.8" opacity="0.77"/><circle cx="588.3" cy="246.1" r="0.8" opacity="0.57"/><circle cx="194.8" cy="223.9" r="0.8" opacity="0.83"/><circle cx="740.2" cy="20.8" r="1.4" opacity="0.40"/><circle cx="437.7" cy="103" r="0.8" opacity="0.44"/><circle cx="584.4" cy="133.7" r="0.8" opacity="0.71"/><circle cx="621.6" cy="190.8" r="1.4" opacity="0.51"/><circle cx="445.3" cy="64" r="0.8" opacity="0.78"/><circle cx="729.1" cy="163.4" r="0.8" opacity="0.45"/><circle cx="521.6" cy="88.9" r="0.8" opacity="0.74"/><circle cx="505.8" cy="213.9" r="1.4" opacity="0.36"/><circle cx="334.5" cy="80.7" r="0.8" opacity="0.58"/></g>
<circle cx="690" cy="58" r="56" fill="url(#moonR)"/><circle cx="690" cy="58" r="17" fill="#E9EDFF"/>
<path d="M0 286 L70 236 L130 262 L210 208 L290 256 L360 226 L450 268 L540 214 L620 250 L700 222 L800 262 V420 H0Z" fill="#2B3366"/>
<path d="M210 208 L232 226 L216 224 L200 232Z M540 214 L560 230 L544 228 L530 236Z" fill="#8C96D0" opacity=".7"/>
<path d="M0 318 C120 296 260 312 400 300 C540 290 680 306 800 296 V420 H0Z" fill="#1E3A3C"/>
<ellipse cx="120" cy="352" rx="110" ry="20" fill="#27316A"/>
<g fill="#FFD27A" opacity=".75"><circle cx="300" cy="330" r="1.6"/><circle cx="312" cy="333" r="1.3"/><circle cx="326" cy="329" r="1.5"/><circle cx="470" cy="322" r="1.4"/><circle cx="484" cy="325" r="1.2"/></g>
<ellipse cx="150" cy="200" rx="60" ry="170" fill="url(#liftR)"/>
<g stroke="#FFF3C4" stroke-width="1.6" fill="none" opacity=".9"><ellipse cx="150" cy="338" rx="14" ry="3.6"/><ellipse cx="150" cy="315" rx="14" ry="3.6"/><ellipse cx="150" cy="292" rx="14" ry="3.6"/><ellipse cx="150" cy="269" rx="14" ry="3.6"/><ellipse cx="150" cy="246" rx="14" ry="3.6"/><ellipse cx="150" cy="223" rx="14" ry="3.6"/><ellipse cx="150" cy="200" rx="14" ry="3.6"/><ellipse cx="150" cy="177" rx="14" ry="3.6"/><ellipse cx="150" cy="154" rx="14" ry="3.6"/><ellipse cx="150" cy="131" rx="14" ry="3.6"/><ellipse cx="150" cy="108" rx="14" ry="3.6"/><ellipse cx="150" cy="85" rx="14" ry="3.6"/><path d="M137 340 V80 M163 340 V80" opacity=".6"/></g>
<ellipse cx="150" cy="80" rx="26" ry="6" fill="#2A2660" stroke="#FFE28A" stroke-width="2"/>
<g filter="url(#glowR)" opacity=".55"><path d="M168 76 C300 40 400 150 540 128 C620 116 660 90 700 112" transform="translate(0 0)" stroke="#FF4F6A" stroke-width="2.6" fill="none"/><path d="M168 76 C300 40 400 150 540 128 C620 116 660 90 700 112" transform="translate(0 2.2)" stroke="#FF9B33" stroke-width="2.6" fill="none"/><path d="M168 76 C300 40 400 150 540 128 C620 116 660 90 700 112" transform="translate(0 4.4)" stroke="#FFD93D" stroke-width="2.6" fill="none"/><path d="M168 76 C300 40 400 150 540 128 C620 116 660 90 700 112" transform="translate(0 6.6)" stroke="#45D98A" stroke-width="2.6" fill="none"/><path d="M168 76 C300 40 400 150 540 128 C620 116 660 90 700 112" transform="translate(0 8.8)" stroke="#3FA2FF" stroke-width="2.6" fill="none"/><path d="M168 76 C300 40 400 150 540 128 C620 116 660 90 700 112" transform="translate(0 11)" stroke="#9A64FF" stroke-width="2.6" fill="none"/></g><path d="M168 76 C300 40 400 150 540 128 C620 116 660 90 700 112" transform="translate(0 0)" stroke="#FF4F6A" stroke-width="2.6" fill="none"/><path d="M168 76 C300 40 400 150 540 128 C620 116 660 90 700 112" transform="translate(0 2.2)" stroke="#FF9B33" stroke-width="2.6" fill="none"/><path d="M168 76 C300 40 400 150 540 128 C620 116 660 90 700 112" transform="translate(0 4.4)" stroke="#FFD93D" stroke-width="2.6" fill="none"/><path d="M168 76 C300 40 400 150 540 128 C620 116 660 90 700 112" transform="translate(0 6.6)" stroke="#45D98A" stroke-width="2.6" fill="none"/><path d="M168 76 C300 40 400 150 540 128 C620 116 660 90 700 112" transform="translate(0 8.8)" stroke="#3FA2FF" stroke-width="2.6" fill="none"/><path d="M168 76 C300 40 400 150 540 128 C620 116 660 90 700 112" transform="translate(0 11)" stroke="#9A64FF" stroke-width="2.6" fill="none"/>
<g filter="url(#glowR)" opacity=".55"><path d="M700 112 C760 140 760 200 700 206 C640 212 630 160 680 146 C730 134 770 160 800 150" transform="translate(0 0)" stroke="#FF4F6A" stroke-width="2.6" fill="none"/><path d="M700 112 C760 140 760 200 700 206 C640 212 630 160 680 146 C730 134 770 160 800 150" transform="translate(0 2.2)" stroke="#FF9B33" stroke-width="2.6" fill="none"/><path d="M700 112 C760 140 760 200 700 206 C640 212 630 160 680 146 C730 134 770 160 800 150" transform="translate(0 4.4)" stroke="#FFD93D" stroke-width="2.6" fill="none"/><path d="M700 112 C760 140 760 200 700 206 C640 212 630 160 680 146 C730 134 770 160 800 150" transform="translate(0 6.6)" stroke="#45D98A" stroke-width="2.6" fill="none"/><path d="M700 112 C760 140 760 200 700 206 C640 212 630 160 680 146 C730 134 770 160 800 150" transform="translate(0 8.8)" stroke="#3FA2FF" stroke-width="2.6" fill="none"/><path d="M700 112 C760 140 760 200 700 206 C640 212 630 160 680 146 C730 134 770 160 800 150" transform="translate(0 11)" stroke="#9A64FF" stroke-width="2.6" fill="none"/></g><path d="M700 112 C760 140 760 200 700 206 C640 212 630 160 680 146 C730 134 770 160 800 150" transform="translate(0 0)" stroke="#FF4F6A" stroke-width="2.6" fill="none"/><path d="M700 112 C760 140 760 200 700 206 C640 212 630 160 680 146 C730 134 770 160 800 150" transform="translate(0 2.2)" stroke="#FF9B33" stroke-width="2.6" fill="none"/><path d="M700 112 C760 140 760 200 700 206 C640 212 630 160 680 146 C730 134 770 160 800 150" transform="translate(0 4.4)" stroke="#FFD93D" stroke-width="2.6" fill="none"/><path d="M700 112 C760 140 760 200 700 206 C640 212 630 160 680 146 C730 134 770 160 800 150" transform="translate(0 6.6)" stroke="#45D98A" stroke-width="2.6" fill="none"/><path d="M700 112 C760 140 760 200 700 206 C640 212 630 160 680 146 C730 134 770 160 800 150" transform="translate(0 8.8)" stroke="#3FA2FF" stroke-width="2.6" fill="none"/><path d="M700 112 C760 140 760 200 700 206 C640 212 630 160 680 146 C730 134 770 160 800 150" transform="translate(0 11)" stroke="#9A64FF" stroke-width="2.6" fill="none"/>
<g filter="url(#glowR)" opacity=".55"><path d="M800 238 C660 250 520 316 380 420" transform="translate(0 0)" stroke="#FF4F6A" stroke-width="10" fill="none"/><path d="M800 238 C660 250 520 316 380 420" transform="translate(0 9)" stroke="#FF9B33" stroke-width="10" fill="none"/><path d="M800 238 C660 250 520 316 380 420" transform="translate(0 18)" stroke="#FFD93D" stroke-width="10" fill="none"/><path d="M800 238 C660 250 520 316 380 420" transform="translate(0 27)" stroke="#45D98A" stroke-width="10" fill="none"/><path d="M800 238 C660 250 520 316 380 420" transform="translate(0 36)" stroke="#3FA2FF" stroke-width="10" fill="none"/><path d="M800 238 C660 250 520 316 380 420" transform="translate(0 45)" stroke="#9A64FF" stroke-width="10" fill="none"/></g><path d="M800 238 C660 250 520 316 380 420" transform="translate(0 0)" stroke="#FF4F6A" stroke-width="10" fill="none"/><path d="M800 238 C660 250 520 316 380 420" transform="translate(0 9)" stroke="#FF9B33" stroke-width="10" fill="none"/><path d="M800 238 C660 250 520 316 380 420" transform="translate(0 18)" stroke="#FFD93D" stroke-width="10" fill="none"/><path d="M800 238 C660 250 520 316 380 420" transform="translate(0 27)" stroke="#45D98A" stroke-width="10" fill="none"/><path d="M800 238 C660 250 520 316 380 420" transform="translate(0 36)" stroke="#3FA2FF" stroke-width="10" fill="none"/><path d="M800 238 C660 250 520 316 380 420" transform="translate(0 45)" stroke="#9A64FF" stroke-width="10" fill="none"/>
<g fill="#FFF3C4"><path d="M250 57 l3 5 l-3 5 l-3 -5Z"/><path d="M330 77 l3 5 l-3 5 l-3 -5Z"/><path d="M410 119 l3 5 l-3 5 l-3 -5Z"/><path d="M480 127 l3 5 l-3 5 l-3 -5Z"/><path d="M560 115 l3 5 l-3 5 l-3 -5Z"/><path d="M626 97 l3 5 l-3 5 l-3 -5Z"/></g>
`,
  },
  {
    name: 'Vélodrome de Roubaix',
    description: 'Jour de course · la piste en béton, ses virages relevés et la tribune en fête.',
    svg: `
<defs>
<linearGradient id="skyV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7FB8E6"/><stop offset="1" stop-color="#D4E8F6"/></linearGradient>
<linearGradient id="grassV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8CC271"/><stop offset="1" stop-color="#5E9F4B"/></linearGradient>
<pattern id="crowdV" width="15" height="11" patternUnits="userSpaceOnUse"><rect width="15" height="11" fill="#2C3A5E"/><rect x="1" y="2" width="3" height="6" fill="#F2C230"/><rect x="5" y="1" width="3" height="7" fill="#E4572E"/><rect x="9" y="3" width="3" height="5" fill="#F4F1E8"/><rect x="12" y="1" width="2" height="7" fill="#35B7A3"/><rect x="3" y="8" width="3" height="3" fill="#9B5DE5"/><rect x="8" y="8" width="4" height="3" fill="#3F95DB"/></pattern>
<pattern id="chkV" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#fff"/><rect width="4" height="4" fill="#151515"/><rect x="4" y="4" width="4" height="4" fill="#151515"/></pattern>
</defs>
<rect width="800" height="420" fill="url(#skyV)"/>
<g fill="#fff" opacity=".85"><ellipse cx="120" cy="70" rx="64" ry="13"/><ellipse cx="170" cy="58" rx="42" ry="11"/><ellipse cx="610" cy="48" rx="70" ry="12"/><ellipse cx="560" cy="60" rx="40" ry="9"/></g>
<rect y="196" width="800" height="224" fill="url(#grassV)"/>
<g fill="#4E8A3E"><circle cx="40" cy="190" r="16"/><circle cx="82" cy="193" r="11"/><circle cx="230" cy="192" r="13"/><circle cx="288" cy="194" r="9"/><circle cx="360" cy="193" r="12"/></g>
<g fill="#6FAF58"><circle cx="36" cy="184" r="9"/><circle cx="226" cy="186" r="7"/></g>
<rect y="187" width="450" height="9" fill="url(#crowdV)" opacity=".95"/>
<path d="M0 196 H452 C440 248 300 330 150 420 H0Z" fill="#79B85F"/>
<g fill="#6AA852" opacity=".75"><path d="M0 300 L330 236 L352 262 L0 352Z"/><path d="M0 392 L215 330 L190 420 H0Z"/><path d="M0 214 L420 200 L420 214 L0 238Z"/></g>
<path d="M0 396 L392 228" stroke="#fff" stroke-width="2.5" fill="none" opacity=".85"/>
<path d="M452 196 C440 248 300 330 150 420 H262 C372 340 472 262 462 196Z" fill="#3F95DB"/>
<path d="M462 196 C472 262 372 340 262 420 H700 C612 330 526 250 484 196Z" fill="#DAD6CB"/>
<path d="M468 196 C479 262 396 340 326 420" stroke="#1B1B1B" stroke-width="2.5" fill="none"/>
<path d="M474 196 C490 258 446 332 410 420" stroke="#D8382F" stroke-width="3.5" fill="none"/>
<path d="M481 196 C520 252 600 330 672 420" stroke="#1F4FB5" stroke-width="2.5" fill="none"/>
<path d="M484 190 L800 108 V420 H700 C612 330 526 250 484 196Z" fill="#9AA89E"/>
<path d="M522 184 L800 118 V292 C700 246 590 214 522 186Z" fill="url(#crowdV)"/>
<path d="M514 168 L800 74 V122 L522 188Z" fill="#46633C"/>
<path d="M514 168 L800 74" stroke="#2F4529" stroke-width="3" fill="none"/>
<g fill="#E4572E"><path d="M560 168 l6 9 l6 -9Z"/><path d="M600 156 l6 9 l6 -9Z"/><path d="M640 144 l6 9 l6 -9Z"/><path d="M680 132 l6 9 l6 -9Z"/><path d="M720 120 l6 9 l6 -9Z"/></g>
<g fill="#F2C230"><path d="M580 162 l6 9 l6 -9Z"/><path d="M620 150 l6 9 l6 -9Z"/><path d="M660 138 l6 9 l6 -9Z"/><path d="M700 126 l6 9 l6 -9Z"/></g>
<path d="M548 258 L800 306 V420 H700 C650 360 596 298 548 258Z" fill="#7F8D97"/>
<path d="M548 258 L800 306" stroke="#1F4FB5" stroke-width="3" fill="none"/>
<text transform="translate(574 296) rotate(13) skewX(-6)" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="700" font-size="34" letter-spacing="2" fill="#1E2B46">VÉLODROME</text>
<g><rect x="436" y="168" width="4" height="30" fill="#151515"/><rect x="488" y="168" width="4" height="30" fill="#151515"/><rect x="432" y="156" width="64" height="13" fill="#D8382F"/><rect x="436" y="159" width="56" height="3" fill="#fff" opacity=".85"/><rect x="432" y="169" width="64" height="5" fill="url(#chkV)"/></g>
<g><rect x="402" y="176" width="3" height="22" fill="#4C555C"/><rect x="394" y="168" width="20" height="10" fill="#F4F1E8" stroke="#4C555C" stroke-width="1.5"/></g>
<g><circle cx="404" cy="132" r="7" fill="#D8382F"/><circle cx="416" cy="138" r="6" fill="#fff"/><circle cx="392" cy="140" r="6" fill="#3F95DB"/><path d="M404 139 L440 176 M416 144 L440 176 M392 146 L440 176" stroke="#8A8F96" stroke-width="1" fill="none" opacity=".7"/></g>
<g><g transform="translate(420 262) scale(1.15)"><ellipse cx="0" cy="22" rx="3" ry="15" fill="#222"/><rect x="-6" y="-1" width="12" height="13" rx="4" fill="#161616"/><path d="M-9 -3 Q0 -14 9 -3 L8 5 H-8Z" fill="#35C2A8"/><circle cy="-12" r="5.5" fill="#2F6FD0"/></g>
<g transform="translate(470 246)"><ellipse cx="0" cy="20" rx="3" ry="13" fill="#222"/><rect x="-6" y="-1" width="12" height="12" rx="4" fill="#161616"/><path d="M-9 -3 Q0 -13 9 -3 L8 5 H-8Z" fill="#F2C230"/><circle cy="-11" r="5" fill="#F2C230"/></g>
<g transform="translate(398 244) scale(.85)"><ellipse cx="0" cy="20" rx="3" ry="13" fill="#222"/><rect x="-6" y="-1" width="12" height="12" rx="4" fill="#161616"/><path d="M-9 -3 Q0 -13 9 -3 L8 5 H-8Z" fill="#4A90E2"/><circle cy="-11" r="5" fill="#1F4FB5"/></g>
<g transform="translate(446 226) scale(.65)"><ellipse cx="0" cy="20" rx="3" ry="13" fill="#222"/><rect x="-6" y="-1" width="12" height="12" rx="4" fill="#161616"/><path d="M-9 -3 Q0 -13 9 -3 L8 5 H-8Z" fill="#E4572E"/><circle cy="-11" r="5" fill="#F4F1E8"/></g></g>
<g transform="translate(290 78)"><ellipse cx="0" cy="0" rx="12" ry="5" fill="#E9ECEF"/><rect x="-22" y="-8" width="44" height="2" fill="#555"/><path d="M10 0 L30 -3" stroke="#E9ECEF" stroke-width="3"/><rect x="-1" y="-8" width="2" height="4" fill="#555"/></g>
<g><rect x="448" y="120" width="4" height="4" fill="#F2C230"/><rect x="458" y="132" width="3" height="3" fill="#E4572E"/><rect x="432" y="128" width="3" height="3" fill="#fff"/><rect x="470" y="116" width="3" height="3" fill="#3F95DB"/><rect x="426" y="144" width="3" height="3" fill="#35B7A3"/></g>
`,
  },
  {
    name: 'Stade',
    description: 'La piste d’athlétisme du vélodrome · 400 m le tour, à courir.',
    svg: `<image href="${stadeScene}" width="800" height="420"/>`,
  },
];

export const SCENE_ROTATION_MS = 60_000;
