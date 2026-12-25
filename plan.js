(() => {
  const section=document.createElement('section');
  section.className='card';
  section.hidden=true;
  section.innerHTML='<h2>Исходный месячный план</h2><div id="planRows"></div><p class="muted">Плановые суммы не считаются записанными операциями.</p><div id="planDetails"></div>';
  $('history').closest('section').before(section);
  function renderPlan(){
    const plan=data.plan;
    const valid=plan&&['income','expense'].every(type=>plan[type]&&typeof plan[type]==='object'&&Object.entries(plan[type]).every(([id,n])=>Object.hasOwn(categories[type],id)&&Number.isFinite(n)&&n>=0));
    section.hidden=!valid;
    if(!valid)return;
    const rows=$('planRows');rows.replaceChildren();
    for(const type of ['income','expense']){
      const entries=Object.entries(plan[type]);
      row(rows,type==='income'?'Всего доходов':'Всего расходов',money(entries.reduce((s,[,n])=>s+n,0)),type);
      for(const [id,n] of entries)row(rows,categories[type][id],money(n),type);
    }
    const details=$('planDetails');details.replaceChildren();
    for(const [id,label] of Object.entries({card:'На карте изначально',cash:'Наличными изначально',creditDebt:'Остаток долга по кредитке',goal:'Цель на сессию'})){
      const n=data.details?.[id];if(Number.isFinite(n))row(details,label,money(n),'income');
    }
  }
  const previousRender=render;
  render=function(){previousRender();renderPlan();};
  renderPlan();
})();
