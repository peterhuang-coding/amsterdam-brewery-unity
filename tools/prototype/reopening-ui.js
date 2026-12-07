(function () {
  'use strict';
  const R=window.Reopening, C=window.DistrictCity, SG=window.SaveGuard;
  const $=id=>document.getElementById(id);
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ui={selected:null,beer:'blond',premium:false,modal:null,returnFocus:null,brewElapsed:0,sound:true,tutorialSeen:false,signature:'',lastFrame:performance.now(),lastSave:0,noticeTimer:null,audio:null,city:null,cityPath:[],cityTarget:null,cityMode:'map',cityPlace:'pub',cityNear:'pub',cityFerry:false,cityZoom:1,cityCamera:'street',hintDismissed:false,cityKeys:new Set(),cityFrame:performance.now(),notebook:false,panelOpen:true};
  let state=R.createGame(seedFromUrl());
  const serviceReactions=[];
  let reactionNightDay=state.day,reactionSequence=0,bouquetReaction=false;
  const reactionNow=()=>state.night?.elapsed||0;
  function liveReactions(){return serviceReactions.filter(r=>r.day===state.day&&r.expiresAt>reactionNow());}
  function clearReactions(){serviceReactions.length=0;bouquetReaction=false;reactionNightDay=state.day;}
  function pushReaction(reaction){
    if(!reaction||!reaction.text)return;
    if(serviceReactions.length>=3)serviceReactions.shift();
    serviceReactions.push({id:'r'+(++reactionSequence),day:state.day,seat:Math.max(0,Math.min(2,Number(reaction.seat)||0)),name:String(reaction.name||''),text:String(reaction.text),expiresAt:reactionNow()+3});
  }
  function addFlowerArrivalReaction(){
    if(!state.life?.display)return;
    const first=R.customers(state)[0];
    const bonus=R.flowerFit(state.life.display,'display')?6:3;
    pushReaction({seat:0,name:first?.name||'窗边的花',text:`窗边的花让今晚的客人愿意多等 ${bonus} 秒。`});
  }
  function addServiceReaction(before,after,id){
    const order=after.night?.orders.find(o=>o.id===id);
    if(!order||order.status!=='served')return;
    const satisfied=after.night.satisfied>before.night.satisfied;
    const seat=Math.max(0,Math.min(2,R.customers(before).findIndex(o=>o.id===id)));
    let text;
    if(order.person==='lotte'&&before.promises.lotte&&after.night.promiseKept){
      text=after.day===3?'她记得那杯黑啤，也记住了这家店最后一晚。':'她记得那杯黑啤。明晚她带乐队来。';
    }else if(order.person==='lotte'&&before.life.giftDays?.includes(before.day)){
      text=satisfied?'她提了提你今天送的花，也满意地喝完了这杯。':'她收下了花，但这一杯没让她满意；礼物和酒分开记。';
    }else if(order.person==='bram'&&before.friends.bram>0){
      text=before.prepared.includes('coffee')?(satisfied?'午市没白帮忙，今晚他多等了十秒。':'午市没白帮忙，他还是把这杯喝完了。'):(satisfied?'他记得你帮过的午市，今晚多等了十秒。':'他记得你帮过的午市，还是把这杯喝完了。');
    }else if(satisfied&&before.life?.display&&!bouquetReaction){
      bouquetReaction=true;
      text='窗边的花让这桌客人多坐了一会儿。';
    }else if(order.service==='quick'){
      text=satisfied?'赶时间的客人拿到酒，赶上了下一班电车。':'杯子没倒够，赶时间的客人先走了。';
    }else if(order.service==='full'){
      text=satisfied?'满杯端上，客人慢慢喝完了。':'这杯不够满，客人把杯子推了回来。';
    }else{
      text=satisfied?'这一杯端得正好，客人点了点头。':'这一杯没倒好，客人还是付了钱。';
    }
    pushReaction({seat,name:order.name,text});
  }
  function updateReactions(before,action){
    if(action.type==='open'){
      clearReactions();reactionNightDay=state.day;addFlowerArrivalReaction();return;
    }
    if(action.type==='serve'){addServiceReaction(before,state,action.customerId);return;}
    if(state.day!==reactionNightDay||state.phase!=='night'){clearReactions();}
  }
  let restored=false,lastSaveAt=0,lastSaveOk=null,savedCity=null,bootIssue=null,saveBlocked=false,saveUnavailable=false;
  const map={session:null,loading:true,error:null,controller:null,sequence:0,promise:Promise.resolve(),retry:null,pendingReturn:null,travelDeparture:null,progress:null};
  Object.assign(ui,{routeController:null,routeSequence:0,routePending:false,cartController:null,cartSequence:0,cartRoutePending:false,cartPath:[],travel:null,routeArrival:null});
  function validateEnvelope(envelope){try{return R.restore(envelope&&(envelope.game||envelope))||null;}catch{return null;}}
  function applyEnvelope(saved){
    if(!saved||typeof saved!=='object')return null;
    const valid=validateEnvelope(saved);if(!valid)return null;
    state=valid;savedCity=saved.city||null;
    map.pendingReturn=saved.mapTransition?.pendingReturn||null;map.travelDeparture=saved.mapTransition?.travelDeparture||null;
    ui.tutorialSeen=Boolean(saved.tutorialSeen);ui.sound=saved.sound!==false;
    ui.brewElapsed=state.phase==='brew'&&Number.isFinite(saved.brewElapsed)?Math.max(0,Math.min(6,saved.brewElapsed)):0;
    return valid;
  }
  try {
    const boot=SG.load(localStorage,validateEnvelope);
    if(boot.status==='ready'){const valid=applyEnvelope(boot.envelope);if(valid)restored=state.phase!=='welcome';else{bootIssue={status:'attention',reason:'invalid',preserved:false,backup:null,raw:boot.raw};saveBlocked=true;}}
    else if(boot.status==='attention'){bootIssue=boot;saveBlocked=true;}
    else if(boot.status==='unavailable'){saveUnavailable=true;}
  } catch {saveUnavailable=true;}
  const scene=new PubScene($('pub-canvas'));
  const districtScene=new DistrictScene($('pub-canvas'));
  const available=()=>Boolean(ui.city&&map.session?.active&&!map.loading&&!map.error&&!map.pendingReturn);
  const clocksPaused=()=>!available()||Boolean(ui.modal)||document.hidden;
  const backstage=new BackstageUI({canvas:$('pub-canvas'),getState:()=>state,dispatch,save,isPaused:clocksPaused,showModal:modal,playBeat:()=>sound('beat')});
  const journey=new JourneyUI({canvas:$('pub-canvas'),getState:()=>state,dispatch,isPaused:clocksPaused,playFeedback:()=>sound('bad'),tick:(seconds,input)=>{
    if(clocksPaused())return;
    const result=R.act(state,{type:'journeyAction',verb:'tick',value:{seconds,...input}});
    if(result.ok)state=result.state;
  }});
  $('pub-canvas').tabIndex=0;
  const DAYS=['试营业，试着活着','好评与坏账','合法地重新开业'];
  const PORTRAITS={lotte:'👩🏻',bram:'🧔🏽',marta:'👩🏼‍🍳'};
  const PLACE_COPY={
    garden:{brief:'认路 / 包装台',quote:'花店关门以前，温室已经开始下一班。',detail:'温室日间侧门。'},
    pub:{brief:'酿酒 / 开门',quote:'这块招牌归你。招牌下面的土地，房东说另谈。',detail:'回到自家柜台。酿一批新酒，或者翻开营业牌。'},
    lotte:{brief:'留酒约定',quote:'桥不收过路费，所以大家还能在桥上碰面。',detail:'Lotte 在桥边排练。给她留一杯今晚的黑啤，她会在下一晚带来乐队。'},
    coffee:{brief:'帮工 / 夜店线索',quote:'招聘联合创始人。工作内容：洗杯子。工资照付。',detail:'Bram 的午市缺人。帮完这半天，拿 €18 现金，他今晚也愿意多等你一会儿。'},
    noord:{brief:'限时打捞',quote:'城市更新的意思是：旧东西先扔进水里。',detail:'渡轮尽头是北岸旧码头。借条船，30 秒打捞酒花和密封瓶；捞到单车得付清运费。'},
    market:{brief:'现货 / 卸货路线',quote:'没有滞销，只有尚未被发现的限量款。',detail:'收摊前买一箱现货：2 杯金色艾尔、1 杯黑啤，品质 1；比自己酿（€12 / 6 杯）便宜、也少拿 3 杯。当日价格与能省多少，看下面柜台的牌价。'},
    flowers:{brief:'配花 / 礼物 / 窗台',quote:'花保鲜三天。房租每天都很新鲜。',detail:'挑三枝郁金香，选包装。可以送给 Lotte，也可以把酒馆的窗台布置起来。'},
    lab:{brief:'酒花 / 温室线索',quote:'论文还在返修，酒花已经通过鼻审。',detail:'Chen 有两份多出来的试验酒花。材料费 €6；之后每酿一批消耗一份，品质提高一级，最高 3。也可以免费问问他温室漏水的事。'}
  };
  const $board=$('action-content');

  function seedFromUrl(){const n=Number(new URLSearchParams(location.search).get('seed'));return Number.isSafeInteger(n)&&n>0?n:42;}
  function money(n){return '€'+Math.round(Number(n)||0);}
  function saveTime(ms){try{return new Date(Number(ms)||0).toLocaleTimeString('zh-CN',{hour12:false,hour:'2-digit',minute:'2-digit'});}catch{return '';}}
  function setSaveStatus(text,bad){
    const el=$('save-status');if(!el)return;
    el.textContent=text;el.classList.toggle('bad',Boolean(bad));el.setAttribute('role',bad?'alert':'status');
  }
  function saveSummary(){
    if(saveBlocked)return '自动保存已暂停 · 上次存档待处理';
    if(saveUnavailable)return '此浏览器不可写存档 · 请保持页面打开';
    if(lastSaveOk===false)return '上次保存失败 · 进度未写入';
    if(!lastSaveAt)return '尚未写入本次进度';
    return '已保存 · '+saveTime(lastSaveAt);
  }
  function save(){
    if(saveBlocked){setSaveStatus('存档待处理 · 自动保存已暂停',true);return false;}
    if(saveUnavailable){setSaveStatus('当前浏览器无法保存 · 请保持页面打开',true);return false;}
    const result=SG.write(localStorage,{game:state,city:ui.city||savedCity,mapTransition:{pendingReturn:map.pendingReturn,travelDeparture:map.travelDeparture},brewElapsed:ui.brewElapsed,tutorialSeen:ui.tutorialSeen,sound:ui.sound},Date.now());
    if(result.ok){lastSaveAt=result.savedAt;lastSaveOk=true;setSaveStatus('进度已保存 · '+saveTime(lastSaveAt),false);return true;}
    lastSaveOk=false;setSaveStatus(result.reason==='storage'?'当前浏览器无法保存 · 请保持页面打开':'保存失败 · 进度未写入，请重试',true);return false;
  }
  function manualSave(){
    const ok=save();notify(ok?'进度已保存。':'保存失败，进度未写入。请检查浏览器存储后重试。',!ok);return ok;
  }
  function sound(kind='tap'){
    if(!ui.sound)return;
    try{
      const AudioContext=window.AudioContext||window.webkitAudioContext;
      if(!AudioContext)return;
      ui.audio=ui.audio||new AudioContext();
      if(ui.audio.state==='suspended')ui.audio.resume().catch(()=>{});
      const now=ui.audio.currentTime;
      const notes=kind==='beat'?[70,105]:kind==='good'?[523.25,659.25,783.99]:kind==='bad'?[196,164.81]:[392];
      notes.forEach((freq,i)=>{const osc=ui.audio.createOscillator(),gain=ui.audio.createGain();osc.type='sine';osc.frequency.value=freq;gain.gain.setValueAtTime(0,now+i*.07);gain.gain.linearRampToValueAtTime(.04,now+i*.07+.012);gain.gain.exponentialRampToValueAtTime(.0001,now+i*.07+.21);osc.connect(gain);gain.connect(ui.audio.destination);osc.start(now+i*.07);osc.stop(now+i*.07+.23);});
    }catch{/* Audio never blocks game actions. */}
  }
  function notify(message,bad=false){
    if(!message)return;
    clearTimeout(ui.noticeTimer);$('notice').textContent=message;$('notice').className='notice visible'+(bad?' bad':'');
    ui.noticeTimer=setTimeout(()=>$('notice').classList.remove('visible'),4300);
  }
  function dispatch(action){
    if(ui.modal||!available()||ui.travel)return;
    const previous=state.phase,previousDay=state.day,before=state;
    const result=R.act(state,action);
    if(!result.ok){notify(result.message||'现在无法这样操作。',true);return;}
    state=result.state;
    updateReactions(before,action);
    if(action.type==='journeyStart'){ui.city=C.parkBike(ui.city);ui.cityKeys.clear();ui.cityPath=[];ui.cityTarget=null;journey.clear();}
    if(action.type==='journeyReturn'){journey.clear();queueReturn('flowers','place');}
    if(action.type==='explore'){ui.city=C.parkBike(ui.city);ui.cityKeys.clear();ui.cityPath=[];backstage.clear();backstage.signature='';backstage.overview=false;}
    if(action.type==='returnExplore')queueReturn('pub','place');
    if(action.type==='start'||state.day!==previousDay)queueReturn('pub','map');
    if(action.type==='start'||action.type==='city-map')setPanel(false);
    if(previous!==state.phase){
      if(state.phase==='prep')setPanel(false);
      else if(['night','brew','forage','journey','explore','summary','ending'].includes(state.phase))setPanel(true);
    }
    if(previous==='night'&&state.phase==='summary')queueReturn('pub','map');
    if(action.type==='prepare'&&action.kind==='brew')ui.brewElapsed=0;
    if(action.type==='brewHit')ui.brewElapsed=0;
    if(action.type==='serve'||action.type==='water')ui.selected=null;
    if(action.type==='serve')ui.tutorialSeen=true;
    if(result.message)notify(result.message);
    sound(['serve','brewHit','upgrade','finish'].includes(action.type)?'good':'tap');
    save();render();
    if(action.type==='explore'||action.type==='journeyStart'){$('pub-canvas').scrollIntoView({block:'center',behavior:'auto'});$('pub-canvas').focus({preventScroll:true});}
    if(action.type==='start'||state.day!==previousDay)window.scrollTo({top:0,behavior:'auto'});
    if(previous!==state.phase&&matchMedia('(max-width: 800px)').matches&&['brew','forage','summary','ending'].includes(state.phase))$('action-content').scrollIntoView({behavior:'auto',block:'start'});
    syncEvent();
  }
  function modal(kicker,title,body,buttons,kind='normal'){
    ui.cityKeys.clear();
    backstage.clear();
    journey.clear();
    ui.returnFocus=document.activeElement;
    ui.modal={kicker,title,body,buttons,kind};
    $('dialog-kicker').textContent=kicker;$('dialog-title').textContent=title;$('dialog-body').innerHTML=body;
    $('dialog-actions').innerHTML=buttons.map((b,i)=>`<button class="${b.secondary?'secondary':'primary'}" data-modal-action="${i}" ${b.disabled?'disabled':''}>${esc(b.label)}${b.description?`<small>${esc(b.description)}</small>`:''}</button>`).join('');
    $('overlay').hidden=false;
    $('dialog-actions').querySelector('button:not(:disabled)').focus();
    updateMeters();
  }
  function closeModal(){ui.modal=null;$('overlay').hidden=true;ui.lastFrame=performance.now();if(ui.returnFocus?.isConnected)ui.returnFocus.focus({preventScroll:true});}
  // Short, non-blocking local cue for the very first pour (night 1). Full
  // instructions remain in the H help modal; P still pauses with restart.
  function firstGuestCue(){
    if(ui.tutorialSeen||state.day!==1||state.phase!=='night')return '';
    return '<div class="first-guest-cue"><span class="board-eyebrow">第一杯 · 三步</span><ol><li><em>1</em><b>选中客人</b>（第一位 Marta 已为你选好）</li><li><em>2</em> 核对她想喝的酒，点「<b>开始倒酒 · E</b>」</li><li><em>3</em> 指针进浅绿区，点「<b>收杯 · Space</b>」</li></ol><button class="text-button" data-action="tutorial-dismiss">知道了，开始营业</button></div>';
  }
  function syncEvent(){
    if(ui.modal||!available()||state.phase!=='night')return;
    if(state.night.event?.status!=='pending'){
      const story=R.stories.nightView(state,R.trade.available);if(!story)return;
      modal('白天的约定 · 阅读与选择时暂停',story.title,`<p class="event-quote">“${esc(story.quote)}”</p><p>现金 ${money(state.cash)}。回应与实际供酒分别记录，不自动增加好感或音乐收益。</p>`,story.choices.map(c=>({label:c.label,description:c.detail,disabled:c.disabled,secondary:['talk','regular','water'].includes(c.id),run:()=>dispatch({type:'storyNight',choice:c.id})})),'event');
      return;
    }
    const event=R.NIGHT_EVENTS[state.night.event.id],stock=state.batches.reduce((sum,b)=>sum+R.trade.available(state,b),0);
    modal('UNINVITED · 阅读与选择时暂停',event.title,`<p class="event-quote">“${esc(event.quote)}”</p><p>手头 ${money(state.cash)} · 还剩 ${stock} 杯酒。所有费用会计入今晚的账。</p>`,event.choices.map(choice=>({
      label:choice.label,description:choice.description,
      disabled:choice.id==='comp'?stock<1:choice.id==='samples'?stock<2:choice.id==='paperwork'?state.cash<10:false,
      secondary:choice.id==='refuse'||choice.id==='tasting',run:()=>dispatch({type:'event',choice:choice.id})
    })),'event');
  }
  function showHelp(){
    if(ui.modal)return;
    if(state.phase==='journey'){modal('城市出行 · 阅读时暂停','带着一件东西和一个约定出门。','<p>花店委托占一次准备，途中不重复扣行动。WASD / 方向键移动，B 在车旁上下车，E 取放花束。自动行进会沿选定路线走，关键选择暂停。</p><p>近路的石板上快骑会伤花，软垫能保护；平路更长。街头冲突可交涉或绕开，选择对抗后用 Space 闪避、J 格挡／硬直时反击。手持花不能格挡。</p><p>列车采用虚构票务规则：每段 €4，无票遇检查另加 €8。返程可以记账买票，不必被迫逃票。票务待付会从委托收入中偿还，并影响最终净余额。</p><p>失败可说明情况或退回花，不能重复领奖。货物与自行车有位置；必须带车回花店才结算。</p>',[{label:'继续这一趟'}]);return;}
    if(state.phase==='explore'){
      const street=Backstage.streetInfo?.(state.backstage.run);
      const streetHelp=street?`<p><b>今晚 · ${esc(street.title)}</b><br>${esc(street.description)} ${esc(street.hint)}</p>`:'';
      modal('CITY BACKSTAGE · 阅读时暂停','自动探索，重要的事你来选。',streetHelp+'<p><b>自动模式：</b>点选项或按对应数字键，角色会走到目的地、拾取和使用工具。拿箱子、交还人物、进入温室前会停下来；阅读时整条街和倒计时暂停。地图下方可切换 1× / 2× 播放或手动操作，途中可点“停下来，重新选路”。</p><p><b>手动模式：</b><kbd>WASD</kbd> / 方向键移动；鼠标瞄准，左键或 <kbd>J</kbd> 下钩，右键或 <kbd>F</kbd> 喷泡沫，<kbd>Space</kbd> 朝当前方向闪避。纯键盘和触屏操作会朝行走方向使用工具；方向按钮按住移动。</p>'+((street&&street.id!=="legacy")?'<p><b>空瓶引声：</b><kbd>N</kbd> 或空瓶按钮投向瞄准方向，每趟 3 瓶、间隔 2 秒。琥珀色声纹持续 5 秒，巡查和机器会循声过去；贴得太近仍会被追。<b>拖动空桶：</b>靠近青色圆环的空桶，按 <kbd>R</kbd> 抓住，再移动拖行；再按一次放下。拖桶会降速，先放下才可闪避。空桶挡路但不装进背包。木质酒桶仍是普通货物。</p>':'')+'<p>普通货物靠近自动装包，冷藏箱要靠近按 <kbd>E</kbd>。<kbd>Q</kbd> 扔下最后一件物品，腾出空间。也可以点「整理背包」，自己选放下哪一种。红灯街的 Noor 在西北，夜店在东侧，温室在东北。</p><p>机器头上的惊叹号预告冲撞，可以闪避、钩住或用泡沫打断。墙体会挡住工具；泡沫也会让你的脚步打滑。</p><p><kbd>M</kbd> 看全图。西南的回店口按 <kbd>E</kbd> 安全撤回，带走全包。收班或受伤过多只保住半包；轻装撤回放弃背包。已交付的箱子和发现的地方会保留。月雾不会成为酒或原料。</p>',[{label:'回到街区'}]);return;
    }
    modal('HOW TO PLAY · 阅读时暂停','照顾好今天，也准备好明天。',
      '<p class="map-attribution">Map data: Kadaster / PDOK BGT · CC0-1.0。地图轮廓经过简化；店铺是虚构游戏地点。M 或全城地图按钮切换总览与本地街区，跨街区按已声明的连接短途旅行；F3 必须到岸边确认登船。</p><p><b>先逛城市。</b>WASD / 方向键移动，点击地点自动绕过运河和建筑，E 进入附近地点。B 在车旁骑车；宽桥直接骑，窄桥和渡轮推车过去，上岸后继续骑。花店可花 €4 和一次准备包三枝花，礼物和窗台都有用。去北岸走渡轮。逛地图免费，市场、咖啡馆和实验室可免费踩点，记下当晚路线、节拍与灌溉规律。办事才花行动。市场 €8 买 3 杯现货，实验室 €6 买 2 份酒花。</p><p><b>白天两次行动。</b>酿酒花 €12，得到 6 杯；帮咖啡店赚 €18；去北岸运河打捞酒花和押金瓶，躲开需要清运费的单车残骸；拜访 Lotte，答应今晚留给她一杯黑啤。</p>'+
      '<p><b>夜晚接待客人。</b>点击想先服务的人，核对口味和预算。每次开始倒酒消耗一杯库存；指针进入绿色区域再收杯。价格超过预算、口味不对或倒得太差，客人不会满意。</p>'+
      '<p><b>打烊后可以探险。每夜一趟，夜里的货留给下次营业；早上看景点手册背面的笔记。每晚都有麻烦。</b>房东、网红、检查员会提出要求。先看成本，再选应对方式；这时游戏暂停。基础租金 €18，事件会影响实际账单。</p><p><b>第三晚重开。</b>前两晚可选一件设备。最后留下至少 €100，并累计让 12 位客人满意。</p>'+
      '<p><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> 选客人 · <kbd>E</kbd> 开始倒酒 · <kbd>Space</kbd> 收杯 / 酿造确认 / 打捞 · <kbd>A</kbd><kbd>D</kbd> 移动小船 · <kbd>P</kbd> 暂停 · <kbd>H</kbd> 帮助。所有操作也有可点击按钮。</p>'+
      '<p>没酒可以送杯水善后。失手也能继续；返回白天后，去咖啡店赚一笔备货钱。</p>',[{label:'回到酒吧'}]);
  }
  function pause(reason='歇口气，客人会等你。'){
    if(ui.modal)return;
    modal('PAUSED · 时间停止','暂时逃避现实。',`<p>${esc(reason)}</p><p>船、酒、客人的耐心都停在这里。<br>房东暂时也不能发明新费用。</p><p class="save-note">${esc(saveSummary())}</p>`,[
      {label:'继续播放 / 回到街上'},
      {label:'保存进度',run:()=>{const ok=manualSave();pause(ok?'进度已保存。':'保存失败，进度未写入。');}},
      {label:'保存并回到主菜单',run:()=>{save();showMainMenu('已保存并回到主菜单。');}},
      {label:'重新开始这三天',secondary:true,run:()=>confirmRestart()}
    ]);
  }
  function showBootIssue(issue){
    if(!issue)return;
    const newer=issue.reason==='newer';
    const preserved=issue.preserved
      ?`${newer?'较新版本的存档原文':'损坏的存档原文'}已保留一份恢复副本，本版本不会自动覆盖它。`
      :`<b>未能保留原存档</b>：浏览器存储不可写或已满。在保留成功之前，本版本不会写入主存档。`;
    const backupLine=issue.backup
      ?`上一份备份可以恢复：第 ${issue.backup.envelope.game.day} 天 · 现金 ${money(issue.backup.envelope.game.cash)}。`
      :'没有找到可用的上一份备份。';
    const body=newer
      ?`<p>主存档来自较新版本（v${esc(issue.version)}），当前版本不会读取它，也不会静默覆盖它。</p><p>${preserved}</p><p>${esc(backupLine)}</p><p class="small-note">开始新一局会写入当前版本的新存档；较新存档仍留在本浏览器的恢复副本中。</p>`
      :`<p>主存档没有通过完整性校验，自动保存已暂停，避免把损坏内容当成正常进度继续写入。</p><p>${preserved}</p><p>${esc(backupLine)}</p><p class="small-note">恢复备份或开始新一局都会先处理这份存档；选择“暂不处理”则本次游戏可以继续，但不会写入存档。</p>`;
    const buttons=[];
    if(issue.backup&&issue.preserved)buttons.push({label:'恢复上一份备份',run:()=>restoreBackupNow(issue.backup,issue)});
    buttons.push({
      label:issue.preserved?'保留原存档，开始新一局':'重试保留原存档，开始新一局',
      secondary:Boolean(issue.backup&&issue.preserved),
      run:()=>acceptBootNewGame(issue)
    });
    buttons.push({label:'暂不处理（本次不保存）',secondary:true,run:()=>deferBootIssue(issue)});
    modal(newer?'SAVE VERSION · 存档版本':'SAVE RECOVERY · 存档需要处理',newer?'这个存档来自较新的版本。':'上次的存档没能通过校验。',body,buttons,'boot');
  }
  function restoreBackupNow(backup,issue){
    if(!backup||!applyEnvelope(backup.envelope)){notify('备份也无法通过校验，未覆盖当前存档。',true);if(issue)showBootIssue(issue);return;}
    saveBlocked=false;bootIssue=null;restored=true;
    const ok=save();
    notify(ok?'已恢复上一份备份。':'备份已载入，但当前浏览器无法写入存档。',!ok);
    startMap();
  }
  function acceptBootNewGame(issue){
    if(!issue.preserved){
      const copy=SG.preserve(localStorage,issue.reason==='newer'?'newer':'corrupt',issue.raw);
      if(!copy.ok){notify('仍无法保留原存档，未开始新局。请释放浏览器存储后重试。',true);showBootIssue(issue);return;}
      issue.preserved=true;
    }
    saveBlocked=false;bootIssue=null;
    const ok=save();render();
    notify(ok?'原存档已保留恢复副本。新的三天从这里开始。':'原存档已保留，但新进度写入失败；请保持页面打开并重试保存。',!ok);
  }
  function deferBootIssue(issue){
    bootIssue=issue;saveBlocked=true;
    setSaveStatus('存档待处理 · 自动保存已暂停',true);
    notify('自动保存已暂停。本次进度不会写入存档，可从主菜单重新处理。',true);
  }
  const PHASE_LABELS={welcome:'欢迎',prep:'白天准备',brew:'酿酒',forage:'打捞',explore:'夜探',journey:'出行',night:'营业',summary:'打烊结算',ending:'结局'};
  function setImmersive(on){
    document.body.classList.toggle('is-immersive',Boolean(on));
    const button=$('fullscreen-button');if(button)button.setAttribute('aria-pressed',on?'true':'false');
    if(!on&&document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});
  }
  function toggleFullscreen(){
    const shell=document.querySelector('.game-shell')||document.documentElement;
    if(document.fullscreenElement){document.exitFullscreen?.().catch(()=>{});setImmersive(true);return;}
    setImmersive(true);
    shell?.requestFullscreen?.().catch(()=>{});
  }
  function setPanel(open){
    ui.panelOpen=Boolean(open);
    const board=document.querySelector('.action-board');
    if(board)board.classList.toggle('is-open',ui.panelOpen);
    const button=$('panel-toggle');
    if(button){button.textContent=ui.panelOpen?'收起 · O':'操作面板 · O';button.setAttribute('aria-expanded',String(ui.panelOpen));button.setAttribute('aria-label',ui.panelOpen?'收起操作面板':'打开操作面板');}
  }
  function togglePanel(){setPanel(!ui.panelOpen);}
  function showMainMenu(note=''){
    const backup=SG.loadBackup(localStorage,validateEnvelope);
    const body=`<p>第 ${state.day} 天 · ${PHASE_LABELS[state.phase]||esc(state.phase)} · 现金 ${money(state.cash)} · 累计满意 ${state.totalSatisfied} 位</p>`+
      `<p class="save-note">${esc(saveSummary())}${note?'<br>'+esc(note):''}</p>`+
      `<p class="small-note">${backup.status==='ready'?`上一份备份：第 ${backup.envelope.game.day} 天 · 现金 ${money(backup.envelope.game.cash)}。`:'没有可用的上一份备份。'} “保存并退出”只回到这个菜单，不关闭浏览器。</p>`;
    const buttons=[{label:'继续当前进度'}];
    if(bootIssue){
      buttons.push({label:'处理上次存档',run:()=>showBootIssue(bootIssue)});
    }else{
      buttons.push({label:'手动保存',run:()=>{manualSave();showMainMenu('已尝试保存，结果见下方。');}});
      if(backup.status==='ready')buttons.push({label:'恢复上一份备份',secondary:true,run:()=>restoreBackupNow(backup)});
      buttons.push({label:'开始新三天',secondary:true,run:()=>confirmRestart()});
    }
    const immersive=document.body.classList.contains('is-immersive');
    buttons.push({label:immersive?'切换回页面布局':'切换到全屏布局',secondary:true,run:()=>{setImmersive(!immersive);showMainMenu(immersive?'已切换到页面布局。':'已切换到全屏布局。');}});
    modal('TWEEDE KANS · 主菜单','运河边的第二次机会。',body,buttons,'menu');
  }
  function confirmRestart(){
    if(bootIssue){showBootIssue(bootIssue);return;}
    modal('NEW BEGINNING','重新开始这三天？',`<p>当前三天的进度会被新一局替换。你可以继续使用这张相同的顾客安排。</p><p class="save-note">${esc(saveSummary())}</p>`,[{label:'保留进度，继续玩'},{label:'重新开始',secondary:true,run:()=>restart(state.seed)}]);
  }
  function restart(seed){
    cancelRoutes();map.controller?.abort();map.sequence++;map.pendingReturn=null;map.travelDeparture=null;ui.travel=null;
    state=R.createGame(seed);ui.selected=null;ui.beer='blond';ui.premium=false;ui.brewElapsed=0;ui.tutorialSeen=false;
    ui.city=null;savedCity=null;ui.cityMode='map';useDistrictView();ui.hintDismissed=false;ui.cityPlace='pub';
    saveBlocked=false;bootIssue=null;lastSaveOk=null;
    save();startMap();window.scrollTo({top:0,behavior:'auto'});
  }
  const inCity=()=>['prep','summary'].includes(state.phase);
  const nearBike=()=>Boolean(ui.city&&(ui.city.bike.mounted||ui.city.bike.pushing||C.nearBike(ui.city)));
  const gardenActive=()=>available()&&ui.city.districtId==='depijp'&&R.garden.isMapConfigured();
  const cityPlace=id=>id==='garden'?{...C.GARDEN,name:'温室日间侧门',district:'De Pijp'}:C.PLACES[id];
  const nearVenue=()=>{const p=C.near(ui.city);return p?.id==='flowerCart'?null:p?.id==='garden'?cityPlace('garden'):p;};
  function useDistrictView(){ui.cityCamera='street';ui.cityZoom=1;}
  const cityMapVisible=()=>available()&&inCity()&&(ui.cityMode==='map'||ui.cityPlace!=='pub');
  function cityView(){return {position:ui.city,path:ui.cityPath,target:ui.cityTarget,zoom:ui.cityZoom,camera:ui.cityCamera,mode:ui.cityMode,place:ui.cityPlace,afterHours:state.phase==='summary',notes:mapNotes(),bouquet:state.life.bouquet,display:state.life.display};}
  function cancelRoutes(){
    ui.routeController?.abort();ui.routeSequence++;ui.routePending=false;ui.routeArrival=null;
    ui.cartController?.abort();ui.cartSequence++;ui.cartRoutePending=false;ui.cartFollowing=false;
    ui.cityKeys.clear();ui.cityPath=[];ui.cityTarget=null;ui.cartPath=[];
  }
  function configureGarden(){
    ui.flowerCart=null;
    if(map.session.active.data.id==='depijp')R.garden.configureMap({mapVersion:map.session.manifest.mapVersion,districtId:'depijp',entry:C.GARDEN,cart:C.FLOWER_CART});
  }
  function progress(event){map.progress=event;const el=$('map-progress');if(el)el.textContent=event.received?'已读取 '+Math.ceil(event.received/1024)+' KB':'正在核验街区…';}
  function mapOperation(work){
    map.controller?.abort();const controller=new AbortController(),token=++map.sequence;
    map.controller=controller;map.loading=true;map.error=null;map.progress=null;map.retry=()=>mapOperation(work);cancelRoutes();render();
    map.promise=(async()=>{
      try{await work(controller.signal,()=>token===map.sequence&&!controller.signal.aborted);if(token!==map.sequence||controller.signal.aborted)return;
        map.loading=false;map.error=null;ui.lastFrame=ui.cityFrame=performance.now();save();render();
        if(ui.travel?.stage==='arrived')nextLeg();
      }catch(error){if(token!==map.sequence)return;map.loading=false;map.error=error.name==='AbortError'?'地图加载已暂停。':error.message;render();}
    })();
    return map.promise;
  }
  async function loadDistrict(id,signal){
    if(map.session.active?.data.id!==id)await map.session.loadDistrict(id,{signal,onProgress:progress});
    configureGarden();
  }
  function startMap(){
    return mapOperation(async(signal,current)=>{
      if(!map.session){map.session=await DistrictRuntime.open('map-data/amsterdam-shape-d30-v1/manifest.json',{signal,onProgress:progress});if(!current()){map.session.dispose();map.session=null;return;}C.configure(map.session);}
      const raw=map.travelDeparture||savedCity;
      await loadDistrict(C.requiredDistrict(raw),signal);if(!current())return;
      ui.city=raw?C.restore(raw):C.create('pub');map.travelDeparture=null;
      if(map.pendingReturn)await finishReturn(signal,current);
      if(!current())return;
      if(bootIssue)showBootIssue(bootIssue);
      else if(restored&&['night','brew','forage','explore','journey'].includes(state.phase))pause('上次的进度已恢复。准备好后，从上次停下的地方继续。');
      else if(restored)notify('进度已恢复。打烊后就能进入夜间探险。');
      else if(saveUnavailable)notify('当前浏览器无法保存进度；仍可游玩，请保持页面打开。',true);
      restored=false;
    });
  }
  function queueReturn(place,mode){
    cancelRoutes();ui.city=C.parkBike(ui.city);ui.travel=null;map.travelDeparture=null;
    map.pendingReturn={place,mode};save();
    mapOperation(finishReturn);
  }
  async function finishReturn(signal,current){
    const intent=map.pendingReturn;if(!intent)return;
    const place=C.PLACES[intent.place];if(!place)throw new Error('返回地点无法读取，请重新开始或重试。');
    await loadDistrict(place.districtId,signal);if(!current())return;
    ui.city=C.relocateToPlace(ui.city,intent.place);ui.cityPlace=intent.place;ui.cityMode=intent.mode==='place'?'place':'map';useDistrictView();
    map.pendingReturn=null;save();
  }
  function mapPanel(){
    $('city-toolbar').hidden=true;$('backstage-controls').hidden=true;$('queue').innerHTML='';$('pour-stations').innerHTML='';
    $('cash').textContent=money(state.cash);$('chapter-title').textContent=map.pendingReturn?'正在返回'+(map.pendingReturn.place==='flowers'?'花店':'酒馆'):'正在打开阿姆斯特丹';
    $board.innerHTML='<p class="board-eyebrow">AMSTERDAM / MAP</p><h2>'+(map.loading?'正在准备街区…':'街区暂时不可用')+'</h2><p role="status" id="map-progress">'+esc(map.error||'正在读取本地地图，游戏时间已暂停。')+'</p><p class="small-note">经济进度已经保留。地图就绪后才能继续行动。</p>'+(map.loading?'<button class="secondary" data-action="map-cancel">暂停加载</button>':'<button class="primary" data-action="map-retry">重试地图加载</button>')+(ui.travel?'<button class="secondary" data-action="travel-cancel">取消旅程，返回出发处</button>':'');
  }
  function drawScene(now,seconds=0){
    if(!available())return;
    if(cityMapVisible()){
      const overview=ui.cityCamera==='city'&&ui.cityMode==='map',places=C.PLACES;
      // Scene markers use actual anchor identities; economy and UI keep venue IDs.
      const markerId=id=>places[id]?.anchorId||id;
      const scenePlaces=Object.values(places).map(p=>({...p,id:p.anchorId}));
      scenePlaces.push({id:'ferrySouth',name:'F3 南岸码头',districtId:'station'},{id:'garden',name:'温室日间侧门',districtId:'depijp'},{id:'flowerCart',name:'搬花车',districtId:'depijp'});
      districtScene.draw({mode:overview?'overview':'district',camera:overview?'fit':ui.cityZoom===2?'street':'fit',data:overview?map.session.overview:map.session.active.data,
        districts:map.session.manifest.districts,activeDistrictId:ui.city.districtId,places:scenePlaces,position:{...ui.city,visited:ui.city.visited.map(markerId)},path:ui.cityPath,target:markerId(ui.cityTarget),
        afterHours:state.phase==='summary',garden:gardenActive()?{...C.GARDEN,...R.garden.context(state)}:null,flowerCart:gardenActive()?ui.flowerCart||C.FLOWER_CART:null},now/1000);
    }else{
      scene.prepareCanvas();
      if(state.phase==='explore')backstage.step(seconds);else if(state.phase==='journey')journey.step(seconds);else scene.draw(state,now,ui.selected,cityView(),state.phase==='night'?liveReactions():[]);
    }
  }
  // Mini scenes use a fixed 1100 x 640 logical space, regardless of backing DPR.
  backstage.trackPointer=function(e){const p=scene.logicalPoint(e.clientX,e.clientY);this.pointer=p;this.updateAim();};

  function expeditionInvitation(){
    const used=state.prepared.includes('explore');
    if(state.phase==='prep')return '<p class="small-note">白天自由逛街 → 傍晚酒馆营业 → 打烊后，城市背面开门。出门不占明天的准备机会。</p>';
    return `<div class="expedition-invitation"><p class="board-eyebrow">00:40 / 城市背面</p><h3>${used?'这夜的收获，留给明天。':'游客睡了，这座城还没。'}</h3><p>超市后场、红灯街、夜店、失物分拣场与温室。选路线后自动走，关键事情停下来由你决定。每夜一趟。</p><button class="primary" data-action="expedition-launch" ${used?'disabled':''}>${used?'今晚已经探险过了':'带上工具，开始夜间探险 →'}</button></div>`;
  }
  function chooseExpedition(){
    if(state.phase!=='summary'||state.prepared.includes('explore'))return;
    const street=Backstage.streetInfo?.(Backstage.create(state.seed,state.day));
    const tonight=street?`<p><b>今晚 · ${esc(street.title)}</b></p>`:'';
    const essentials='<p>工具免费借用，每夜只出一趟门。实际行动 180 秒，阅读选项时暂停：角色自动行走，关键时刻由你选择，也可切 2× 或手动。回家必须自己走到真正的回店口（西南出口），不能瞬移。</p>';
    const roadDetail=street?`<details><summary>今晚的路线与地点细节（超市后场 / 夜店 / 分拣场 / 温室）</summary><p><b>今晚路线：</b>${esc(street.description)} ${esc(street.hint)}</p><p>超市有货架、冷库与可打开的卸货捷径；夜店有六秒鼓点掩护。分拣场可以停带、反转、钩货；温室能关阀抢时间，也能花零件修出后续夜晚的干路。每套工具都附带 3 只空瓶。引声带开巡查，或拖动青环空桶挡住冲撞；自动探索也能选择这两种做法。</p><p>有人在 NO SIGNAL 夜店落下一箱“进口酵母”。红灯街的 Noor 知道来历。去找箱子，也可以走自己的路。</p><p>角色会自动探索和使用工具，你只需要在关键时刻选怎么做。阅读选项时时间暂停；途中可以切换 2× 播放或手动操作。实际行动时间 3 分钟，选择回家后自动走到出口。</p></details>`:'';
    modal('出门前 · 工具免费借用','今晚带哪一套？',tonight+essentials+roadDetail,[...Object.entries(Backstage.KITS).map(([id,k])=>({label:k.name,description:k.detail,run:()=>dispatch({type:'explore',kit:id})})),{label:'先留在酒馆',secondary:true}],'loadout');
  }
  function renderCityToolbar(){
    const toolbar=$('city-toolbar');toolbar.hidden=!inCity();if(!inCity())return;
    const near=nearVenue(),busy=Boolean(state.life.arrangement),bike=ui.city.bike;
    toolbar.innerHTML=`<span>${state.phase==='summary'?'深夜':'白天'} · ${bike.pushing?'推车过桥':bike.mounted?'骑行中':'步行'} · 已发现 ${ui.city.visited.length}/${Object.keys(C.PLACES).length}</span>`+
      `<button data-action="city-bike" ${busy||!nearBike()?'disabled':''}>${bike.mounted||bike.pushing?'停好自行车':C.rideable(ui.city.x,ui.city.y)?'骑上自行车':'推着自行车走'} · B</button>`+
      (!nearBike()?'<button data-action="city-bike-find" '+(busy?'disabled':'')+'>去取停好的车</button>':'')+
      `<button data-action="city-notebook" ${busy?'disabled':''}>${ui.notebook?'收起':'打开'}景点手册</button>`+
      (ui.cityMode==='place'?`<button data-action="city-map" ${busy?'disabled':''}>← 出去逛逛 · M</button>`:
      ui.cityCamera==='street'
        ?`<button data-action="city-overview" ${busy?'disabled':''}>全城地图 · M</button><button data-action="city-zoom">${ui.cityZoom===1?'跟随人物':'固定街区'}</button><button data-action="city-enter" ${near?'':'disabled'}>${near?'进入 '+esc(near.name)+' · E':'靠近地点后按 E'}</button>`
        :`<button data-action="city-street">回到街头 · M</button><button data-action="city-enter" ${near?'':'disabled'}>${near?'进入 '+esc(near.name)+' · E':'靠近地点后按 E'}</button>`);
  }
  function flowerPanel(){
    const a=state.life.arrangement;
    if(!a)return '';
    const palette=R.flowerPalette(a.stems),names={warm:'暖色',cool:'冷色',mixed:'混色'};
    return `<p class="board-eyebrow">BLOEMEN / 自己包一束</p><h2>把今天包得好看点。</h2><p class="board-copy">Lotte 喜欢热烈的暖色和丝带；酒馆木窗台适合冷色与牛皮纸。混搭也能送，只是效果不同。</p><div class="flower-bench">${R.FLOWERS.map((f,i)=>`<button class="flower-stem ${a.stems.includes(i)?'chosen':''}" style="--petal:${f.color}" data-action="flower-pick" data-stem="${i}" data-focus="stem-${i}" aria-pressed="${a.stems.includes(i)}"><span class="tulip">♧</span><strong>${f.name}</strong><small>${a.stems.includes(i)?'已选 · 再点放回':'拿起这枝'}</small></button>`).join('')}</div><p class="field-label">手中 ${a.stems.length}/3 枝 · ${a.stems.length?names[palette]:'尚未选花'}</p><div class="price-options">${[['paper','牛皮纸'],['ribbon','丝带']].map(([id,label])=>`<button class="price-option ${a.wrap===id?'selected':''}" data-action="flower-wrap" data-wrap="${id}" aria-pressed="${a.wrap===id}">${label}</button>`).join('')}</div><button class="primary" data-action="flower-finish" ${a.stems.length!==3||!a.wrap?'disabled':''}>包好，带走 · €4 / 1 次准备</button><button class="text-button" data-action="flower-cancel">先不买，把花放回去</button>`;
  }
  function bouquetPanel(place){
    const b=state.life.bouquet;
    if(!b)return state.life.display&&place==='pub'?'<p class="promise-note">✿ 窗台有你布置的花，客人多等 '+(R.flowerFit(state.life.display,'display')?6:3)+' 秒。</p>':'';
    return `<div class="bouquet-card"><strong>✿ ${({warm:'暖色',cool:'冷色',mixed:'混色'})[b.palette]}花束 · ${b.wrap==='paper'?'牛皮纸':'丝带'}</strong><p>${b.stored?'花在自行车前篮，取车时才能拿到。':'花拿在手里。送出去后，对方会记得。'}</p>`+
      `<button class="secondary" data-action="flower-store" ${nearBike()?'':'disabled'}>${b.stored?'从前篮拿回花':'把花放进前篮'}</button>`+
      (state.phase==='prep'&&!b.stored&&['pub','lotte'].includes(place)?`<button class="primary" data-action="flower-use" data-target="${place==='pub'?'display':'lotte'}">${place==='pub'?'布置酒馆窗台':'把花送给 Lotte'} · ${R.flowerFit(b,place==='pub'?'display':'lotte')?'很合适':'自由搭配'}</button>`:'')+'</div>';
  }
  const clueCopy={
    market:'超市：绕货架北侧进冷库；东墙卸货门能从里面打开，记住后下次还在。',
    club:'夜店：六秒静音、六秒鼓点。鼓点掩盖动静；静音时空瓶能引开更远的保安。',
    greenhouse:'温室：喷淋六秒、间歇四秒。靠近西侧阀门关闭喷淋，争取十二秒干路；花一件可修零件修好水泵，以后每夜都能走干路。'
  };
  function mapNotes(){return [...state.life.morning,...R.stories.morning(state),...state.life.clues.map(id=>clueCopy[id]).filter(Boolean),...R.garden.notes(state)];}
  function gardenPanel(){
    const g=R.garden.context(state);
    return `<div class="character-event"><h3>温室日间侧门</h3><p>${g.pump?'修好的水泵在滴灌，入口已经干了。':'搬花工沿湿车辙进出，侧门没有上锁。'} 花店的包装台在这里，不用接任务也可以来看。</p><p>送花途中可改道：重新包扎用 8 秒，受损花 +30 品质、最高恢复至 90，之后减少石板颠簸。${g.introduced?'凭 Ada 的介绍免材料费。':'材料费 €2；Ada 在花店可以免费介绍。'} 不延长花束或急件时限。</p><p class="small-note">这次只是来认路，不领钱、不拿酒花、不占准备次数。夜探仍从打烊后的原入口开始。</p><button class="secondary" data-action="city-travel" data-place="flowers">回花店看看委托</button><button class="text-button" data-action="city-map">留在街上继续逛</button></div>`;
  }
  function characterPanel(place){
    const v=R.stories.dayView(state,place);if(!v)return '';
    if(v.thread)return `<div class="character-event"><span class="board-eyebrow">${esc(v.name)} · 这次的约定</span><p>${esc(R.stories.notes(state)[state.stories.threads.indexOf(v.thread)])}</p></div>`;
    return `<div class="character-event"><span class="board-eyebrow">白天遇见 / ${esc(v.name)}</span><h3>${esc(v.title)}</h3><p>${esc(v.day)}</p>${v.context?'<p class="promise-note">'+esc(v.context)+'</p>':''}<p class="small-note">聊天不占准备次数；每晚最多接一件角色事件，每条人物线三天内只触发一次。${v.busy?'今晚已有约，明天仍可回来聊。':'今晚的具体成本会在选择前说明，可免费回应。'}</p><button class="primary" data-action="story-day" data-id="${v.id}" data-choice="accept" ${v.busy?'disabled':''}>${esc(v.accept)}</button><button class="secondary" data-action="story-day" data-id="${v.id}" data-choice="decline">${esc(v.decline)} · 本局不再邀请</button></div>`;
  }
  function characterNotes(){
    const notes=R.stories.notes(state);if(!notes.length)return '';
    return '<details class="character-journal"'+(['summary','ending'].includes(state.phase)?' open':'')+'><summary>街坊的回话 · '+notes.length+' 段</summary><ul>'+notes.map(n=>'<li>'+esc(n)+'</li>').join('')+'</ul></details>';
  }
  function lotteMorningNote(){
    if(state.day<2)return '';
    const previous=state.day-1,gifts=state.life.giftDays||[],report=state.reports.find(r=>r.day===previous),lines=[];
    if(gifts.includes(previous))lines.push('Lotte 提了提你昨天送的花。花留在她那边，音乐仍只跟留酒有关。');
    if(report?.promiseKept)lines.push('Lotte 记得昨天那杯黑啤。');
    if(report?.promiseBroken)lines.push('Lotte 昨天没等到那杯黑啤；她把琴收回了琴盒。');
    if(!lines.length)return '';
    return `<div class="morning-post lotte-memory"><strong>桥边的回话</strong><p>${lines.map(esc).join('</p><p>')}</p></div>`;
  }
  function lotteMemoryCard(){
    const gifts=state.life.giftDays||[],reports=state.reports||[],kept=reports.filter(r=>r.promiseKept),broken=reports.filter(r=>r.promiseBroken),lines=[];
    if(gifts.length)lines.push(`你送过 Lotte ${gifts.length} 束花（第 ${gifts.join('、')} 天）。`);
    else if(state.life.gifts>0)lines.push(`你送过 Lotte ${state.life.gifts} 束花（旧存档没有逐日日期）。`);
    if(kept.length||broken.length){
      const parts=[];
      if(kept.length)parts.push(`兑现 ${kept.length} 次（第 ${kept.map(r=>r.day).join('、')} 天）`);
      if(broken.length)parts.push(`失约 ${broken.length} 次（第 ${broken.map(r=>r.day).join('、')} 天）`);
      lines.push('留酒约定：'+parts.join('；')+'。');
      const musicNights=kept.filter(r=>r.day<3).map(r=>`第 ${r.day+1} 晚她带乐队来`);
      lines.push(musicNights.length?musicNights.join('；')+'。':'第三晚的约定只在最后一夜兑现，没有第四晚演出。');
    }
    if(!lines.length)return '';
    lines.push('花是礼物，不会自动换演出；只有当晚满意招待留的黑啤，才影响次晚音乐。');
    return `<div class="morning-post lotte-memory"><strong>Lotte 的花与酒</strong><p>${lines.map(esc).join('</p><p>')}</p></div>`;
  }
  function scoutPanel(place){
    const id=place==='market'?'market':place==='coffee'?'club':place==='lab'?'greenhouse':null;
    if(!id)return '';
    const known=state.life.clues.includes(id);
    const copy={
      market:['卸货单的背面',known?esc(clueCopy.market):'搬货工把一张旧路线图压在空箱底下。货物的出口，有时也是人的入口。','看看卸货路线 · 免费'],
      club:["Bram 听过的下一首歌",known?esc(clueCopy.club):'Bram 下午给夜店送咖啡。他记得的不光是欠款，还有后台的音乐间歇。','打听夜店节拍 · 免费'],
      greenhouse:['Chen 的维修便签',known?esc(clueCopy.greenhouse):'Chen 给温室修过水泵。“报销还没批，漏水倒是按时上班。”他在便签上画出了西侧阀门。','打听温室灌溉 · 免费']
    }[id];
    return `<div class="scout-note"><span class="board-eyebrow">白天踩点 / 今夜可用</span><h3>${copy[0]}</h3><p>${copy[1]}</p><button class="secondary" data-action="scout" data-place="${place}" ${known?'disabled':''}>${known?'已记进地图背面':copy[2]}</button></div>`;
  }
  function marketReceiptCard(v){
    switch(v.receipt){
      case 'available': {
        const errandLabel=v.canClaim
          ? (state.hops>=15
            ? '兑现回执 · 1 次行动 · 不花钱 → 3 杯品质 1 金色艾尔（酒花已满 15，不补、不折现金）'
            : '兑现回执 · 1 次行动 · 不花钱 → 3 杯品质 1 金色艾尔 +1 酒花（最多 15）')
          : '兑现回执 · 现在无法办理';
        return `<div class="upgrade-card" id="market-receipt-card"><strong>超市回执 · 可兑现</strong><p>${esc(v.reason)}</p>`+
          `<button class="primary" data-action="market-errand" ${v.canClaim?'':'disabled'}>${errandLabel}</button></div>`;
      }
      case 'pending':
        return `<div class="upgrade-card" id="market-receipt-card"><strong>超市回执 · 今晚先记账</strong><p class="small-note">${esc(v.reason)}</p></div>`;
      case 'claimed':
        return `<div class="upgrade-card" id="market-receipt-card"><strong>超市回执 · 已兑现</strong><p class="small-note">回执已经兑现过，不能重复领取。</p>`+
          `<button class="primary" data-action="market-errand" disabled>回执已兑现 · 不能重复领取</button></div>`;
      case 'expired':
        return `<div class="upgrade-card" id="market-receipt-card"><strong>超市回执 · 已过期</strong><p class="risk-note">${esc(v.reason)}</p></div>`;
      case 'final':
        return `<div class="upgrade-card" id="market-receipt-card"><strong>超市回执 · 无法兑现</strong><p class="risk-note">${esc(v.reason)}</p></div>`;
      default:return '';
    }
  }
  function marketPanel(){
    const v=R.marketInfo(state);
    const usedMarket=state.prepared.includes('market');
    const batchFull=state.batches.length+2>32;
    const buyDisabled=state.actions<1||usedMarket||state.cash<v.price||batchFull;
    const buyLabel=usedMarket?'今天已经进过货了':`买收摊酒箱 · ${money(v.price)} · 1 次行动`;
    let html=`<div class="upgrade-card" id="market-shift-card"><span class="board-eyebrow">免费情报 · 今晚的超市</span>`+
      `<strong>${esc(v.label)}</strong><p>${esc(v.clue)}</p><p class="small-note">看情报免费，不花行动、不改动今晚的结果；真办事才花钱花行动。</p></div>`;
    const savings=12-v.price;
    html+=`<div class="upgrade-card" id="market-crate-card"><strong>收摊酒箱 · ${money(v.price)}</strong>`+
      `<p>2 杯金色艾尔、1 杯运河黑啤，品质 1。比自己酿（€12 / 6 杯）少花 €${savings}，也少拿 3 杯。</p>`+
      (v.priceReason?`<p class="risk-note">${esc(v.priceReason)}</p>`:`<p class="small-note">今天是常规收摊价。</p>`)+
      `<button class="primary" data-action="prepare" data-kind="market" ${buyDisabled?'disabled':''}>${esc(buyLabel)}</button>`+
      (usedMarket?'<p class="small-note">现货已收进库存，每天只进一次。</p>':
        batchFull?'<p class="small-note">库存批次已满（32 批），先用掉一些再进货。</p>':
        state.actions<1?'<p class="small-note">今天的行动已用完，现货只能明天再来。</p>':
        state.cash<v.price?'<p class="small-note">手头的钱不够；Bram 的咖啡午市还在招临时工。</p>':'')+`</div>`;
    if(state.day<3){
      const nextDay=state.day+1;
      html+=`<p class="promise-note">夜里两条路：直接去货架或冷库拿货，货立刻进背包，但次日（第 ${nextDay} 天）这箱涨价 €2（只涨第 ${nextDay} 天）；或者亲手把滚动酒桶送到柜台、安全撤离，不碰库存，次日（第 ${nextDay} 天）白天花 1 次行动来跑不发工资的补班，换回 3 杯品质 1 的金色艾尔和 1 份酒花（最多 15）。</p>`;
    } else {
      html+='<p class="risk-note">第 3 夜是最后一夜，没有第 4 天：今夜直接去货架/冷库拿货，货入包就是全部收益，价格不会再涨；把酒桶送到柜台，也换不到能兑现的补班回执。眼前这个价格，就是今夜最后的价格。</p>';
    }
    html+=marketReceiptCard(v);
    return html;
  }
  const tripLabel={day:'夜次',status:'结果',cups:'剩杯',hops:'酒花',cash:'现金',visited:'路线',outcomes:'记事',extracted:'安全回店',bailed:'轻装撤回',rescued:'获救，保住半包',market:'超市',redlight:'红灯街',club:'夜店',sorting:'分拣场',greenhouse:'温室','market-salvaged':'收过超市货物','market-shortcut':'打开卸货捷径','club-backstage':'走过夜店后台','sorting-stopped':'传送带停过','sorting-reversed':'倒转分拣带','greenhouse-valve':'阀门关闭十二秒','greenhouse-repaired':'修好水泵，后续夜晚保留'};
  function tripWord(v){return tripLabel[v]||String(v??'');}
  function tripList(v){return (Array.isArray(v)?v:[v]).filter(Boolean).map(x=>esc(tripWord(x))).join('、');}
  function cityNotebook(){
    if(!ui.notebook)return '';
    const journal=Array.isArray(state.backstage?.journal)?state.backstage.journal:[];
    const trips=journal.slice(-3).reverse().map(t=>{
      if(!t||typeof t!=='object')return '';
      const status=tripWord(t.status||'bailed'), visited=tripList(t.visited), outcomes=tripList(t.outcomes);
      return `<li><strong>第 ${esc(t.day??'?')} 夜 · ${esc(status)}</strong><br>带回 ${esc(t.cups??0)} 杯酒 · ${esc(t.hops??0)} 份酒花 · ${money(Number(t.cash)||0)}<br><span>${visited?visited:'未到地点'}${outcomes?'｜'+outcomes:''}</span></li>`;
    }).join('');
    return `<div class="city-notebook"><p class="board-eyebrow">景点手册 / 正面给游客，背面留给自己</p><p>北岸渡轮 · 运河桥 · 南街花市。点击下方地点就能实际走过去。宽桥可以骑；窄桥和渡轮推车通过，上岸后继续骑。按 B 或进店才会停好车。</p><strong>地图背面的笔记</strong><ul>${mapNotes().length?mapNotes().map(n=>'<li>'+esc(n)+'</li>').join(''):'<li>夜里亲自走过的地方，才会写在这里。</li>'}</ul><strong>最近几趟夜路</strong><ul class="trip-log">${trips||'<li>还没有夜探记录。打烊后出门，回来把故事写在这里。</li>'}</ul>${journeyHistory()}</div>`;
  }
  function journeyHistory(){return '<strong>白天出行后记</strong><ul class="journey-history">'+(state.journeys.history.map(t=>`<li>第 ${t.day} 天 · ${t.kind==='rail'?'远郊展厅':'桥边送花'} · ${Journey.LABELS[t.outcome]}<br>花束 ${t.quality}/100 · 报酬 €${t.reward} · 已付交通 €${t.paid}<br>${esc(t.note)}${t.help?'<br>同行人记得你帮忙收过纸袋。':''}</li>`).join('')||'<li>还没有出行记录。带车去南街花店看看委托。</li>')+'</ul>'+R.trade.notes(state).map(n=>'<p class="promise-note">'+esc(n)+'</p>').join('');}
  function tonightObligations(){
    if(state.phase!=='prep')return '';
    const contract=state.trade.contracts.find(c=>c.status==='accepted'&&c.dueDay===state.day);
    const lotte=Boolean(state.promises.lotte);
    if(!contract&&!lotte)return '';
    const detail=contract?R.trade.brief(state,contract):null;
    const stout=state.batches.filter(b=>b.beer==='stout');
    const total=stout.reduce((sum,b)=>sum+b.cups,0);
    const qualifying=contract?stout.filter(b=>b.quality>=detail.quality).reduce((sum,b)=>sum+b.cups,0):total;
    const reserved=contract?.reservedBatch?1:0;
    const need=(lotte?1:0)+(contract?1:0);
    const asks=[];
    if(lotte)asks.push('Lotte 留酒 1 杯');
    if(contract)asks.push(`供酒单 1 杯 · 品质≥${detail.quality}${reserved?' · 已预留':''}`);
    const lines=[`今晚要留：${asks.join('；')}。现有黑啤 ${total} 杯${contract?`，其中达标 ${qualifying} 杯`:''}。`];
    if(total<need)lines.push(`还缺 ${need-total} 杯黑啤。可再酿一批、到市场买现货${contract&&detail.quality>1?'（品质 1 现货不满足供酒单）':''}，或免费取消供酒单。`);
    else if(contract&&qualifying<1)lines.push(`供酒单没有达标黑啤；市场品质 1 现货不满足，需要自己酿品质≥${detail.quality} 的黑啤。`);
    else lines.push(`够今晚${contract&&lotte?'两件事':contract?'这张供酒单':'的留酒'}${total>need?`；散客还剩 ${total-need} 杯黑啤可用`:'；散客不要再点黑啤'}。`);
    if(contract&&state.day===3)lines.push('第三晚是最后一晚，供酒单不能拖到第 4 天。');
    return `<div class="promise-note" id="tonight-obligations"><strong>今晚的酒去了哪里</strong><br>${lines.map(esc).join('<br>')}</div>`;
  }
  function contractPanel(){
    const c=state.trade.contracts.find(c=>['offered','accepted'].includes(c.status));if(!c)return '';
    const detail=R.trade.brief(state,c);
    const button=(label,choice,batchId)=>`<button class="secondary" data-action="contract" data-id="${esc(c.id)}" data-choice="${choice}" ${batchId?`data-batch="${esc(batchId)}"`:''}>${esc(label)}</button>`;
    let html=`<div class="journey-invitation"><h3>${esc(detail.label)} · 第 ${c.dueDay} 晚${c.dueDay===state.day?'（今晚）':'（明晚）'}</h3><div class="contract-checklist"><span>${R.trade.LABELS[c.status]}</span><span>黑啤 1 杯 / 品质 ≥ ${detail.quality}</span><span>约定 €${detail.price} / 满意 +€2</span><span>${detail.pouring?'正在倒酒':detail.reserved?'已保护 1 杯':detail.missing?'缺合格黑啤 1 杯':'库存达标，未预留'}</span></div><p class="promise-note">下一步：${esc(detail.next)}</p><details><summary>交接来由与条款</summary><p>管理员：“${esc(R.trade.memory(state,c))}”</p><p>倒酒与品质小费照常。${c.dueDay===3?'最晚第三晚兑现。':''} 与 Lotte 留酒换音乐是两份不同约定。</p></details>`;
    if(c.status==='offered')return html+'<p>不占准备次数，但要为它备酒。没答应不算失约，开门后未答复的邀请自动结束。</p>'+button('答应这张预订单','accept')+button('这次只接送花，不供酒','decline')+'</div>';
    const reserved=state.batches.find(b=>b.id===c.reservedBatch);
    if(reserved)html+=`<p>已预留 1 杯 · 品质 ${reserved.quality} / 3${reserved.aged?' · 陈酿':''}</p>`;
    if(!state.night?.pours.some(p=>p.customerId===c.customerId)){
      html+=state.batches.filter(b=>b.beer==='stout'&&b.quality>=detail.quality&&b.cups>0&&b.id!==c.reservedBatch).map(b=>button('预留第 '+b.madeDay+' 天批次 · 品质 '+b.quality+' · 剩 '+b.cups+' 杯','reserve',b.id)).join('');
      if(reserved)html+=button('释放这一杯，保留订单','release');
      html+=button('说明缺货，免费协商取消','cancel');
    }
    return html+'</div>';
  }
  function selectedBatch(guest){
    const candidates=state.batches.filter(b=>b.beer===ui.beer&&R.trade.available(state,b,guest?.id)>0);
    const c=guest&&R.trade.forGuest(state,guest.id);
    return candidates.find(b=>b.id===ui.batchId)||candidates.find(b=>c&&b.id===c.reservedBatch)||candidates.find(b=>c&&b.quality>=R.trade.terms(state,c).quality)||candidates[0]||null;
  }
  function journeyInvitation(){
    const disabled=state.actions<1||state.journeys.usedDay===state.day||Boolean(state.life.bouquet)||!nearBike();
    return `<div class="journey-invitation"><h3>替花店跑一趟</h3><p>每日一份委托，占 1 次准备；花由店主提供。装载、选路、送达后带车返回，不影响原有私人配花。</p><button class="primary" data-action="journey-start" data-kind="delivery" ${disabled?'disabled':''}>桥边送花 · 自行车与街头遭遇</button><button class="secondary" data-action="journey-start" data-kind="rail" ${disabled?'disabled':''}>远郊展厅送花 · 虚构 NS 往返</button><p class="small-note">${!nearBike()?'先把停好的自行车带到花店。':state.life.bouquet?'先送出或布置你自己的花束。':state.journeys.usedDay===state.day?'今天的委托已经接过。':'近路有可绕开的冲突；铁路有买票路线。普通漫游仍免费。'}</p></div>`;
  }
  function sleepPanel(){
    const report=state.reports[state.reports.length-1];
    return `<details class="night-ledger"><summary>今晚营业账 · ${report.served} 杯 / 收入 ${money(report.earned)}</summary>${receipt(report)}<p>${esc(report.note)}</p><p>深夜另带回 ${money(state.backstage.cashAfterClose)}；现在手头 ${money(state.cash)}。</p></details>`+
      (state.day<3?'<details class="night-ledger"><summary>睡前改造酒馆 · 免费选一件，直接到明早</summary>'+Object.values(R.UPGRADES).filter(u=>!state.upgrades.includes(u.id)).map(u=>`<button class="upgrade-card" data-action="upgrade" data-upgrade="${u.id}"><strong>${esc(u.name)} →</strong><small>${esc(u.description)}</small><small>${esc(u.tradeoff)}</small></button>`).join('')+'</details><button class="secondary" data-action="next">收好东西，睡到明早 →</button>':'<button class="primary" data-action="finish">结束第三夜，看看这三天的故事 →</button>');
  }
  function firstWalkCard(){
    // Optional day-1 recommendation: exactly ONE current, feasible step.
    // Every button is an ordinary real action — free City travel or the real
    // one-preparation promise. The card never teleports, never enters the
    // nearest place while labelling it as the pub, and never grants rewards.
    if(state.phase!=='prep'||state.day!==1)return '';
    const promised=state.promises.lotte,used=state.prepared.includes('visit');
    const met=ui.city.visited.includes('lotte'),here=C.near(ui.city)?.id;
    const atPub=here==='pub';
    const toPub=cls=>`<button class="${cls}" data-action="city-travel" data-place="pub">${atPub?'进酒馆开门营业':'回酒馆开门'}</button>`;
    let title,line,main,aside='';
    if(promised){
      title='回酒馆，准备今晚开门';
      line='约定已记下：今晚给 Lotte 留一杯黑啤，开门会结束今天剩余的准备机会。';
      main=toPub('primary');
    }else if(used||state.actions<1){
      title='先回酒馆，或继续随便逛逛';
      line=used?'这件事今天已经办过；回酒馆开门是现在就能做的下一步。':'白天的准备机会用完了；漫游免费，回酒馆就能开门营业。';
      main=toPub('primary');
    }else if(!met){
      title='先去桥边听听 Lotte 的歌';
      line='她在酒馆旁的窄桥上排练；答应留一杯黑啤只需 1 次准备，不花钱。';
      main='<button class="primary" data-action="city-travel" data-place="lotte">沿运河走到桥边 · 漫游免费</button>';
      aside=toPub('secondary');
    }else{
      title='答应今晚给 Lotte 留一杯黑啤';
      line='只花 1 次准备，不花钱；晚上她来店里喝，乐队要等她真的到场。';
      main=here==='lotte'
        ?'<button class="primary" data-action="prepare" data-kind="visit">答应给 Lotte 留黑啤 · 1 次准备</button>'
        :'<button class="primary" data-action="city-travel" data-place="lotte">走回桥边找 Lotte · 漫游免费</button>';
      aside=toPub('secondary');
    }
    return `<div class="first-walk"><span class="board-eyebrow">第一天 · 可选推荐 / 只看当前这一步</span><h3>${title}</h3><p class="small-note">${line}</p>${main}${aside}</div>`;
  }
  function renderStreetBoard(headings){
    const late=state.phase==='summary';
    const near=nearVenue();
    let html=headings;
    if(!late&&state.day===1&&ui.city.visited.length===1&&!ui.hintDismissed){
      html+='<div class="street-hint"><strong>两分钟学会这条街</strong><p>WASD / 方向键移动，点击地名自动走，到门口按 <kbd>E</kbd> 进入。</p><button class="text-button" data-action="street-hint-close">知道了</button></div>';
    }
    if(ui.cityPath.length)html+=`<div class="city-route"><strong>沿街前往 ${esc(ui.cityTarget?cityPlace(ui.cityTarget)?.name:'所选落脚点')}</strong><button class="text-button" data-action="city-stop">停下来看看</button></div>`;
    if(!late&&gardenActive()&&!ui.cartFollowing&&Math.hypot(ui.city.x-(ui.flowerCart||C.FLOWER_CART).x,ui.city.y-(ui.flowerCart||C.FLOWER_CART).y)<20)html+='<p>搬花车准备回温室。</p><button class="secondary" data-action="garden-follow">跟上搬花车 · 可中途离开</button>';
    if(!late&&state.day===1)html+=firstWalkCard();
    html+=lotteMorningNote()+lotteMemoryCard()+tonightObligations();
    // The walk card owns the single primary CTA on the day-1 street board; the
    // generic nearest-place E action stays, styled as a secondary choice.
    html+=`<div class="city-nearby"><h3>${near?esc(near.name):'运河街道'}</h3><p>${near?esc((PLACE_COPY[near.id]?.quote||'花车沿街回温室。')):'河边有路，过河找桥。'}</p>${near?`<button class="${!late&&state.day===1?'secondary':'primary'}" data-action="city-enter">进去看看 · E</button>`:''}</div>`;
    html+=bouquetPanel(null);
    if(late){
      html+=expeditionInvitation()+sleepPanel();
    }else{
      const story=R.stories.current(state);
      html+='<p class="small-note">'+(story?'今晚与 '+esc(R.stories.CAST[story.id].name)+' 有约。':'想聊聊：酒馆找 Marta，咖啡馆找 Bram，花店找 Ada；可完全跳过，不影响开门。')+'</p>';
      html+='<button class="secondary city-overview-button" data-action="city-overview">打开全城地图 · 其余 5 个去处与景点手册</button>';
    }
    $board.innerHTML=html;
  }
  function renderTravelBoard(headings){
    const trip=ui.travel,leg=trip.legs[trip.index];
    $board.innerHTML=headings+'<h2>'+esc(leg?districtName(leg.from)+' → '+districtName(leg.to):'即将抵达')+'</h2><p>'+(trip.stage==='bank'?'沿本地道路走到 F3 岸边。':leg?.mode==='ferry'?'F3 正在渡河；读说明、暂停或离开页面时停止。':'沿已开放的街区连接完成一段虚构短途。')+'</p><p id="travel-progress" role="status">'+(ui.city.transit?Math.ceil(ui.city.transit.duration-ui.city.transit.elapsed)+' 秒':'准备出发')+'</p><button class="secondary" data-action="travel-cancel">取消旅程，返回出发处</button>';
  }
  function travelToDistrict(id){
    if(id===ui.city.districtId){useDistrictView();ui.cityMode='map';render();return;}
    const place=Object.values(C.PLACES).find(p=>p.districtId===id);
    if(place)travelTo(place.id);else{
      const marker=map.session.overview.markers.find(p=>p.districtId===id);if(marker)travelTo(null,marker);
    }
  }
  function renderCityBoard(headings){
    if(state.life.arrangement){$board.innerHTML=flowerPanel();return;}
    if(state.phase==='prep'&&ui.cityMode==='place'&&ui.cityPlace==='garden'){$board.innerHTML=headings+gardenPanel();return;}
    if(ui.travel){renderTravelBoard(headings);return;}
    if(ui.routePending){$board.innerHTML=headings+'<h2>正在寻找沿街路线…</h2><button class="secondary" data-action="city-stop">取消寻路</button>';return;}
    if(ui.cityMode==='map'&&ui.cityCamera==='street'){renderStreetBoard(headings);return;}
    const near=nearVenue(),used=state.prepared,blocked=state.actions<=0,late=state.phase==='summary';
    const budget=late?'':`<div class="action-budget"><span>白天还可以做 <b>${state.actions}</b> 件事 · 漫游免费</span></div>`;
    $board.innerHTML=headings+cityNotebook()+characterNotes()+(!late?contractPanel()+tonightObligations():'');
    if(!late&&state.day>1&&R.stories.morning(state).length)$board.innerHTML+='<div class="morning-post"><strong>门缝里的回话</strong><p>'+R.stories.morning(state).map(esc).join('</p><p>')+'</p></div>';
    if(!late&&state.day>1&&state.life.morning.length)$board.innerHTML+='<div class="morning-post"><strong>☀ 城市又亮了，旧事还在。</strong><p>'+state.life.morning.map(esc).join('</p><p>')+'</p></div>';
    $board.innerHTML+=lotteMorningNote()+lotteMemoryCard();
    if(ui.cityMode==='map'){
      const destination=ui.cityTarget&&cityPlace(ui.cityTarget);
      $board.innerHTML+=`<h2>${late?'明信片拍不到的时间。':'骑慢点。<br>这座城值得拐个弯。'}</h2>`+budget+
        `<p class="board-copy">${late?'白天的商店拉下卷帘，后门的故事刚开始。你可以继续逛，也可以带工具出门。':'逛街、骑车、进店。'+(ui.city.bike.pushing?'正推着车过桥，上岸后继续骑。':ui.city.bike.mounted?'骑着车，看到感兴趣的地方就停下来。':nearBike()?'自行车就在身边，按 B 带上它。':'自行车停在地图上，点「去取停好的车」就能找到。')}</p>`+
        (ui.cityPath.length?`<div class="city-route"><strong>↝ ${destination?esc(destination.name):'沿街走走'}</strong><p id="city-route-note">沿虚线前往</p><button class="text-button" data-action="city-stop">停下来看看</button></div>`:
        `<div class="city-nearby"><h3>${near?esc(near.name):'运河街道'}</h3><p>${near?esc((PLACE_COPY[near.id]?.quote||'花车沿街回温室。')):'河边有路，过河找桥。'}</p>${near?'<button class="primary" data-action="city-enter">进去看看 · E</button>':''}</div>`)+bouquetPanel(null)+expeditionInvitation();
      if(!late){const story=R.stories.current(state);$board.innerHTML+='<p class="small-note">'+(story?'今晚与 '+esc(R.stories.CAST[story.id].name)+' 有约。':'想聊聊：酒馆找 Marta，咖啡馆找 Bram，花店找 Ada；可完全跳过，不影响开门。')+'</p>';
        if(R.garden.context(state).known)$board.innerHTML+='<button class="secondary" data-action="city-travel" data-place="garden">沿记下的路线去温室侧门</button>';
        if(gardenActive()&&Math.hypot(ui.city.x-(ui.flowerCart||C.FLOWER_CART).x,ui.city.y-(ui.flowerCart||C.FLOWER_CART).y)<20&&!ui.cartFollowing)$board.innerHTML+='<p>一辆载着花架的小车正准备回温室。跟过去看看，也可以继续原来的事。</p><button class="secondary" data-action="garden-follow">跟上搬花车 · 可中途离开</button>';
      }
      if(late)$board.innerHTML+=sleepPanel();return;
    }
    const p=C.PLACES[ui.cityPlace],copy=PLACE_COPY[p.id];
    $board.innerHTML+=`<h2>${esc(p.name)}</h2><p class="board-copy">${esc(copy.detail)}</p>`+budget;
    if(late){
      const notes={flowers:state.backstage.discovered.includes('greenhouse')?'卷帘上夹着字条：“温室后门给认路的人留着。鞋上的泥别带进店。”':'橱窗已经暗了，后街温室仍有一盏灯。店主把下班叫作换个地方劳动。',lotte:'桥边只剩琴盒的印子。Lotte 回家了，人情等天亮再还。',coffee:'咖啡馆关门了。Bram 留下告示：今日售罄的是体力。',market:'前门锁了，货车却往后场走。游客地图把这边印成了空白。',lab:'实验室的灯还亮着。Chen 在研究如何让明天不来。',noord:'渡轮继续过河，码头上的人都知道自己要去哪里。至少看起来是。',pub:'你把营业牌翻过去。账单留下了，门外还有路。'};
      $board.innerHTML+='<p class="night-place-note">'+notes[p.id]+'</p>'+expeditionInvitation()+sleepPanel();
    }else if(p.id==='flowers'){
      $board.innerHTML+=`<p class="promise-note">${state.backstage.discovered.includes('greenhouse')?'店主看见你鞋上的泥：“你找到温室了。后门别上锁，有人还没回家。”':'店主指着收花车：“游客买春天，我们半夜搬春天。” 东北的温室会在夜里亮灯。'}</p><button class="primary" data-action="flower-start" ${blocked||state.cash<4||state.life.flowersDay===state.day||state.life.bouquet?'disabled':''}>${state.life.flowersDay===state.day?'今天已经包过一束':'坐下来，自己包一束花 · €4'}</button><p class="small-note">完成才花 1 次准备；选花途中可免费取消。</p>`;
      $board.innerHTML+=`<button class="secondary" data-action="garden-ask">${state.garden.introduced?'再看看 Ada 的温室介绍便签':'向 Ada 问温室的路 · 免费'}</button><button class="secondary" data-action="garden-follow">出去跟上搬花车 · 不接任务</button>${R.garden.context(state).known?'<button class="secondary" data-action="city-travel" data-place="garden">自己去温室侧门</button>':''}`;
    }else if(p.id==='pub'){
      $board.innerHTML+=Object.values(R.BEERS).map(b=>`<button class="upgrade-card" data-action="brew" data-beer="${b.id}" ${blocked||state.cash<b.cost?'disabled':''}><strong>酿一桶${esc(b.name)}</strong><small>€12 / 1 次准备 / 6 杯 · 把握三次火候</small></button>`).join('')+
        `<button class="primary" data-action="open">翻开营业牌，开始今晚营业 →</button><p class="small-note">${state.actions?'剩余准备机会会在开门时结束。':''} 打烊后可出门探险，也可提前收店。</p>`;
    }else if(p.id==='market'){
      $board.innerHTML+=marketPanel();
    }else{
      const cost=p.id==='lab'?6:0,labels={coffee:'帮 Bram 忙过午市 · +€18',lotte:'答应给 Lotte 留黑啤 · 1 次准备',noord:'借船下运河 · 30 秒',lab:'领取试验酒花 · €6'};
      $board.innerHTML+=`<button class="primary" data-action="prepare" data-kind="${p.kind}" ${blocked||used.includes(p.kind)||state.cash<cost?'disabled':''}>${used.includes(p.kind)?'今天已经办过了':labels[p.id]}</button><p class="small-note">1 次准备机会 · 每天一次</p>`;
      if(p.id==='lotte'&&state.life.gifts)$board.innerHTML+='<p class="promise-note">Lotte 把你送的花带回了排练室。好印象 '+state.friends.lotte+'。</p>';
    }
    if(!late)$board.innerHTML+=scoutPanel(p.id)+characterPanel(p.id);
    if(!late&&p.id==='flowers')$board.innerHTML+=journeyInvitation();
    const lastJourney=state.journeys.history.at(-1);
    if(!late&&lastJourney&&p.id==='flowers')$board.innerHTML+=`<p class="promise-note">店主翻到第 ${lastJourney.day} 天的委托单：“${lastJourney.outcome==='abandoned'||lastJourney.outcome==='returned'?'退回的花收好了。来不及就告诉我，下一次仍可以再安排。':lastJourney.outcome==='repurposed'?'Lotte 回话了：你们商量把花改成桌花，记在单子上了。':lastJourney.outcome==='redirected'?'Lotte 说你提前联系、在后台交接，下次我们也能这样安排。':lastJourney.quality<80?'收件人说你说明了包装受损的事，下次多拿一层软垫。':'收件人回过话，花送到了。谢谢你把车也带回来。'}”</p>`;
    if(!late&&lastJourney?.kind==='delivery'&&['delivered','late','honest','redirected','repurposed'].includes(lastJourney.outcome)&&p.id==='lotte')$board.innerHTML+='<p class="promise-note">Lotte：“'+(lastJourney.outcome==='repurposed'?'我们一起拆成的桌花还在排练室。':lastJourney.outcome==='redirected'?'上次你提前联系，我在后台收到了花。':'上次送来的花还在窗边。')+'今晚我的黑啤，我们另外约。”</p>';
    if(!late&&p.id==='pub'&&state.journeys.debt)$board.innerHTML+=`<p class="risk-note">票务待付 €${state.journeys.debt}，最终按净余额计算。</p><button class="secondary" data-action="journey-debt">支付待付款 · 不花行动</button>`;
    if(p.id==='market'&&state.backstage.discovered.includes('market-shortcut'))$board.innerHTML+='<p class="promise-note">卸货门上的告示改成了：请最后离开的非员工关灯。你开的捷径还在。</p>';
    $board.innerHTML+=bouquetPanel(p.id)+'<div class="board-bottom"><button class="text-button" data-action="city-map">← 出去逛逛 · M</button></div>';
  }
  async function localRoute(point,id,onArrival,radius=C.ARRIVAL_RADIUS){
    ui.routeController?.abort();const controller=new AbortController(),token=++ui.routeSequence,district=ui.city.districtId;
    ui.routeController=controller;ui.routePending=true;ui.cityPath=[];ui.cityTarget=id;ui.routeArrival=onArrival||null;ui.cityKeys.clear();ui.cityMode='map';useDistrictView();render();
    try{
      const path=await C.routeAsync(ui.city,point,{mode:ui.city.bike.mounted?'bike':'walk',signal:controller.signal});
      if(token!==ui.routeSequence||controller.signal.aborted||ui.city.districtId!==district||!available())return;
      ui.routePending=false;ui.cityPath=path;
      if(!path.length){
        if(Math.hypot(ui.city.x-point.x,ui.city.y-point.y)<=radius&&C.segmentWalkable(ui.city,point,'walk')){const done=ui.routeArrival;ui.routeArrival=null;if(done)done();else if(id)enterCityPlace(id);}
        else{ui.cityTarget=null;ui.routeArrival=null;notify('这边暂时走不到，换个落脚点。',true);if(ui.travel)cancelTravel();}
      }
      render();
    }catch(error){if(token!==ui.routeSequence||controller.signal.aborted)return;ui.routePending=false;ui.cityTarget=null;ui.routeArrival=null;notify('路线暂时不可用，请重新选择目的地。',true);if(ui.travel)cancelTravel();else render();}
  }
  function travelTo(id,point){
    if(!inCity()||!available()||ui.modal||state.life.arrangement||ui.travel)return;
    const place=id&&cityPlace(id);if(id&&!place||id==='garden'&&state.phase!=='prep')return;
    const snapped=point?.id&&point.districtId===ui.city.districtId?C.data.anchors[point.id]:null;
    const target=place||(snapped?{...point,...snapped}:point);if(!target)return;cancelRoutes();
    const district=target.districtId||ui.city.districtId;
    if(district!==ui.city.districtId){
      const legs=C.planTravel(ui.city.districtId,district);if(!legs.length){notify('这些街区之间没有已开放的路线。',true);return;}
      ui.travel={legs,index:0,target:id,point:place?null:{...target},stage:'confirm'};ui.cityMode='map';ui.cityCamera='city';
      const names=legs.map(l=>districtName(l.from)+' → '+districtName(l.to)+(l.mode==='ferry'?' · F3 渡轮':' · 街区短途')).join('</li><li>');
      modal('跨街区出行','沿已开放的路线出发',`<ol><li>${names}</li></ol><p>街区之间是短暂的虚构旅程。渡轮需要先走到岸边，确认登船。途中可取消并回到出发处。</p>`,[{label:'确认出发',run:confirmTravel},{label:'先留在这里',secondary:true,run:cancelTravel}],'travel');render();return;
    }
    localRoute(target,id);
    if(matchMedia('(max-width: 800px)').matches)$('pub-canvas').scrollIntoView({block:'start',behavior:'auto'});
  }
  function districtName(id){return map.session.manifest.districts.find(d=>d.id===id)?.name||id;}
  function confirmTravel(){
    if(!ui.travel||ui.travel.stage!=='confirm'||!available())return;
    map.travelDeparture=JSON.parse(JSON.stringify(ui.city));save();nextLeg();
  }
  function nextLeg(){
    const trip=ui.travel;if(!trip)return;cancelRoutes();
    const leg=trip.legs[trip.index];
    if(!leg){
      const target=trip.target,point=trip.point;ui.travel=null;map.travelDeparture=null;save();
      useDistrictView();travelTo(target,point);return;
    }
    useDistrictView();ui.cityMode='map';
    if(leg.mode==='ferry'){
      trip.stage='bank';const bank=C.data.anchors[leg.from==='station'?'ferrySouth':'ferryNorth'];
      localRoute(bank,null,()=>{
        if(ui.travel!==trip)return;trip.stage='boarding';save();
        modal('F3 / 已到岸边','现在推车登船？','<p>渡轮会把你送到对岸。读说明、暂停或离开页面时，船都会停下。</p>',[{label:'确认登船',run:boardTravel},{label:'取消旅程',secondary:true,run:cancelTravel}],'boarding');
      },.05);
    }else{trip.stage='moving';ui.city=C.beginTransfer(ui.city,leg.to);save();render();}
  }
  function boardTravel(){
    const trip=ui.travel;if(!trip||trip.stage!=='boarding'||!available())return;
    try{ui.city=C.beginTransfer(ui.city,trip.legs[trip.index].to);trip.stage='moving';save();render();}
    catch(error){notify('请先沿路线走到渡轮岸边。',true);cancelTravel();}
  }
  function finishLeg(){
    const trip=ui.travel;if(!trip||trip.stage!=='moving')return;trip.stage='loading';
    mapOperation(async(signal,current)=>{
      await loadDistrict(ui.city.transit.to,signal);if(!current()||ui.travel!==trip)return;
      ui.city=C.completeTransfer(ui.city);trip.index++;trip.stage='arrived';save();
    });
  }
  function cancelTravel(){
    if(ui.modal&&['travel','boarding'].includes(ui.modal.kind))closeModal();
    const departure=map.travelDeparture;ui.travel=null;cancelRoutes();useDistrictView();
    map.controller?.abort();map.sequence++;
    if(!departure){map.loading=false;map.error=null;render();return;}
    mapOperation(async(signal,current)=>{
      await loadDistrict(C.requiredDistrict(departure),signal);if(!current())return;
      ui.city=C.restore(departure);ui.cityMode='map';useDistrictView();map.travelDeparture=null;save();
    });
  }
  async function followCart(){
    if(state.phase!=='prep'||!gardenActive()||ui.modal||ui.travel)return;
    cancelRoutes();const cart=C.FLOWER_CART;
    ui.flowerCart={map:ui.city.map,districtId:'depijp',x:cart.x,y:cart.y,visited:[],bike:{districtId:'depijp',x:cart.x,y:cart.y,mounted:false}};
    const controller=new AbortController(),token=++ui.cartSequence;ui.cartController=controller;ui.cartRoutePending=true;ui.cartFollowing=true;
    localRoute(C.GARDEN,'garden');
    try{const path=await C.routeAsync(ui.flowerCart,C.GARDEN,{signal:controller.signal,mode:'walk'});
      if(token!==ui.cartSequence||controller.signal.aborted||!gardenActive())return;
      ui.cartPath=path;ui.cartRoutePending=false;render();
    }catch(error){if(token!==ui.cartSequence||controller.signal.aborted)return;ui.cartFollowing=false;ui.cartRoutePending=false;notify('搬花车暂时无法出发，仍可自己去温室。',true);render();}
  }
  function enterCityPlace(id){
    if(!inCity()||!available()||ui.modal||state.life.arrangement||ui.travel)return;
    const place=id?cityPlace(id):nearVenue();
    if(place?.id==='garden'&&state.phase!=='prep'){notify('温室日间侧门白天开放。');return;}
    if(!place||place.id==='garden'&&!gardenActive()||place.districtId!==ui.city.districtId||Math.hypot(ui.city.x-place.x,ui.city.y-place.y)>C.ARRIVAL_RADIUS||!C.segmentWalkable(ui.city,place,'walk')){notify('再靠近一点，就能进去了。');return;}
    const source=ui.cartFollowing?'cart':undefined;cancelRoutes();ui.city=C.parkBike(ui.city);ui.cityPlace=place.id;ui.cityMode='place';setPanel(true);
    if(place.id==='garden')dispatch({type:'gardenVisit',position:{map:ui.city.map,districtId:ui.city.districtId,x:ui.city.x,y:ui.city.y},source});
    else if(!ui.city.visited.includes(place.id))ui.city.visited.push(place.id);
    save();render();
    if(matchMedia('(max-width: 800px)').matches)$('action-content').scrollIntoView({block:'start',behavior:'auto'});
  }
  function stepCity(seconds){
    if(state.life.arrangement)return;
    if(ui.travel?.stage==='moving'){
      const result=C.advanceTransfer(ui.city,seconds);ui.city=result.position;
      const status=$('travel-progress');if(status)status.textContent=Math.ceil(ui.city.transit.duration-ui.city.transit.elapsed)+' 秒';
      if(result.ready)finishLeg();return;
    }
    if(!ui.cityKeys.size&&!ui.cityPath.length)return;
    const wasNearBike=nearBike(),wasNearGarden=gardenActive()&&Math.hypot(ui.city.x-C.GARDEN.x,ui.city.y-C.GARDEN.y)<=C.ARRIVAL_RADIUS;let position=ui.city,arrived=false;
    if(ui.cartFollowing&&ui.flowerCart){const r=C.moveAlong(ui.flowerCart,ui.cartPath,seconds);ui.flowerCart=r.position;ui.cartPath=r.path;}
    if(ui.cityKeys.size){const held=ui.cityKeys;position=C.move(ui.city,Number(held.has('d')||held.has('arrowright'))-Number(held.has('a')||held.has('arrowleft')),Number(held.has('s')||held.has('arrowdown'))-Number(held.has('w')||held.has('arrowup')),seconds);}
    else{const followSeconds=ui.cartFollowing&&ui.cartPath.length&&Math.hypot(ui.city.x-ui.flowerCart.x,ui.city.y-ui.flowerCart.y)<3?0:seconds;const result=C.moveAlong(ui.city,ui.cityPath,followSeconds);position=result.position;ui.cityPath=result.path;arrived=result.arrived;}
    const wasPushing=Boolean(ui.city.bike.pushing);ui.city=position;
    if(wasPushing!==Boolean(ui.city.bike.pushing)){notify(ui.city.bike.pushing?'这段路需要推车，宽路上继续骑。':'已经过桥，继续骑行。');save();renderCityToolbar();}
    const near=nearVenue(),nextNear=near?.id||null;
    if(!ui.travel&&state.phase==='prep'&&!wasNearGarden&&gardenActive()&&Math.hypot(ui.city.x-C.GARDEN.x,ui.city.y-C.GARDEN.y)<=C.ARRIVAL_RADIUS){enterCityPlace('garden');return;}
    if(near&&near.id!=='garden'&&!ui.city.visited.includes(near.id)){ui.city.visited.push(near.id);save();}
    if(arrived){const target=ui.cityTarget,done=ui.routeArrival;ui.cityTarget=null;ui.routeArrival=null;if(done){done();return;}if(target){enterCityPlace(target);return;}save();render();}
    else if(nextNear!==ui.cityNear||wasNearBike!==nearBike()){ui.cityNear=nextNear;renderCityToolbar();if(!ui.cityPath.length)renderCityBoard('<p class="board-eyebrow">TWEEDE KANS / CITY</p>');}
  }
  function selectedCustomer(){const waiting=R.customers(state);return waiting.find(c=>c.id===ui.selected)||waiting[0]||null;}
  function selectedPour(){return state.night?.pours.find(p=>p.customerId===ui.selected)||null;}
  function pourCue(order,pour){
    const progress=R.pourProgress(state,pour),window=R.pourWindow(state,order);
    return progress>=window.perfectMin&&progress<=window.perfectMax?'perfect':progress>window.max?'over':progress<window.min?'under':'ok';
  }
  function serveLabel(order,pour){
    const cue=pourCue(order,pour);
    return cue==='perfect'?'漂亮！现在收杯 · Space':cue==='over'?'快满了，收杯！ · Space':cue==='under'?'再倒一点 · Space':`收杯，端给 ${order.name} · Space`;
  }
  function beerDot(id){return `<i class="beer-dot" style="background:${R.BEERS[id].color}"></i>`;}
  function topCopy(){
    if(state.phase==='journey')return ['DAY '+state.day+' · 一趟有约定的出门','把人、车和故事带回来。'];
    if(state.phase==='explore')return [`NIGHT ${state.day} · 城市背面 / ${Backstage.KITS[state.backstage.run.kit].name}`,'门面之后，另有生活。'];
    if(state.phase==='welcome')return ['AMSTERDAM · 房东还没来封门','再撑三个晚上。'];
    if(state.phase==='ending')return ['TWEEDE KANS · 三天之后',state.result?.won?'恭喜，还能继续交租。':'店倒了，房租没倒。'];
    if(state.phase==='forage')return ['DAY '+state.day+' · 北岸运河 / 限时 30 秒','在水里，找点利润。'];
    if(inCity())return [`${state.phase==='summary'?'NIGHT':'DAY'} ${state.day} / 3 · ${ui.cityMode==='map'?(state.phase==='summary'?'深夜 / 城市漫游':'白天 / 城市漫游'):cityPlace(ui.cityPlace).district}`,ui.cityMode==='map'?(state.phase==='summary'?'游客睡了，街道还醒着。':'今天，去哪儿找生意？'):cityPlace(ui.cityPlace).name];

    return [`DAY ${state.day} / 3 · ${state.phase==='night'?'营业中':'白天的准备'}`,DAYS[state.day-1]];
  }
  function render(){
    document.body.classList.toggle('is-city-map',cityMapVisible());
    document.body.classList.toggle('is-city',inCity());
    if(!available()){mapPanel();return;}
    document.body.classList.toggle('is-journey',state.phase==='journey');
    document.body.classList.toggle('is-expedition',state.phase==='explore');document.body.classList.toggle('is-auto-expedition',state.phase==='explore'&&Boolean(state.backstage.run.auto?.enabled));$('backstage-controls').hidden=state.phase!=='explore';
    const oldFocus=document.activeElement?.dataset?.focus;
    const [kicker,title]=topCopy();$('chapter-kicker').textContent=kicker;$('chapter-title').textContent=title;
    $('pub-canvas').setAttribute('aria-label',cityMapVisible()?'阿姆斯特丹七地点城市地图，点击地点规划步行路线；WASD 移动，桥和渡轮可过河':state.phase==='forage'?'北岸运河三航道打捞场景，小船和漂浮物随行动变化；右侧有完整文字信息和操作按钮':'运河边的 Tweede Kans 酒吧，酒瓶随库存变化，顾客和升级出现在柜台前');
    $('pub-canvas').style.cursor=inCity()&&ui.cityMode==='map'?'crosshair':'default';
    $('cash').textContent=money(state.cash);
    $('blond-stock').innerHTML=R.stock(state,'blond')+' <small>杯</small>';$('stout-stock').innerHTML=R.stock(state,'stout')+' <small>杯</small>';
    $('day-track').innerHTML=DAYS.map((name,i)=>`<div class="day-step ${state.day===i+1?'current':state.day>i+1?'complete':''}"><span class="day-number">${state.day>i+1?'✓':i+1}</span><span>${name}</span></div>`).join('');
    $('sound-button').textContent=ui.sound?'♪':'♩';$('sound-button').setAttribute('aria-label',ui.sound?'关闭声音':'开启声音');
    $('equipment').innerHTML=state.upgrades.map(id=>`<span>${esc(R.UPGRADES[id].name)}</span>`).join('')+(state.music?'<span>♫ 乐队今晚到场</span>':'');
    $('room-time').textContent=state.phase==='summary'?'AFTER HOURS · 游客睡了，街道还醒着':state.phase==='night'?'OPEN · '+DAYS[state.day-1]:state.phase==='forage'?'NOORD · 城市把利润扔进了水里':state.phase==='brew'?'BREWING · 比创业鸡汤有营养':state.phase==='prep'?(ui.cityMode==='map'?'AMSTERDAM · 白天属于你，晚上属于账单':cityPlace(ui.cityPlace).district+' · '+cityPlace(ui.cityPlace).name):'TWEEDE KANS · 运河边';
    $('room-caption').textContent=state.phase==='summary'?'前门打烊，后门开场。':state.phase==='prep'?(ui.cityMode==='map'?'过桥别走水里。房东不报销打捞自己。':PLACE_COPY[ui.cityPlace].quote):state.phase==='forage'?'环保与盈利偶尔顺路。单车除外。':['summary','ending'].includes(state.phase)&&state.reports[state.reports.length-1]?.promiseBroken?'没有罚单的人情债，也会被记住。':state.music?'至少今晚，音乐比催租声大。':state.promises.lotte?'给 Lotte 留一杯黑啤。信誉比许可证便宜。':state.day===3?'今晚的目标：灯亮着，门没被封。':'这家店，还没倒。';
    renderQueue();renderBoard();renderPours();renderStory();renderCityToolbar();
    if(state.phase==='ending')$board.innerHTML+=`<div class="receipt"><div><span>票务待付</span><strong>€${state.journeys.debt}</strong></div><div><span>最终净余额</span><strong>€${state.cash-state.journeys.debt}</strong></div></div>`+journeyHistory()+characterNotes()+lotteMemoryCard();
    if(state.phase==='journey'){$('pub-canvas').setAttribute('aria-label','城市出行：骑车选路、保护花束、街头冲突与列车旅程。下方有状态和方向按钮，右侧提供完整选项。');$('queue-title').textContent='这一趟的状态与操作';journey.render();$('room-time').textContent='城市出行 · 委托内计时';$('room-caption').textContent='一辆车，一束花，一个约定。';}
    if(state.phase==='explore'){$('pub-canvas').setAttribute('aria-label','城市背面：连续工具探险。WASD 移动，J 钩拉，F 泡沫，N 空瓶引声，R 拖动空桶，Space 闪避，E 互动，M 地图。');$('queue-title').textContent='西北：Noor · 东侧：夜店 · 东北：温室';backstage.signature='';backstage.render();}
    const log=(state.log||[]).slice(0,3);
    $('journal-entries').innerHTML=log.length?log.map(line=>`<li>${esc(line)}</li>`).join(''):'<li>房东说钥匙免费，保管钥匙的杯垫另算。</li><li>三天后开业。许可证需要营业流水，营业需要许可证。</li><li>街坊只想喝杯好酒。他们的要求居然最合理。</li>';
    $('control-hint').textContent=state.phase==='journey'?'WASD 移动 · B 骑车 · E 取放／帮助 · J 格挡 · Space 闪避 · P 暂停':inCity()?'WASD 移动 · 点击地点自动寻路 · B 骑车 · E 进入 · M 地图 · P 暂停':state.phase==='forage'?'A / D 换航道 · Space 打捞 · P 暂停':state.phase==='brew'?'Space 确认工艺 · P 暂停 · H 帮助':state.phase==='night'?'1 / 2 / 3 选客 · E 倒酒 · Space 收杯 · P 暂停':'鼠标或键盘操作 · H 帮助 · P 暂停';
    if(state.phase==='explore')$('control-hint').textContent=state.backstage.run.auto?.enabled?'点击选项 / 数字键做选择 · M 地图 · P 暂停 · H 帮助':'WASD 移动 · J 钩拉 · F 泡沫 · '+(state.backstage.run.street&&state.backstage.run.street.situation!=='legacy'?'N 引声 · R 拖桶 · ':'')+'Space 闪避 · E 互动 · M 地图 · P 暂停';
    const hints=$('key-hints');if(hints)hints.textContent=state.phase==='journey'?'WASD 移动 · B 载具 · E 取放 · P 暂停 · O 面板':state.phase==='explore'?'WASD 移动 · J 钩 · F 泡沫 · Space 闪避 · E 互动 · O 面板':state.phase==='brew'?'Space 确认火候 · P 暂停 · O 面板':state.phase==='forage'?'A/D 换航道 · Space 打捞 · P 暂停 · O 面板':state.phase==='night'?'1/2/3 选客 · E 倒酒 · Space 收杯 · P 暂停 · O 面板':inCity()?'WASD/方向键 移动 · E 进入 · B 骑车 · M 地图 · P 暂停 · O 面板':'O 面板 · P 暂停 · H 帮助';
    setPanel(ui.panelOpen);
    ui.signature=signature();updateMeters();drawScene(performance.now());
    if(oldFocus){const next=document.querySelector(`[data-focus="${CSS.escape(oldFocus)}"]`);if(next&&!next.disabled)next.focus({preventScroll:true});}
  }
  function serviceLabel(order){return order.service==='quick'?'赶时间':order.service==='full'?'想满些':'';}
  function guestNote(order){
    if(state.night.pours.some(p=>p.customerId===order.id))return '正在为这位客人倒酒';
    if(order.person==='lotte'&&state.promises.lotte)return '你答应为她留一杯黑啤';
    if(order.person==='lotte'&&state.life.giftDays?.includes(state.day))return '她提了提你今天送的花';
    if(order.person==='bram'&&state.friends.bram>0)return state.prepared.includes('coffee')?'午市熟人 · 多等 10 秒':'Bram 记得你的帮工 · 多等 10 秒';
    if(order.service==='quick')return '赶时间 · 到浅绿区就收';
    if(order.service==='full')return '想满些 · 稍晚收杯';
    return '还可以等 ';
  }
  function renderQueue(){
    const waiting=R.customers(state);
    const current=selectedCustomer();ui.selected=current?.id||null;
    $('queue-title').textContent=state.phase==='night'?'柜台前 · 选一位先服务':'这条街上的熟面孔';
    if(inCity()){
      $('queue-title').textContent=ui.cityMode==='map'&&ui.cityCamera==='street'?'家门口这条街 · 点击自动走过去':'城市去处 · 点击规划路线';
      $('queue').classList.add('city-destinations');
      const destinationButton=p=>`<button class="destination ${ui.cityTarget===p.id||ui.cityMode==='place'&&ui.cityPlace===p.id?'selected':''}" data-action="city-travel" data-place="${p.id}" data-focus="city-${p.id}" aria-label="前往${esc(p.name)}"><span>${p.icon}</span><strong>${esc(p.name)}<small>${esc(p.district)} · ${PLACE_COPY[p.id].brief}</small></strong><i>${ui.city.visited.includes(p.id)?'✓':'·'}</i></button>`;
      if(ui.cityMode==='map'&&ui.cityCamera==='street'){
        $('queue').innerHTML=Object.values(C.PLACES).filter(p=>p.districtId===ui.city.districtId).map(destinationButton).join('')+
          `<button class="destination city-overview-destination" data-action="city-overview"><span>🗺</span><strong>全城地图<small>Bram 咖啡馆 · 市场 · 花店 · Chen 实验室 · 北岸渡轮，共 5 个去处</small></strong><i>→</i></button>`;
        return;
      }
      $('queue').innerHTML=Object.values(C.PLACES).map(destinationButton).join('')+map.session.manifest.districts.map(d=>`<button class="destination" data-action="city-district" data-district="${d.id}">${esc(d.name)} · 街区</button>`).join('');
      return;
    }
    $('queue').classList.remove('city-destinations');
    if(state.phase==='night'){
      if(!waiting.length){
        const next=state.night.orders.filter(o=>o.status==='future').sort((a,b)=>a.arrival-b.arrival)[0];
        $('queue').innerHTML=`<div class="guest-empty"><strong>片刻安静。</strong><span>${next?'下一位客人正在路上。可以查看库存，准备接单。':'最后一杯已经送出。'}</span></div>`;
      }else $('queue').innerHTML=waiting.map((o,i)=>{const label=serviceLabel(o);return `<button class="guest-card ${o.id===ui.selected?'selected':''}" data-action="select" data-id="${esc(o.id)}" data-focus="guest-${esc(o.id)}" aria-label="服务 ${esc(o.name)}${label?'，'+label:''}，想喝${esc(R.BEERS[o.beer].name)}，预算${money(o.budget)}" aria-pressed="${o.id===ui.selected}"><div class="guest-header"><span class="avatar">${PORTRAITS[o.person]||'🧑🏻'}</span><span><strong>${esc(o.name)}</strong><small>${i+1} 号位 · 预算 ${money(o.budget)}${label?' · '+label:''}</small></span></div><div class="guest-order">${beerDot(o.beer)}${esc(R.BEERS[o.beer].short||R.BEERS[o.beer].name)}${label?' · '+label:''}</div><div class="patience" data-patience="${esc(o.id)}"><i></i></div><div class="guest-note">${guestNote(o)}<span data-patience-text="${esc(o.id)}"></span></div></button>`;}).join('');
    }else $('queue').innerHTML=['marta','bram','lotte'].map(id=>`<div class="guest-card"><div class="guest-header"><span class="avatar">${PORTRAITS[id]}</span><span><strong>${esc(R.PEOPLE[id].name)}</strong><small>${esc(R.PEOPLE[id].role)}</small></span></div><div class="guest-order">${friendStatus(id)}</div></div>`).join('');
  }
  function friendStatus(id){
    const thread=state.stories.threads.find(t=>t.id===id);
    if(thread){if(thread.status==='resolved')return '记得那晚：'+R.stories.CAST[id].choices.find(c=>c.id===thread.choice).label;if(thread.status==='missed')return '那次约好的回话没有等到';if(thread.status==='declined')return '你说明了这次不接邀请';return '白天说好，今晚再聊';}
    if(id==='lotte'&&['summary','ending'].includes(state.phase)){const report=state.reports[state.reports.length-1];if(report?.promiseKept)return '你留了酒，她记住了';if(report?.promiseBroken)return '那杯没等到的黑啤，她记得';}
    if(id==='lotte'&&state.promises.lotte)return '约好了，今晚喝黑啤';
    if(id==='lotte'&&state.music)return '她把乐队带来了';
    if(state.friends[id]>0)return '开始记得你 · '+state.friends[id]+' 次好印象';
    return {marta:'愿意尝尝你的手艺',bram:'咖啡店里正忙着',lotte:'想念窗边的老位子'}[id];
  }
  function renderStory(){
    let person='lotte',text='这条运河连倒影都在涨房租。给我留杯黑的。';
    if(state.phase==='night'){const reaction=liveReactions().slice(-1)[0],guest=selectedCustomer();if(reaction){person=reaction.name;text=reaction.text;}else if(guest){person=guest.person||guest.name;text=guest.quote;}}
    else if(state.music){person='lotte';text='你记得给我留的那杯酒。我也记得帮你叫上他们。';}
    else if(state.hops){person='bram';text='酒花留给下一桶。它们的香气不需要写申请。';}
    else if(state.friends.marta>0){person='marta';text='不错。今天带来的投诉信，可以改成情书草稿。';}
    $('story-line').innerHTML=`<span class="quote-mark">“</span><p>${esc(text)}</p><span class="story-author">— ${esc(R.PEOPLE[person]?.name||person)}</span>`;
  }
  function renderBoard(){
    if(state.phase==='journey'){journey.render();return;}
    if(state.phase==='explore'){backstage.signature='';backstage.render();return;}
    const headings=`<p class="board-eyebrow">TWEEDE KANS / ${state.phase==='night'?'SERVICE':'REOPENING'}</p>`;
    if(state.phase==='welcome'){
      $board.innerHTML=headings+'<h2>啤酒要新鲜。<br>账单也是。</h2><p class="board-copy">接手运河边一家快倒闭的酒吧。房东要现金，街坊只想喝杯像样的酒。<br>你有三天，证明它值得继续交租。</p>'+
        '<div class="welcome-rhythm"><span>白天 · 上街找生意</span><span>晚上 · 开门卖酒</span><span>打烊后 · 城市背面</span></div>'+
        '<button class="primary" data-action="start" data-focus="start">开始第一天 · 从家门口的街出发 →</button>'+
        `<details class="start-seed"><summary>调整这三天的顾客安排（可选）</summary><label>种子编号 <input id="seed-input" type="number" min="1" max="2147483647" step="1" value="${state.seed}" aria-label="顾客安排种子"></label></details>`+
        '<div class="goal-strip"><span>三天完整试玩</span><span><kbd>P</kbd> 随时暂停 · 自动存档</span></div>';
      return;
    }
    if(inCity()){renderCityBoard(headings);return;}
    if(state.phase==='brew'){
      const b=R.BEERS[state.brew.beer],hits=state.brew.hits;
      $board.innerHTML=headings+`<h2>这一桶，${esc(b.name)}。</h2><p class="board-copy">三段工艺，浅绿区域最理想。<br>按 <b>Space</b> 或按钮确认；失手也会得到一批酒。</p><div class="brew-stages">${['糖化','煮沸','发酵'].map((name,i)=>`<span class="brew-stage ${i===hits.length?'current':i<hits.length?'done':''}">${i<hits.length?'✓ ':''}${name}</span>`).join('')}</div><div class="brew-vessel"><img src="assets/img/gen/brew.jpg" alt="冒着蒸汽的铜制酿酒锅"></div><div class="score-chips">${hits.map(n=>`<span>${n>.85?'完美':n>.45?'稳稳完成':'下段再来'}</span>`).join('')}</div>${timingTrack('brew-meter')}<div class="timing-labels"><span>太早</span><span>恰到好处</span><span>过火</span></div><button class="primary" data-action="brew-hit" data-focus="brew-hit">确认${['糖化','煮沸','发酵'][hits.length]} · Space</button><p class="small-note">每段最多 6 秒；超过时机会自动进入下一段。<br>已花费 €12 和 1 次行动，完成后入库 6 杯。</p><button class="text-button" data-action="cancel-brew">放弃这批酒</button>`;
      return;
    }
    if(state.phase==='forage'){
      const f=state.forage;
      $board.innerHTML=headings+'<h2>循环经济，<br>从捡别人不要的开始。</h2><p class="board-copy">用 A / D 换航道，漂浮物进入浅绿区域时按 Space 打捞。带回 3 份收获，或 30 秒后靠岸。</p>'+
        `<div class="haul-strip"><strong>收获 ${f.haul} / 3</strong><span>酒花 ${state.hops} 份</span></div><div class="forage-legend"><span>✿ 酒花 · 下一批品质 +1</span><span>▥ 密封瓶 · 库存 +2 杯</span><span>♧ 单车 · 清运费 −€2</span></div><div class="lane-track">${[0,1,2].map(i=>`<span class="${f.lane===i?'current':''}">${['左','中','右'][i]}航道 ${f.lane===i?'▲':''}</span>`).join('')}</div><div class="forage-items">${f.items.filter(i=>i.status==='floating').map(i=>`<div><span>${['左','中','右'][i.lane]} · ${({hops:'✿ 酒花',bottle:'▥ 密封瓶',junk:'♧ 单车'})[i.kind]}</span>${timingTrack('flotsam-'+i.id)}</div>`).join('')||'<p class="small-note">上游的“商机”正在漂来。</p>'}</div><div class="forage-controls"><button class="secondary" data-action="forage-move" data-direction="-1" aria-label="向左换航道" ${f.lane===0?'disabled':''}>← A</button><button class="primary" data-action="forage-catch" data-focus="forage-catch">打捞 · Space</button><button class="secondary" data-action="forage-move" data-direction="1" aria-label="向右换航道" ${f.lane===2?'disabled':''}>D →</button></div><p class="small-note">躲过单车不用付费。城市的环保工作，也可以留给城市。</p><button class="text-button" data-action="dock">带着已有收获靠岸 →</button>`;
      return;
    }
    if(state.phase==='night'){renderService(headings);return;}
    const won=state.result?.won;
    $board.innerHTML=headings+`<h2>${esc(state.result?.title||(won?'招牌重新亮了。':'下一次机会，还在。'))}</h2><p class="board-copy">${esc(state.result?.description||'你让这家店重新有了声音。')}</p><div class="result-badge">${won?'OPEN':'AGAIN'}</div><div class="receipt"><div><span>留下的现金</span><strong>${money(state.cash)} / €100</strong></div><div><span>满意的客人</span><strong>${state.totalSatisfied} / 12</strong></div><div><span>亲手送出的酒</span><strong>${state.totalServed} 杯</strong></div></div><div class="friend-memories">${['lotte','bram','marta'].map(id=>`<div class="friend-memory"><strong>${esc(R.PEOPLE[id].name)}</strong>${friendStatus(id)}</div>`).join('')}</div><button class="primary" data-action="replay" data-focus="replay">这次换一种安排，再试一次 →</button><button class="text-button" data-action="new-seed">换一组客人，重新开店</button><p class="small-note">${won?'这次，你给这家店留下了一个明天。':'试着多留库存、先照顾快等不及的人。每次重来都从同样的资源开始。'}</p>`;
  }
  function timingTrack(id,window){return `<div class="timing-track" id="${id}">${window?`<i class="sweet-zone" style="left:${window.min*100}%;width:${(window.max-window.min)*100}%"></i><i class="perfect-zone" style="left:${window.perfectMin*100}%;width:${(window.perfectMax-window.perfectMin)*100}%"></i>`:'<i class="sweet-zone"></i><i class="perfect-zone"></i>'}<i class="needle"></i></div>`;}
  function receipt(r){return `<div class="receipt"><div><span>今晚营业额</span><strong>+${money(r.earned)}</strong></div><div><span>送出的酒 / 满意顾客</span><strong>${r.served} / ${r.satisfied}</strong></div><div><span>错过的顾客</span><strong>${r.lost}</strong></div><div><span>今夜租金</span><strong>−${money(r.rent)}</strong></div><div class="receipt-total"><span>手头留下</span><strong>${money(r.cash)}</strong></div></div>`;}
  function renderService(headings){
    const guest=selectedCustomer();
    if(!guest){$board.innerHTML=headings+firstGuestCue()+'<h2>把杯子擦亮，<br>等等下一位。</h2><p class="board-copy">客人们正在穿过运河上的桥。<br>先看看还剩多少酒，今晚的承诺有没有留够。</p>'+nightPlan()+closeButton();return;}
    if(!R.BEERS[ui.beer])ui.beer=guest.beer;
    const contract=R.trade.forGuest(state,guest.id),batch=selectedBatch(guest);
    const terms=contract&&R.trade.terms(state,contract);
    const beer=R.BEERS[ui.beer],price=terms?terms.price:beer.price+(ui.premium?4:0),pour=selectedPour(),label=serviceLabel(guest);
    const minQuality=terms?terms.quality:state.day>=state.trade.rulesFromDay&&ui.premium?2:1;
    const blocked=!batch||batch.quality<minQuality||contract&&ui.beer!=='stout';
    const full=state.night.pours.length>=(state.upgrades.includes('doubleTap')?2:1);
    if(pour){
      $board.innerHTML=headings+`<div class="order-title"><h2>${esc(guest.name)}</h2><span class="order-budget">${label?esc(label)+' · ':''}正在为这位客人倒酒</span></div><p class="order-quote">“${esc(guest.quote)}”</p><p class="service-note">${beerDot(pour.beer)}${esc(R.BEERS[pour.beer].name)} · 报价 ${money(pour.price)}<br>${pour.aged?'陈酿 · 满意后额外 €2':'品质 '+pour.quality+'/3'} · 这一杯已从库存扣除</p>${timingTrack('service-pour',R.pourWindow(state,guest))}<div class="timing-labels"><span>太少</span><span>恰到好处</span><span>满出来了</span></div><button class="primary" data-action="serve" data-id="${esc(guest.id)}" data-focus="serve-${esc(guest.id)}">${esc(serveLabel(guest,pour))}</button><p class="small-note">${label==='赶时间'?'这位客人赶时间：浅绿区更早，指针到 22–60% 就收杯。':label==='想满些'?'这位客人想满些：窗口更晚，指针到 76–98% 再收杯。':'浅绿色区域最理想。按 P 可随时暂停。'}</p>`+
        state.night.pours.filter(p=>p.customerId!==guest.id).map(p=>{const other=state.night.orders.find(o=>o.id===p.customerId);return `<button class="secondary" data-action="select" data-id="${esc(p.customerId)}">另一杯正在倒：${esc(other.name)} →</button>`;}).join('')+
        `<button class="text-button" data-action="water" data-id="${esc(guest.id)}">这杯不卖了，送水善后</button>`+nightPlan()+closeButton();
      return;
    }
    $board.innerHTML=headings+firstGuestCue()+`<div class="order-title"><h2>${esc(guest.name)}</h2><span class="order-budget">${label?esc(label)+' · ':''}预算 ${money(guest.budget)}</span></div><p class="order-quote">“${esc(guest.quote)}”</p>${label?`<p class="small-note">${label==='赶时间'?'这位客人赶时间：浅绿区更早，指针到 22–60% 就收杯。':'这位客人想满些：窗口更晚，指针到 76–98% 再收杯。'}</p>`:''}<label class="field-label">想喝 ${esc(R.BEERS[guest.beer].name)} · 先选一杯</label><div class="beer-options">${Object.values(R.BEERS).map(b=>`<button class="beer-option ${ui.beer===b.id?'selected':''}" data-action="beer" data-beer="${b.id}" data-focus="beer-${b.id}" aria-pressed="${ui.beer===b.id}">${beerDot(b.id)}${esc(b.name)}<small>库存 ${R.stock(state,b.id)} 杯 · ${money(b.price)} 起</small></button>`).join('')}</div>`+
      '<label class="field-label">选择实际使用的批次（预留酒不卖给散客）</label><div class="price-options">'+state.batches.filter(b=>b.beer===ui.beer&&b.cups>0).map(b=>`<button class="price-option ${batch?.id===b.id?'selected':''}" data-action="batch" data-batch="${esc(b.id)}" aria-pressed="${batch?.id===b.id}" ${R.trade.available(state,b,guest.id)<=0?'disabled':''}>第 ${b.madeDay} 天 · 品质 ${b.quality}/3${b.aged?' · 陈酿':''}<small>可用 ${R.trade.available(state,b,guest.id)} 杯</small></button>`).join('')+'</div>'+
      (terms?`<p class="promise-note">${terms.label}固定 €${terms.price} · 品质至少 ${terms.quality} 的黑啤。可在下方协商取消。</p>`:`<label class="field-label">这一杯的报价</label><div class="price-options"><button class="price-option ${!ui.premium?'selected':''}" data-action="price" data-premium="false">街坊价 ${money(beer.price)}</button><button class="price-option ${ui.premium?'selected':''} ${beer.price+4>guest.budget?'over':''}" data-action="price" data-premium="true">品质加价 ${money(beer.price+4)}</button></div>`)+
      (state.day>=state.trade.rulesFromDay?'<p class="small-note">加价需品质至少 2；品质 1 仍可按街坊价出售，预算始终明示。</p>':'<p class="small-note">正在继续旧版营业，本晚保留旧报价规则；下次营业启用品质加价。</p>')+
      (price>guest.budget&&!pour?'<p class="risk-note">这个报价超过预算，客人会拒绝付款。</p>':'')+
      (ui.beer!==guest.beer&&!pour?'<p class="risk-note">这款酒不合客人的口味，会影响满意度。</p>':'')+
      (guest.person==='lotte'&&state.promises.lotte?'<p class="promise-note">她还记得你约好的那杯黑啤。</p>':'')+
      (guest.person==='lotte'&&state.life.giftDays?.includes(state.day)?'<p class="small-note">你今天送过花。礼物是礼物，音乐只跟今晚兑现的留酒承诺有关。</p>':'')+
      `<button class="primary" data-action="pour" data-focus="pour" ${blocked||full?'disabled':''}>${full?'酒头正在忙':blocked?'请换可用批次、调整报价或取消预订单':'开始倒酒 · '+money(price)+' · E'}</button><p class="small-note">每次开始倒酒消耗选定批次的 1 杯。倒进绿色区域，收杯才有好口感。</p>`+
      `<button class="text-button" data-action="water" data-id="${esc(guest.id)}">${pour?'这杯不卖了，送水善后':'送杯水，婉拒这一单'}</button>`+nightPlan()+closeButton();
  }
  function nightPlan(){
    const notes=[];
    if(state.promises.lotte)notes.push(state.night.promiseKept?'留杯约定已兑现：Lotte · 黑啤':'留杯约定：Lotte · 黑啤');
    if(state.prepared.includes('coffee'))notes.push('午市帮工：Bram 今晚多等 10 秒，满意时多 €1。');
    if(state.life?.display){const bonus=R.flowerFit(state.life.display,'display')?6:3;notes.push(`窗边的花：今晚每位客人多等 ${bonus} 秒。`);}
    return `<div class="goal-strip"><span>今晚已收入 ${money(state.night.earned)}</span><span>满意 ${state.night.satisfied} 位</span></div>`+notes.map(n=>`<p class="small-note">${esc(n)}</p>`).join('')+contractPanel();
  }
  function closeButton(){return '<div class="board-bottom"><button class="text-button" data-action="close-night">提前打烊，看看今天的账 →</button></div>';}
  function renderPours(){
    $('pour-stations').innerHTML=state.phase==='night'?state.night.pours.map(p=>{const guest=state.night.orders.find(o=>o.id===p.customerId);return `<div class="pour-station"><span><strong>${esc(guest?.name||'这一杯')}</strong><small>${esc(R.BEERS[p.beer].short)} · ${money(p.price)}</small></span>${timingTrack('pour-'+p.customerId,R.pourWindow(state,guest))}<button data-action="serve" data-id="${esc(p.customerId)}" data-focus="tap-${esc(p.customerId)}" aria-label="为 ${esc(guest?.name)} 收杯">收杯 ↗</button></div>`;}).join(''):'';
  }
  function signature(){return JSON.stringify([state.phase,state.day,state.cash,state.actions,state.batches,state.friends,state.promises,state.upgrades,state.hops,state.music,state.brew,state.night?.orders.map(o=>[o.id,o.status]),state.night?.pours.map(p=>[p.customerId,p.beer,p.price,pourCue(state.night.orders.find(o=>o.id===p.customerId),p)]),state.night?.earned,state.night?.event,state.forage&&[state.forage.lane,state.forage.haul,state.forage.items.map(i=>i.status)],state.reports.length,state.life,state.stories]);}
  function updateMeters(){
    if(state.phase==='explore')return;
    if(inCity()){const note=$('city-route-note');if(note&&ui.cityPath.length){let total=0,prev=ui.city;for(const point of ui.cityPath){total+=Math.hypot(point.x-prev.x,point.y-prev.y);prev=point;}note.textContent=`沿虚线前往 · 约 ${Math.ceil(total/(ui.city.bike.mounted?C.BIKE_SPEED:C.WALK_SPEED))} 秒 · 途中可点其他地点改道`;}}
    if(state.phase==='brew'){const needle=$('brew-meter')?.querySelector('.needle');if(needle)needle.style.left=Math.min(.995,ui.brewElapsed/6)*100+'%';}
    if(state.phase==='night'){
      const left=Math.max(0,state.night.duration-state.night.elapsed),mm=Math.floor(left/60),ss=Math.floor(left%60);
      $('night-clock').textContent=`${ui.modal?'已暂停 · ':''}打烊前 ${mm}:${String(ss).padStart(2,'0')}`;
      R.customers(state).forEach(o=>{const seconds=Math.max(0,o.patience-(state.night.elapsed-o.arrival)),node=document.querySelector(`[data-patience="${CSS.escape(o.id)}"]`);if(node){node.querySelector('i').style.transform=`scaleX(${Math.min(1,seconds/o.patience)})`;node.classList.toggle('urgent',seconds<10);}const label=document.querySelector(`[data-patience-text="${CSS.escape(o.id)}"]`);if(label)label.textContent=Math.ceil(seconds)+'s';});
      state.night.pours.forEach(p=>{const progress=R.pourProgress(state,p),order=state.night.orders.find(o=>o.id===p.customerId),window=R.pourWindow(state,order),position=Math.min(.995,progress)*100+'%';const needle=$('pour-'+p.customerId)?.querySelector('.needle');if(needle)needle.style.left=position;if(p.customerId===ui.selected){const active=$('service-pour')?.querySelector('.needle');if(active)active.style.left=position;const button=$board.querySelector('[data-action="serve"]');if(button)button.textContent=serveLabel(order,p);}});
    }else if(state.phase==='forage'){
      $('night-clock').textContent=`${ui.modal?'已暂停 · ':''}靠岸前 ${Math.ceil(state.forage.duration-state.forage.elapsed)}s`;
      let catchable=null;
      state.forage.items.filter(i=>i.status==='floating').forEach(item=>{
        const progress=R.forageProgress(state,item),needle=$('flotsam-'+item.id)?.querySelector('.needle');
        if(needle)needle.style.left=Math.min(.995,progress)*100+'%';
        if(item.lane===state.forage.lane&&progress>=.5&&progress<=.9)catchable=item;
      });
      const button=$board.querySelector('[data-action="forage-catch"]');
      if(button)button.textContent=catchable?(catchable.kind==='junk'?'单车！捞它要付钱':'现在打捞！ · Space'):'打捞 · Space';
    }else $('night-clock').textContent=state.phase==='prep'?`剩余 ${state.actions} 次准备`:'';
  }
  function brewHit(){if(state.phase!=='brew')return;const position=ui.brewElapsed/6,score=Math.max(0,1-Math.abs(position-.72)/.55);dispatch({type:'brewHit',score});}
  function pourForSelected(){const guest=selectedCustomer(),batch=selectedBatch(guest),contract=guest&&R.trade.forGuest(state,guest.id);if(guest&&batch)dispatch({type:'pour',customerId:guest.id,beer:ui.beer,batchId:batch.id,price:contract?R.trade.terms(state,contract).price:R.BEERS[ui.beer].price+(ui.premium?4:0)});}
  function handleAction(button){
    if(button.disabled)return;
    const data=button.dataset;
    if(data.action==='map-retry'){map.retry?.();return;}
    if(data.action==='map-cancel'){map.controller?.abort();return;}
    if(data.action==='travel-cancel'){cancelTravel();return;}
    if(data.action==='menu'){showMainMenu();return;}
    if(data.action==='fullscreen'){toggleFullscreen();return;}
    if(data.action==='panel'){togglePanel();return;}
    if(ui.modal||!available())return;
    if(data.action==='travel-confirm'){confirmTravel();return;}
    if(data.action==='travel-board'){boardTravel();return;}
    if(ui.travel&&!['city-overview','city-street','city-notebook'].includes(data.action))return;
    switch(data.action){
      case 'garden-ask':if(state.phase==='prep'&&ui.cityMode==='place'&&ui.cityPlace==='flowers')dispatch({type:'gardenAsk'});break;
      case 'garden-follow':followCart();break;
      case 'story-day':if(state.phase==='prep'&&ui.cityMode==='place'&&R.stories.CAST[data.id]?.place===ui.cityPlace)dispatch({type:'storyDay',id:data.id,choice:data.choice});break;
      case 'contract':dispatch({type:'contract',id:data.id,choice:data.choice,batchId:data.batch});break;
      case 'batch':ui.batchId=data.batch;render();break;
      case 'journey-start':if(state.phase==='prep'&&ui.cityMode==='place'&&ui.cityPlace==='flowers'&&C.near(ui.city)?.id==='flowers'&&nearBike())dispatch({type:'journeyStart',kind:data.kind});break;
      case 'journey':{let value=data.value;if(value==='true')value=true;if(value==='false')value=false;if(data.verb==='dash')value=journey.direction();journey.do(data.verb,value);break;}
      case 'journey-return':dispatch({type:'journeyReturn'});break;
      case 'journey-debt':dispatch({type:'journeyDebt'});break;
      case 'expedition-launch':chooseExpedition();break;
      case 'exp-command':backstage.perform(data.verb);break;
      case 'start':{const n=Number($('seed-input')?.value);if(!Number.isInteger(n)||n<1||n>2147483647){notify('顾客安排请输入 1 到 2147483647 的整数。',true);return;}state=R.createGame(n);dispatch({type:'start'});break;}
      case 'city-travel':travelTo(data.place);break;
      case 'city-district':travelToDistrict(data.district);break;
      case 'city-bike':if(inCity()&&!state.life.arrangement){cancelRoutes();const carrying=ui.city.bike.mounted||ui.city.bike.pushing;ui.city=C.toggleBike(ui.city);if(ui.cityMode==='place')useDistrictView();ui.cityMode='map';notify(ui.city.bike.pushing?'推着车过桥，到宽路上继续骑。':ui.city.bike.mounted?'骑上车了。宽桥直接过，窄桥自动推车。':carrying?'车停好了。回来按 B 就能带走。':'先靠近自行车。');save();render();}break;
      case 'city-bike-find':travelTo(null,ui.city.bike);break;
      case 'city-notebook':ui.notebook=!ui.notebook;render();break;
      case 'flower-start':dispatch({type:'flowerStart'});break;
      case 'flower-pick':dispatch({type:'flowerPick',stem:Number(data.stem)});break;
      case 'flower-wrap':dispatch({type:'flowerWrap',wrap:data.wrap});break;
      case 'flower-finish':dispatch({type:'flowerFinish'});break;
      case 'flower-cancel':dispatch({type:'flowerCancel'});break;
      case 'flower-store':if(nearBike())dispatch({type:'flowerStore',stored:!state.life.bouquet.stored});else notify('先走回停放自行车的位置。',true);break;
      case 'flower-use':if(ui.cityMode==='place'&&C.near(ui.city)?.id===(data.target==='display'?'pub':'lotte'))dispatch({type:'flowerUse',target:data.target});break;
      case 'city-map':if(state.life.arrangement)return;ui.cityMode='map';useDistrictView();ui.cityKeys.clear();setPanel(false);render();break;
      case 'city-overview':ui.cityMode='map';ui.cityCamera='city';ui.cityKeys.clear();render();break;
      case 'city-street':ui.cityMode='map';useDistrictView();ui.cityKeys.clear();render();break;
      case 'street-hint-close':ui.hintDismissed=true;render();break;
      case 'tutorial-dismiss':ui.tutorialSeen=true;save();render();break;
      case 'city-enter':enterCityPlace();break;
      case 'city-zoom':ui.cityZoom=ui.cityZoom===1?2:1;renderCityToolbar();break;
      case 'city-stop':cancelRoutes();render();save();break;
      case 'brew':dispatch({type:'prepare',kind:'brew',beer:data.beer});break;
      case 'scout':if(inCity()&&ui.cityMode==='place'&&ui.cityPlace===data.place)dispatch({type:'scout',place:data.place});break;
      case 'prepare':dispatch({type:'prepare',kind:data.kind});break;
      case 'market-errand':
        if(state.phase==='prep'&&ui.cityMode==='place'&&ui.cityPlace==='market')dispatch({type:'marketErrand'});
        else notify('要白天亲自到超市，才能兑现这张回执。',true);
        break;
      case 'brew-hit':brewHit();break;
      case 'forage-move':dispatch({type:'forageMove',direction:Number(data.direction)});break;
      case 'forage-catch':dispatch({type:'forageCatch'});break;
      case 'dock':dispatch({type:'dock'});break;
      case 'cancel-brew':modal('这桶酒已经开始酿了','确定放弃这一批？','<p>€12 和这次准备机会已经花掉，放弃后不会有酒入库。</p>',[{label:'接着酿'},{label:'放弃这批酒',secondary:true,run:()=>dispatch({type:'cancelBrew'})}]);break;
      case 'open':if(state.actions>0)modal('天还没黑','现在就开始营业？',`<p>你还有 ${state.actions} 次准备机会。现在开门，这些机会不会留到明天。</p>`,[{label:'回去再准备一下'},{label:'现在开门',secondary:true,run:()=>dispatch({type:'open'})}]);else dispatch({type:'open'});break;
      case 'select':ui.selected=data.id;ui.beer=selectedCustomer()?.beer||'blond';ui.premium=false;ui.batchId=null;render();break;
      case 'beer':ui.beer=data.beer;ui.batchId=null;render();break;
      case 'price':ui.premium=data.premium==='true';render();break;
      case 'pour':pourForSelected();break;
      case 'serve':dispatch({type:'serve',customerId:data.id});break;
      case 'water':dispatch({type:'water',customerId:data.id});break;
      case 'close-night':modal('EARLY CLOSE','今晚就到这里？','<p>还在等候、以及尚未到店的客人，会错过这晚营业。答应 Lotte 的酒也要记得。</p>',[{label:'继续招待客人'},{label:'提前打烊',secondary:true,run:()=>dispatch({type:'close'})}]);break;
      case 'upgrade':dispatch({type:'upgrade',id:data.upgrade});break;
      case 'next':dispatch({type:'next'});break;
      case 'finish':dispatch({type:'finish'});break;
      case 'replay':restart(state.seed);break;
      case 'new-seed':restart(1+Math.floor(Math.random()*2147483646));break;
    }
  }
  document.addEventListener('click',e=>{
    const modalButton=e.target.closest('[data-modal-action]');
    if(modalButton&&ui.modal&&!modalButton.disabled){const callback=ui.modal.buttons[Number(modalButton.dataset.modalAction)].run;closeModal();if(callback)callback();syncEvent();return;}
    const button=e.target.closest('button[data-action]');if(button)handleAction(button);
  });
  $('help-button').addEventListener('click',showHelp);
  $('pause-button').addEventListener('click',()=>pause());
  $('sound-button').addEventListener('click',()=>{ui.sound=!ui.sound;save();render();if(ui.sound)sound();});
  document.addEventListener('keydown',e=>{
    if(ui.modal){
      if(e.key==='Escape'){e.preventDefault();if(ui.modal.kind==='event'||ui.modal.kind==='boot')return;if(['travel','boarding'].includes(ui.modal.kind)){cancelTravel();return;}if(ui.modal.kind==='loadout'){closeModal();return;}const callback=ui.modal.buttons[0].run;closeModal();if(callback)callback();syncEvent();}
      if(e.key==='Tab'){const selector=ui.modal.kind==='loadout'?'button:not(:disabled),a,input,summary':'button:not(:disabled),a,input';const controls=[...$('overlay').querySelectorAll(selector)],first=controls[0],last=controls[controls.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
      return;
    }
    if(!available())return;
    if(e.target.matches('input,textarea,select')){if(e.key==='Enter'&&e.target.id==='seed-input'){e.preventDefault();handleAction($board.querySelector('[data-action="start"]'));}return;}
    const key=e.key.toLowerCase();
    if(journey.key(e))return;
    if(backstage.key(e))return;
    if(inCity()&&!state.life.arrangement&&ui.cityMode==='map'&&['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright'].includes(key)){e.preventDefault();if(ui.travel)return;const returnToLocal=ui.cityCamera==='city',canceledRoute=ui.cityPath.length>0||ui.cityTarget!==null||ui.routePending,held=[...ui.cityKeys];if(returnToLocal)useDistrictView();cancelRoutes();held.forEach(k=>ui.cityKeys.add(k));ui.cityKeys.add(key);if(canceledRoute||returnToLocal)render();return;}
    if(e.repeat)return;
    if(key==='o'){e.preventDefault();togglePanel();return;}
    if(key==='p'||key==='escape'){e.preventDefault();pause();return;}
    if(key==='h'){e.preventDefault();showHelp();return;}
    if(inCity()&&!state.life.arrangement){if(key==='b'){e.preventDefault();handleAction({dataset:{action:'city-bike'}});return;}if(key==='m'){e.preventDefault();if(ui.cityMode==='place'){ui.cityMode='map';useDistrictView();}else if(ui.cityCamera==='street')ui.cityCamera='city';else useDistrictView();render();return;}if(key==='e'&&ui.cityMode==='map'){e.preventDefault();enterCityPlace();return;}}
    if(state.phase==='brew'&&key===' '){e.preventDefault();brewHit();return;}
    if(state.phase==='forage'){
      if(['a','d','arrowleft','arrowright'].includes(key)){e.preventDefault();dispatch({type:'forageMove',direction:['a','arrowleft'].includes(key)?-1:1});return;}
      if(key===' '){e.preventDefault();dispatch({type:'forageCatch'});return;}
    }
    if(state.phase==='night'){
      if(['1','2','3'].includes(key)){e.preventDefault();const guest=R.customers(state)[Number(key)-1];if(guest){ui.selected=guest.id;ui.beer=guest.beer;ui.premium=false;render();}return;}
      if(key==='e'){e.preventDefault();pourForSelected();return;}
      if(key===' '){e.preventDefault();const pour=selectedPour()||state.night.pours[0];if(pour)dispatch({type:'serve',customerId:pour.customerId});return;}
    }
  });
  document.addEventListener('keyup',e=>ui.cityKeys.delete(e.key.toLowerCase()));
  window.addEventListener('blur',()=>ui.cityKeys.clear());
  $('pub-canvas').addEventListener('click',e=>{
    if(!available()||!inCity()||ui.cityMode!=='map'||ui.modal||ui.travel||state.life.arrangement)return;
    const hit=districtScene.hitTest(e.clientX,e.clientY);
    if(hit?.type==='place'){
      const places=C.PLACES,venue=places[hit.id]||Object.values(places).find(p=>p.anchorId===hit.id);
      if(venue)travelTo(venue.id);
      else if(hit.id==='flowerCart'){if(state.phase!=='prep')notify('搬花车白天才出发。');else if(gardenActive())followCart();else travelTo(null,C.FLOWER_CART);}
      else if(hit.id==='garden'){if(state.phase!=='prep')notify('温室日间侧门白天开放。');else travelTo('garden');}
      else{const marker=map.session.overview.markers.find(p=>p.id===hit.id);if(marker)travelTo(null,marker);}
      return;
    }
    if(hit?.type==='district'){travelToDistrict(hit.id);return;}
    if(ui.cityCamera!=='city'){const point=districtScene.screenToWorld(e.clientX,e.clientY);if(point)travelTo(null,point);}
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden){ui.cityKeys.clear();backstage.clear();journey.clear();save();if(['night','brew','forage','explore','journey'].includes(state.phase)||inCity()&&(ui.cityPath.length||ui.routePending||ui.cartRoutePending||ui.travel))pause('你离开了一会儿，游戏已自动暂停。');}ui.lastFrame=performance.now();});
  window.addEventListener('pagehide',save);
  function frame(now){
    const seconds=Math.min(.1,Math.max(0,(now-ui.cityFrame)/1000));ui.cityFrame=now;
    if(available()){
      if(inCity()&&!clocksPaused()&&(ui.cityMode==='map'||ui.travel))stepCity(seconds);
      drawScene(now,seconds);updateMeters();
    }
    requestAnimationFrame(frame);
  }
  setInterval(()=>{
    const now=performance.now(),seconds=Math.min(1,Math.max(0,(now-ui.lastFrame)/1000));ui.lastFrame=now;
    if(clocksPaused())return;
    if(state.phase==='brew'){ui.brewElapsed+=seconds;if(ui.brewElapsed>=6)dispatch({type:'brewHit',score:0});}
    else if(state.phase==='night'||state.phase==='forage'){
      const before=state.phase;const result=R.act(state,{type:state.phase==='forage'?'forageTick':'tick',seconds});
      if(result.ok){state=result.state;if(before!==state.phase){if(state.phase==='summary')queueReturn('pub','map');save();notify(before==='forage'?state.lastMessage:'营业结束。看看今天的账，也看看谁记住了你。');sound('good');}if(signature()!==ui.signature)render();}
    }
    syncEvent();
    if(now-ui.lastSave>5000&&state.phase!=='welcome'){save();ui.lastSave=now;}
  },100);
  window.ReopeningEntry={ready:()=>map.promise,diagnostics:()=>JSON.parse(JSON.stringify({game:state,city:ui.city,loading:map.loading,error:map.error,available:available(),paused:clocksPaused(),pendingReturn:map.pendingReturn,routePending:ui.routePending,cartRoutePending:ui.cartRoutePending,route:ui.cityPath,routeTarget:ui.cityTarget,travel:ui.travel,mapMode:ui.cityCamera==='city'?'overview':'local',reactions:liveReactions(),scene:districtScene.diagnostics()}))};
  startMap();requestAnimationFrame(frame);
})();
