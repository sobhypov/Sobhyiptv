/* Support inbox for the TV interface. */
Screens.inbox = {
  title: 'رسائل الدعم', icon: 'bell',
  mount: function (root) {
    Cloud.readInbox();
    var box=h('<div class="settings"><div class="settings-inner"></div></div>');
    var inner=U.$('.settings-inner',box);
    root.appendChild(box);
    var compose=h('<div class="row focusable">إرسال رسالة للدعم</div>');
    Nav.make(compose,function(){
      var f=App.field('نص الرسالة','','text','اكتب رسالتك');
      f.input.maxLength=600;
      App.modal({title:'رسالة للدعم',body:[f.el],actions:[
        {label:'إرسال',primary:true,fn:function(){
          var text=f.input.value.trim();
          if(!text)return U.toast('اكتب الرسالة الأول');
          Cloud.sendSupport(text).then(function(){App.closeModal();U.toast('الرسالة اتبعتت');App.go('inbox');},
            function(){U.toast('مقدرتش أبعت الرسالة، جرّب تاني');});
        }},
        {label:'إلغاء',fn:App.closeModal}
      ]});
    });
    inner.appendChild(compose);
    var messages=Cloud.inbox().slice().reverse();
    if(!messages.length)inner.appendChild(h('<p>لسه مفيش رسايل.</p>'));
    messages.forEach(function(m){
      var row=h('<div class="row focusable"><div><b>'+ (m.from==='user'?'إنت':'الدعم الفني') +
        '</b><div>'+U.esc(m.body)+'</div></div></div>');
      Nav.make(row,function(){App.alert(m.title||'رسالة',U.esc(m.body));});
      inner.appendChild(row);
    });
  }
};
function updateInboxBadge() {
  var n=U.$('.nav-item[data-screen="inbox"]');
  if(!n)return;
  var badge=U.$('.inbox-badge',n), count=Cloud.unread();
  if(!badge){badge=document.createElement('span');badge.className='inbox-badge';n.appendChild(badge);}
  badge.textContent=count||'';badge.style.display=count?'':'none';
}
document.addEventListener('grinta-inbox-change',updateInboxBadge);
