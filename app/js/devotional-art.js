/* Local artwork and compact audio controls shared by TV and touch interfaces. */
var DevArt=(function(){
  var base='art/devotional/', mobile=!!window.GRINTA_MOBILE;
  var portraits=[
    {key:'الحصري',file:'hussary.jpg',name:'محمود خليل الحصري'},
    {key:'العفاسي',file:'mishary.jpg',name:'مشاري راشد العفاسي'},
    {key:'عبدالباسط',file:'abdulbasit.jpg',name:'عبد الباسط عبد الصمد'},
    {key:'المنشاوي',file:'minshawi.jpg',name:'محمد صديق المنشاوي'},
    {key:'محمدرفعت',file:'rifaat.jpg',name:'محمد رفعت'},
    {key:'الشريم',file:'shuraim.png',name:'سعود الشريم'},
    {key:'مصطفىاسماعيل',file:'mustafa.jpg',name:'مصطفى إسماعيل'}
  ];
  function norm(s){return String(s||'').toLowerCase().replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/[\sـ\u064b-\u065f]/g,'');}
  function portrait(name){var n=norm(name);return portraits.find(function(p){return n.indexOf(norm(p.key))>=0;});}
  function cover(n){return base+'cover-'+(Math.abs(Number(n)||0)%6)+'.svg';}
  function image(name,n){var p=portrait(name);return p?base+p.file:cover(n);}
  function credits(){
    var text='الحصري · Zubairkhan1، ملكية عامة. المصدر commons.wikimedia.org/wiki/File:Hussary.jpg\n'+
      'العفاسي · Viacheslav Besogonov، إعادة استخدام وفق صفحة المصدر. commons.wikimedia.org/wiki/File:Мишари_Рашид.jpg\n'+
      'عبد الباسط · commons.wikimedia.org/wiki/File:Abdul_Basit_Abd_us-Samad.jpg\n'+
      'المنشاوي · Radio Magazine 1954، ملكية عامة. commons.wikimedia.org/wiki/File:Al-Minshawi_1954.jpg\n'+
      'محمد رفعت · ملكية عامة وفق المصدر. commons.wikimedia.org/wiki/File:Rifaat_quran.jpg\n'+
      'سعود الشريم · CC0. commons.wikimedia.org/wiki/File:Saud_Shuraim.png\n'+
      'مصطفى إسماعيل · مؤلف غير معروف، اقتصاص للصورة، CC BY 4.0. commons.wikimedia.org/wiki/File:Mustafa_Ismail_(1).jpg · creativecommons.org/licenses/by/4.0\n'+
      'أغلفة القصص والزخارف من تصميم Grinta.';
    if(!mobile){App.alert('مصادر الصور',U.esc(text).replace(/\n/g,'<br>'));return;}
    var overlay=el('div','touch-overlay'), panel=el('div','touch-sheet');
    panel.append(el('h3','','مصادر الصور'),el('p','',text));
    panel.style.whiteSpace='pre-wrap';
    var b=el('button','','إغلاق');b.onclick=function(){overlay.remove();};panel.append(b);
    overlay.append(panel);document.body.append(overlay);
  }
  function el(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;}
  function carousel(parent,select){
    var slides=portraits.map(function(p){return {name:p.name,src:base+p.file,reader:p.key};})
      .concat([0,1,2].map(function(n){return {name:'قصص الأنبياء',src:cover(n),stories:true};}));
    var box=el('div','dev-carousel'), art=el('img','dev-carousel-art'), copy=el('div','dev-carousel-copy'), n=0;
    var title=el('strong'), subtitle=el('small'), buttons=el('div','dev-carousel-actions');
    function action(label,fn){
      var b=el(mobile?'button':'div','dev-carousel-button',label);
      if(mobile)b.onclick=fn;else Nav.make(b,fn);
      buttons.appendChild(b);
    }
    function draw(){var s=slides[n];art.src=s.src;art.alt='';title.textContent=s.name;
      subtitle.textContent=s.stories?'مكتبة القصص الصوتية':'قارئ القرآن الكريم';}
    action('فتح',function(){select(slides[n]);});
    action('السابق',function(){n=(n+slides.length-1)%slides.length;draw();});
    action('التالي',function(){n=(n+1)%slides.length;draw();});
    action('مصادر الصور',credits);
    copy.append(subtitle,title,buttons);box.append(art,copy);parent.appendChild(box);draw();
    var timer=setInterval(function(){
      if(!box.isConnected){clearInterval(timer);return;}
      if(!document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
        !box.contains(document.activeElement) && !box.querySelector('.focused')){n=(n+1)%slides.length;draw();}
    },9000);
    return box;
  }
  function time(n){n=Math.max(0,Math.floor(Number(n)||0));return Math.floor(n/60)+':'+('0'+n%60).slice(-2);}
  function controls(){
    var c=Devotional.current();if(!c)return;
    if(!mobile){
      function again(fn){return function(){fn();App.closeModal();controls();};}
      var s=Devotional.status();
      App.modal({title:c.title,html:'<div class="dev-tv-player-info"><img alt="" src="'+image(c.artist,0)+'"><div><p>'+U.esc(c.artist||'')+
        '</p><p>'+time(s.position)+' / '+time(s.duration)+'</p></div></div>',actions:[
        {label:Devotional.playing()?'إيقاف مؤقت':'استئناف التشغيل',primary:true,fn:again(Devotional.toggle)},
        {label:'السابق',fn:again(function(){Devotional.next(-1);})},
        {label:'التالي',fn:again(function(){Devotional.next(1);})},
        {label:'رجوع ١٥ ثانية',fn:again(function(){Devotional.seek(-15);})},
        {label:'تقديم ١٥ ثانية',fn:again(function(){Devotional.seek(15);})},
        {label:'إيقاف التشغيل',fn:function(){Devotional.stop();App.closeModal();}},
        {label:'إغلاق',fn:App.closeModal}
      ]});
      var box=document.getElementById('modal-box');box.classList.add('dev-tv-player');
      Array.prototype.forEach.call(box.querySelectorAll('.modal-actions .focusable'),function(b){
        b.onclick=function(){Nav.focus(b);if(b._onSelect)b._onSelect();};
      });
      return;
    }
    var old=document.getElementById('dev-player-panel');if(old)old.remove();
    var overlay=el('div','touch-overlay');overlay.id='dev-player-panel';
    var panel=el('div','touch-sheet dev-player-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-label','مشغل الصوت');
    var img=el('img','dev-player-art');img.src=image(c.artist,0);img.alt='';
    panel.append(img,el('h3','',c.title),el('p','',c.artist||''));
    var range=el('input');range.type='range';range.min=0;range.max=100;range.value=0;range.setAttribute('aria-label','موضع التشغيل');
    var clock=el('small','dev-player-clock');panel.append(range,clock);
    function update(){var s=Devotional.status();range.max=s.duration||100;range.value=s.position||0;clock.textContent=time(s.position)+' / '+time(s.duration);}
    range.oninput=function(){Devotional.seekTo(Number(range.value));update();};
    var row=el('div','dev-player-controls');panel.append(row);
    function button(label,fn){var b=el('button','',label);b.onclick=fn;row.append(b);return b;}
    var toggle=button('تشغيل',function(){Devotional.toggle();});
    function close(){clearInterval(timer);overlay.remove();}
    function reopen(d){Devotional.next(d);close();controls();}
    button('السابق',function(){reopen(-1);});button('التالي',function(){reopen(1);});
    button('−١٥ ث',function(){Devotional.seek(-15);});button('+١٥ ث',function(){Devotional.seek(15);});
    button('إيقاف',function(){Devotional.stop();close();});button('إغلاق',close);
    overlay.onclick=function(e){if(e.target===overlay)close();};overlay.append(panel);document.body.append(overlay);
    function refresh(){if(!Devotional.current()){close();return;}update();toggle.textContent=Devotional.playing()?'إيقاف مؤقت':'تشغيل';}
    var timer=setInterval(refresh,500);refresh();
  }
  var mini=null;
  function refreshMini(){
    var c=Devotional.current();
    if(!mini){
      mini=el(mobile?'button':'div','dev-floating-player');mini.id='dev-floating-player';
      var parent=mobile?document.body:document.getElementById('app');
      if(!parent)return;
      if(mobile)mini.onclick=controls;
      else{
        function miniButton(label,action,cls){
          var b=el('button','dev-mini-button '+(cls||''),label);b.type='button';
          Nav.make(b,action);b.onclick=function(){Nav.focus(b);action();};mini.appendChild(b);return b;
        }
        mini.openButton=miniButton('المشغّل',controls,'dev-mini-open');
        mini.toggleButton=miniButton('إيقاف مؤقت',Devotional.toggle,'dev-mini-toggle');
        miniButton('التالي',function(){Devotional.next(1);},'dev-mini-next');
        miniButton('إيقاف',Devotional.stop,'dev-mini-stop');
      }
      parent.appendChild(mini);
    }
    mini.classList.toggle('dev-hidden',!c);
    if(mobile)mini.textContent=c?(Devotional.playing()?'♫ ':'Ⅱ ')+c.title+' · المشغّل':'';
    else {
      mini.openButton.textContent=c?(Devotional.playing()?'♫ ':'Ⅱ ')+c.title+' · المشغّل':'المشغّل';
      mini.toggleButton.textContent=Devotional.playing()?'إيقاف مؤقت':'استئناف';
    }
    mini.setAttribute('aria-label','فتح مشغل الصوت');
  }
  document.addEventListener('devotionalchange',refreshMini);
  return {image:image,cover:cover,portrait:portrait,carousel:carousel,controls:controls,refresh:refreshMini};
})();
