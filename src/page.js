export const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Weather Record: current temperature, forecasts and past-day weather</title>
<style>
:root{--bg:#f4f6f8;--ink:#14181d;--mut:#55606b;--line:#d6dde4;--acc:#1f4f8f;--warn:#9a3b00}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:780px;margin:0 auto;padding:28px 18px 60px}h1{font-size:28px;margin:0 0 6px}p.lead{color:var(--mut);margin:0 0 22px}
form{display:grid;gap:10px;background:#fff;border:1px solid var(--line);border-radius:12px;padding:16px}
label{font-size:13px;color:var(--mut)}input{width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:8px;font:inherit;background:#fff}
.row{display:grid;grid-template-columns:1fr 1fr;gap:10px}@media(max-width:560px){.row{grid-template-columns:1fr}}
button{padding:12px;border:0;border-radius:8px;background:var(--acc);color:#fff;font:600 16px system-ui;cursor:pointer}
#out{margin-top:16px}.card{background:#fff;border:1px solid var(--line);border-radius:12px;padding:16px}
.big{font-size:34px;font-weight:700;color:var(--acc)}.no{color:var(--warn)}ol{padding-left:20px}li{margin:4px 0;font-size:14px}
pre{white-space:pre-wrap;word-break:break-word;font-size:12px;background:#eef1f4;padding:10px;border-radius:8px;max-height:320px;overflow:auto}
h2{font-size:18px;margin:28px 0 8px}code{background:#e6eaef;padding:1px 5px;border-radius:4px}a{color:var(--acc)}
.ex{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0}.ex button{background:#e6eaef;color:var(--ink);font:13px system-ui;padding:6px 10px}
</style></head><body><main>
<h1>Weather Record</h1>
<p class="lead">The temperature now, the forecast ahead, or what the weather was on a past day, for any place. From Open-Meteo's weather-service models and the ERA5 record, with the place and time stated.</p>
<form id="f">
<div class="row"><div><label for="loc">Place</label><input id="loc" placeholder="London, Karachi, Austin, TX, 51.5,-0.12"></div>
<div><label for="when">Hours ahead, or a past date (optional)</label><input id="when" placeholder="48, or 2026-12-01, yesterday"></div></div>
<button>Get the weather</button>
<div class="ex"><button type="button" data-l="Tokyo" data-w="">Tokyo now</button><button type="button" data-l="Lagos" data-w="72">Lagos, next 72 h</button>
<button type="button" data-l="Chicago" data-w="2026-12-01">Chicago on 2026-12-01</button><button type="button" data-l="Karachi" data-w="yesterday">Karachi yesterday</button></div>
</form>
<div id="out"></div>
<h2>API</h2>
<p><code>GET /v1/temperature?location=London</code>, <code>GET /v1/forecast?location=Berlin&amp;window_hours=48</code>, <code>GET /v1/verify?location=Chicago&amp;date=2026-12-01</code>. Miner YAML: <a href="/miner.yaml">/miner.yaml</a>.</p>
</main>
<script>
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
async function run(){
  const loc=$("#loc").value, w=$("#when").value.trim();
  const u=!w?"/v1/temperature?"+new URLSearchParams({location:loc}):/^[0-9]{1,3}$/.test(w)?"/v1/forecast?"+new URLSearchParams({location:loc,window_hours:w}):"/v1/verify?"+new URLSearchParams({location:loc,date:w});
  $("#out").innerHTML='<div class="card">Reading...</div>';
  try{const d=await (await fetch(u)).json();
    const big=d.temperature_c!=null?d.temperature_c+" °C":d.temp_max_c!=null?d.temp_max_c+" / "+d.temp_min_c+" °C":"no figure";
    $("#out").innerHTML='<div class="card"><div class="'+(d.status==="ok"?"big":"big no")+'">'+esc(big)+'</div><p>'+esc(d.answer)+'</p><details><summary>Raw answer</summary><pre>'+esc(JSON.stringify(d,null,1))+'</pre></details></div>';
  }catch(e){$("#out").innerHTML='<div class="card no">Request failed: '+esc(e)+'</div>';}
}
$("#f").addEventListener("submit",e=>{e.preventDefault();run();});
document.querySelectorAll(".ex button").forEach(b=>b.addEventListener("click",()=>{$("#loc").value=b.dataset.l;$("#when").value=b.dataset.w;run();}));
</script></body></html>`;
