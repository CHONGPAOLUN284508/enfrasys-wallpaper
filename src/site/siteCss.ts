/**
 * The AQUA site's stylesheet, generated here so the exact same rules can be
 * injected into the page and into the SVG used to rasterize pieces of it.
 * Every size goes through --u, the site's unit (1 at the design size), so
 * the layout scales with the browser window. Selectors are flat (no
 * ancestors) so a piece styles itself correctly when cloned on its own.
 */
const u = (n: number) => `calc(var(--u) * ${n}px)`;

export const SITE_CSS = /* css */ `
.aq-vars{
  --ink:#0d0f11; --bg:#0f1113; --ivory:#efe9de; --ivory2:rgba(239,233,222,.66); --ivory3:rgba(239,233,222,.42);
  --line:rgba(239,233,222,.10); --teal:#6fc3bb; --ocean:#1d4b6e; --deep:#0c2233;
  --glass:rgba(255,255,255,.045); --glass2:rgba(255,255,255,.07);
  font-family:'Inter',system-ui,sans-serif; color:var(--ivory);
  -webkit-font-smoothing:antialiased; font-feature-settings:'ss01','cv11';
}
.aq-site{position:absolute;inset:0;overflow:hidden;background:var(--bg);display:grid;
  grid-template-rows:${u(68)} 1fr ${u(40)};padding:0 ${u(48)};box-sizing:border-box;}
.aq-bg{position:absolute;inset:0;pointer-events:none;
  background:
    radial-gradient(${u(820)} ${u(560)} at 78% 30%, rgba(29,75,110,.34), rgba(29,75,110,0) 70%),
    radial-gradient(${u(640)} ${u(420)} at 8% 96%, rgba(60,140,135,.12), rgba(60,140,135,0) 70%),
    linear-gradient(180deg,#111316 0%,#0d0f11 100%);}
.aq-grain{position:absolute;inset:0;pointer-events:none;opacity:.5;mix-blend-mode:overlay;}

.aq-nav{position:relative;display:flex;align-items:center;justify-content:space-between;}
.aq-logo{display:inline-flex;align-items:center;gap:${u(10)};height:${u(34)};padding:0 ${u(4)};
  font-weight:600;font-size:${u(15)};letter-spacing:.34em;color:var(--ivory);}
.aq-logo svg{width:${u(22)};height:${u(22)};display:block;}
.aq-links{display:flex;align-items:center;gap:${u(30)};}
.aq-link{font-size:${u(14)};font-weight:500;color:var(--ivory2);text-decoration:none;line-height:1;white-space:nowrap;}
.aq-pill{display:inline-flex;align-items:center;height:${u(36)};padding:0 ${u(18)};border-radius:${u(18)};
  border:1px solid rgba(239,233,222,.22);background:rgba(239,233,222,.04);font-size:${u(13)};font-weight:500;color:var(--ivory);white-space:nowrap;box-sizing:border-box;}

.aq-main{position:relative;display:grid;align-items:start;}
.aq-wide .aq-main{grid-template-columns:1fr ${u(728)};column-gap:${u(48)};padding-top:${u(22)};}
.aq-compact .aq-main{grid-template-columns:1fr ${u(420)};column-gap:${u(36)};padding-top:${u(18)};}
.aq-portrait .aq-main{grid-template-columns:1fr;row-gap:${u(36)};padding-top:${u(26)};}

.aq-hero{position:relative;display:flex;flex-direction:column;align-items:flex-start;}
.aq-eyebrow{display:inline-flex;align-items:center;gap:${u(10)};height:${u(30)};padding:0 ${u(14)} 0 ${u(12)};border-radius:${u(15)};
  background:rgba(239,233,222,.05);border:1px solid var(--line);font-size:${u(11.5)};font-weight:500;letter-spacing:.14em;
  text-transform:uppercase;color:var(--ivory2);box-sizing:border-box;white-space:nowrap;}
.aq-dot{width:${u(7)};height:${u(7)};border-radius:50%;background:var(--teal);box-shadow:0 0 0 ${u(3)} rgba(111,195,187,.16);}
.aq-h1{margin:${u(22)} 0 0;font-family:'Instrument Serif',serif;font-weight:400;color:var(--ivory);
  font-size:${u(132)};line-height:.92;letter-spacing:-.012em;}
.aq-compact .aq-h1{font-size:${u(104)};}
.aq-portrait .aq-h1{font-size:${u(150)};}
.aq-line{display:block;white-space:nowrap;}
.aq-ch{display:inline-block;font-family:'Instrument Serif',serif;font-weight:400;font-style:normal;color:var(--ivory);
  font-size:inherit;line-height:inherit;}
.aq-it{font-style:italic;}
.aq-bl{display:inline-block;width:0;height:0;vertical-align:baseline;}
.aq-sub{margin:${u(26)} 0 0;font-size:${u(21)};line-height:1.35;color:var(--ivory2);font-weight:400;letter-spacing:-.005em;white-space:nowrap;}
.aq-compact .aq-sub{font-size:${u(18)};}
.aq-portrait .aq-sub{font-size:${u(24)};}
.aq-word{display:inline-block;font-family:'Inter',sans-serif;font-weight:400;color:var(--ivory2);font-size:inherit;line-height:inherit;}
.aq-cta{display:flex;align-items:center;gap:${u(20)};margin-top:${u(34)};}
.aq-compact .aq-cta,.aq-portrait .aq-cta{flex-direction:column;align-items:flex-start;gap:${u(14)};}
.aq-btn{display:inline-flex;align-items:center;gap:${u(14)};height:${u(56)};padding:0 ${u(8)} 0 ${u(26)};border:0;border-radius:${u(28)};
  background:linear-gradient(180deg,#f4efe6,#e6dfd2);color:#121416;font-family:'Inter',sans-serif;font-size:${u(17)};font-weight:600;
  letter-spacing:-.01em;cursor:pointer;box-shadow:0 1px 0 rgba(255,255,255,.6) inset,0 ${u(10)} ${u(30)} rgba(0,0,0,.35);white-space:nowrap;box-sizing:border-box;}
.aq-btn-i{display:inline-flex;align-items:center;justify-content:center;width:${u(40)};height:${u(40)};border-radius:50%;background:#121416;color:var(--ivory);}
.aq-btn-i svg{width:${u(18)};height:${u(18)};}
.aq-hint{display:inline-flex;align-items:center;gap:${u(8)};font-size:${u(13)};color:var(--ivory3);font-weight:400;white-space:nowrap;line-height:1.2;}

.aq-kit{display:flex;align-items:center;gap:${u(14)};margin-top:${u(54)};}
.aq-compact .aq-kit{margin-top:${u(34)};flex-wrap:wrap;max-width:${u(470)};}
.aq-portrait .aq-kit{margin-top:${u(40)};}
.aq-toggle{width:${u(58)};height:${u(34)};border-radius:${u(17)};background:linear-gradient(180deg,#3f9a93,#2f7c76);position:relative;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.25),inset 0 -1px 0 rgba(0,0,0,.2);box-sizing:border-box;}
.aq-toggle i{position:absolute;right:${u(3)};top:${u(3)};width:${u(28)};height:${u(28)};border-radius:50%;
  background:linear-gradient(180deg,#ffffff,#e9e5dd);box-shadow:0 ${u(2)} ${u(5)} rgba(0,0,0,.35);}
.aq-swatches{display:flex;align-items:center;gap:${u(6)};height:${u(34)};padding:0 ${u(8)};border-radius:${u(17)};
  background:var(--glass);border:1px solid var(--line);box-sizing:border-box;}
.aq-sw{width:${u(20)};height:${u(20)};border-radius:50%;box-shadow:inset 0 0 0 1px rgba(255,255,255,.18);}
.aq-chip{display:inline-flex;align-items:center;gap:${u(8)};height:${u(34)};padding:0 ${u(14)};border-radius:${u(10)};
  background:var(--glass2);border:1px solid var(--line);font-size:${u(12.5)};font-weight:500;color:var(--ivory);white-space:nowrap;box-sizing:border-box;}
.aq-chip b{font-weight:600;color:var(--teal);}
.aq-knob{width:${u(46)};height:${u(46)};display:block;}
.aq-knob img{width:100%;height:100%;display:block;}
.aq-apps{display:flex;gap:${u(10)};align-items:center;}
.aq-app{width:${u(40)};height:${u(40)};display:block;}
.aq-app svg{width:100%;height:100%;display:block;}

.aq-bento{position:relative;display:grid;gap:${u(16)};grid-template-columns:repeat(6,1fr);}
.aq-wide .aq-bento{grid-template-rows:${u(222)} ${u(198)} ${u(158)};}
.aq-compact .aq-bento{gap:${u(12)};grid-template-rows:${u(188)} ${u(166)} ${u(118)} ${u(104)};}
.aq-portrait .aq-bento{grid-template-rows:${u(206)} ${u(196)} ${u(184)};}
.aq-card{position:relative;border-radius:${u(22)};background:linear-gradient(180deg,rgba(255,255,255,.075),rgba(255,255,255,.03));
  border:1px solid rgba(255,255,255,.085);box-shadow:inset 0 1px 0 rgba(255,255,255,.07);
  box-sizing:border-box;padding:${u(20)} ${u(22)};overflow:hidden;color:var(--ivory);}
.aq-chart{grid-column:span 4;}
.aq-weather{grid-column:span 2;}
.aq-music{grid-column:span 3;}
.aq-sculpt{grid-column:span 3;}
.aq-photo{grid-column:span 2;position:relative;border-radius:${u(18)};overflow:hidden;box-sizing:border-box;border:1px solid rgba(255,255,255,.08);}
.aq-compact .aq-chart,.aq-compact .aq-music,.aq-portrait .aq-chart{grid-column:span 6;}
.aq-compact .aq-weather,.aq-compact .aq-sculpt,.aq-portrait .aq-weather,.aq-portrait .aq-music{grid-column:span 3;}
.aq-portrait .aq-sculpt{grid-column:span 2;}
.aq-portrait .aq-photo-3{display:none;}
.aq-photo img{width:100%;height:100%;object-fit:cover;display:block;}
.aq-photo span{position:absolute;left:${u(14)};bottom:${u(12)};font-size:${u(11.5)};font-weight:500;letter-spacing:.06em;color:rgba(255,255,255,.88);
  text-shadow:0 1px 8px rgba(0,0,0,.45);}

.aq-k{font-size:${u(11.5)};font-weight:500;letter-spacing:.12em;text-transform:uppercase;color:var(--ivory3);}
.aq-row{display:flex;align-items:center;justify-content:space-between;}
.aq-big{font-family:'Instrument Serif',serif;font-size:${u(46)};line-height:1;letter-spacing:-.01em;color:var(--ivory);}
.aq-delta{display:inline-flex;align-items:center;height:${u(22)};padding:0 ${u(8)};border-radius:${u(11)};background:rgba(111,195,187,.14);
  color:var(--teal);font-size:${u(11.5)};font-weight:600;}
.aq-chart svg{position:absolute;left:0;right:0;bottom:0;width:100%;height:62%;display:block;}
.aq-compact .aq-chart svg{height:56%;}
.aq-axis{position:absolute;left:${u(22)};right:${u(22)};bottom:${u(10)};display:flex;justify-content:space-between;font-size:${u(10)};color:var(--ivory3);}

.aq-temp{font-family:'Instrument Serif',serif;font-size:${u(64)};line-height:.9;margin-top:${u(14)};color:var(--ivory);}
.aq-cond{margin-top:${u(8)};font-size:${u(12.5)};color:var(--ivory2);}
.aq-fc{position:absolute;left:${u(22)};right:${u(22)};bottom:${u(16)};display:flex;justify-content:space-between;font-size:${u(10.5)};color:var(--ivory3);}
.aq-fc div{display:flex;flex-direction:column;align-items:center;gap:${u(5)};}
.aq-fc svg{width:${u(14)};height:${u(14)};color:var(--ivory2);}
.aq-compact .aq-fc{display:none;}

.aq-music-in{display:flex;gap:${u(16)};align-items:center;}
.aq-art{width:${u(86)};height:${u(86)};border-radius:${u(12)};overflow:hidden;flex:none;box-shadow:0 ${u(8)} ${u(22)} rgba(0,0,0,.4);}
.aq-art img{width:100%;height:100%;display:block;}
.aq-track{font-size:${u(16)};font-weight:600;letter-spacing:-.01em;}
.aq-artist{font-size:${u(12.5)};color:var(--ivory2);margin-top:${u(4)};}
.aq-bar{position:relative;height:${u(4)};border-radius:${u(2)};background:rgba(239,233,222,.12);margin-top:${u(18)};}
.aq-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:${u(2)};background:var(--ivory);width:26%;}
.aq-times{display:flex;justify-content:space-between;font-size:${u(10)};color:var(--ivory3);margin-top:${u(6)};font-variant-numeric:tabular-nums;}
.aq-ctrl{display:flex;align-items:center;justify-content:center;gap:${u(22)};margin-top:${u(8)};color:var(--ivory);}
.aq-ctrl button{border:0;background:none;color:inherit;padding:0;display:inline-flex;cursor:pointer;}
.aq-ctrl svg{width:${u(18)};height:${u(18)};}
.aq-play{width:${u(40)};height:${u(40)};border-radius:50%;background:var(--ivory) !important;color:#111 !important;align-items:center;justify-content:center;}
.aq-play svg{width:${u(17)};height:${u(17)};}
.aq-compact .aq-music .aq-bar,.aq-compact .aq-music .aq-times{display:none;}
.aq-compact .aq-music-in{float:left;}
.aq-compact .aq-ctrl{position:absolute;right:${u(22)};top:50%;transform:translateY(-50%);margin:0;}

.aq-sculpt-img{position:absolute;left:50%;top:46%;width:${u(178)};height:${u(178)};transform:translate(-50%,-50%);display:block;}
.aq-compact .aq-sculpt-img{width:${u(140)};height:${u(140)};}
.aq-sculpt-cap{position:absolute;left:${u(22)};bottom:${u(16)};right:${u(22)};display:flex;justify-content:space-between;font-size:${u(11)};color:var(--ivory3);}
.aq-sculpt-cap b{color:var(--ivory2);font-weight:500;}

.aq-foot{display:flex;align-items:center;justify-content:space-between;font-size:${u(11)};color:var(--ivory3);letter-spacing:.04em;}
.aq-foot span{white-space:nowrap;line-height:1;}
.aq-compact .aq-foot{visibility:hidden;}

/* while the water owns the page, the live DOM steps aside */
.aq-site.aq-hidden{background:transparent;}
.aq-site.aq-hidden .aq-bg{visibility:hidden;}
.aq-site.aq-hidden [data-phys]{visibility:hidden !important;}
.aq-site.aq-hidden .aq-sculpt-img,.aq-site.aq-hidden .aq-knob img{visibility:hidden !important;}
.aq-tremble [data-phys]{animation:aq-tremble .09s linear infinite;}
@keyframes aq-tremble{0%{transform:translate(0,0)}25%{transform:translate(.6px,-.4px)}50%{transform:translate(-.5px,.5px)}75%{transform:translate(.4px,.6px)}100%{transform:translate(0,0)}}
`;
