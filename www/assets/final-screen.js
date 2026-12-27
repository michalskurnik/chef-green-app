// ── Station keys ──────────────────────────────────────────────
// The dinner map (dinner/index.html) has 4 stations; game10/game11 are not on it.
var STATION_KEYS=['station1_completed','station2_completed','station3_completed',
                  'station4_completed'];
var LEGACY_KEYS=['recipe1_completed','recipe2_completed','recipe3_completed',
                 'recipe4_completed'];

// ── Skip all ──────────────────────────────────────────────────
function skipAllAndContinue(){
  STATION_KEYS.forEach(function(k){localStorage.setItem(k,'1');});
  LEGACY_KEYS.forEach(function(k){localStorage.setItem(k,'1');});
  // Never overwrite real stars: only fill them in when nothing was saved.
  var saved=null;
  try{saved=JSON.parse(localStorage.getItem('dinner_stars_detail')||'null');}catch(e){}
  if(!saved||!saved.length){
    localStorage.setItem('dinner_stars_detail',JSON.stringify([5,5,5,5,4]));
  }
  document.getElementById('skip-overlay').style.display='none';
}

// ── Guard ─────────────────────────────────────────────────────
(function(){
  var done=STATION_KEYS.filter(function(k,i){
    return localStorage.getItem(k)==='1'||localStorage.getItem(LEGACY_KEYS[i])==='1';
  }).length;
  if(done<STATION_KEYS.length){
    document.getElementById('skip-overlay').style.display='flex';
  }
})();

// ── Sparkles ──────────────────────────────────────────────────
(function(){
  var c=document.getElementById('sparkles');
  var cols=['#F7C948','#FFD54F','#FF8F00','#4CAF50','#FFCA28'];
  for(var i=0;i<12;i++){
    var s=document.createElement('div');
    s.className='sp';
    var size=(Math.random()*6+4)+'px';
    s.style.cssText=[
      'width:'+size,'height:'+size,
      'top:'+Math.random()*100+'%',
      'left:'+Math.random()*100+'%',
      'background:'+cols[Math.floor(Math.random()*cols.length)],
      'animation-duration:'+(3+Math.random()*4)+'s',
      'animation-delay:'+(Math.random()*5)+'s',
      'opacity:0'
    ].join(';');
    c.appendChild(s);
  }
})();

// ── CTA actions ───────────────────────────────────────────────
function sendPhoto(){
  var msg=encodeURIComponent('הנה ארוחת הערב שהכנו עם השף הירוק! 🍽️✨');
  window.open('https://wa.me/972547826788?text='+msg,'_blank');
}

function downloadRecipes(){
  // Opens the in-app viewer (back + share). pdf-viewer.js is included on the page.
  openPdfViewer('/assets/dinner-recipes.pdf', 'מתכוני השף הירוק.pdf');
}

function goHub(){
  window.location.href='index.html';
}

function replay(){
  if(confirm('לאפס את ההרפתקה ולהתחיל מחדש?')){
    STATION_KEYS.concat(LEGACY_KEYS).forEach(function(k){localStorage.removeItem(k);});
    localStorage.removeItem('dinner_stars_detail');
    window.location.href='index.html';
  }
}