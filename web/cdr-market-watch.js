"use strict";
const cdrElement=id=>document.getElementById(id);
let catalog=[];
function displaySymbol(symbol){
  if(!catalog.some(c=>c.symbol===symbol))return;
  cdrElement("cboeLink").href="https://www.cboe.com/markets/ca/equities/securities/"+encodeURIComponent(symbol)+"/";
  cdrElement("yahooLink").href="https://ca.finance.yahoo.com/quote/"+encodeURIComponent(symbol+".NE")+"/";
}
(async()=>{try{const r=await fetch("/cdr-catalog.json");if(!r.ok)throw Error("Directory unavailable");catalog=await r.json();for(const c of catalog){const o=document.createElement("option");o.value=c.symbol;o.textContent=c.symbol+" — "+c.name;cdrElement("symbolSelect").append(o);}cdrElement("symbolSelect").value="ANTR";cdrElement("symbolSelect").onchange=()=>displaySymbol(cdrElement("symbolSelect").value);displaySymbol("ANTR");}catch(e){cdrElement("coverageNote").textContent="The symbol directory is unavailable. Please use the official quote links."}})();
