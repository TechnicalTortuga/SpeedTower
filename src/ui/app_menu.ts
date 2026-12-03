import { CAMPAIGN_SEEDS, ENDLESS_THEMES, isSynthwaveSeed, type EndlessResult, type RunSpec } from '../run/modes';
import { parseSeed, randomSeed } from '../run/seeds';
import type { GameAudio } from '../run/audio';
import type { RunStorage } from '../run/storage';
import { button, create } from './dom';
import { formatEventMessage, formatTime } from './hud';
import { formatHeight } from './format_height';

export class AppMenu {
  private readonly root: HTMLElement;
  private back: (()=>void)|null=null;
  constructor(parent: HTMLElement, private readonly audio: GameAudio, private readonly start: (spec: RunSpec) => void, private readonly storage?:RunStorage) {
    this.root = create(parent,'main');
    this.root.className='app-menu';this.root.setAttribute('aria-label','SpeedTower title menu');
    this.root.addEventListener('keydown',this.navigate);
    this.home();
  }
  private navigate=(event:KeyboardEvent):void=>{
    if(event.key==='Escape' && this.back){event.preventDefault();event.stopPropagation();this.back();return;}
    if(event.target instanceof HTMLInputElement)return;
    if(event.key==='Enter' && event.target instanceof HTMLButtonElement){
      event.preventDefault();event.stopPropagation();event.target.click();return;
    }
    if(event.key!=='ArrowDown' && event.key!=='ArrowUp')return;
    const buttons=[...this.root.querySelectorAll<HTMLButtonElement>('button:not([disabled])')];
    if(!buttons.length)return;
    event.preventDefault();event.stopPropagation();
    const index=buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next=event.key==='ArrowDown'?(index+1)%buttons.length:(index<=0?buttons.length-1:index-1);
    buttons[next]?.focus();
  };
  private panel(screen:string,title:string,subtitle='',back:(()=>void)|null=null):HTMLElement {
    this.root.hidden=false;this.root.dataset.screen=screen;this.back=back;this.root.replaceChildren();
    const panel=create(this.root,'section');panel.className='app-panel';
    if(screen==='home'){
      const h=create(panel,'h1');h.setAttribute('aria-label','SpeedTower');
      create(h,'span','SPEED');create(h,'span','TOWER');
    }else{
      create(panel,'p','SPEEDTOWER').className='app-kicker';
      create(panel,'h1',title);
    }
    if(subtitle)create(panel,'p',subtitle).className='app-subtitle';
    const nav=create(panel,'div');nav.className='app-actions';
    queueMicrotask(()=>{if(!this.root.hidden)nav.querySelector('button')?.focus({preventScroll:true});});
    return nav;
  }
  private action(parent:HTMLElement,label:string,action:()=>void,description?:string):HTMLButtonElement{
    const btn=button(parent,label,()=>{this.audio.cue('click');action()});
    btn.className='app-action';
    if(description){const desc=create(btn,'span',description);desc.className='app-action-description';}
    return btn;
  }
  home():void{
    const panel=this.panel('home','SPEEDTOWER');
    this.action(panel,'Play',()=>this.play());
    this.action(panel,'Options',()=>this.options());
  }
  private play():void{
    const panel=this.panel('play','PLAY','',()=>this.home());
    this.action(panel,'Finite Towers',()=>this.seeds());
    this.action(panel,'Endless Climb',()=>this.endless());
    this.action(panel,'Back',()=>this.home()).classList.add('app-back');
  }
  private endless():void{
    const panel=this.panel('endless','ENDLESS CLIMB','Choose an environment',()=>this.play());
    for(const entry of ENDLESS_THEMES){
      const best=this.storage?.bestHeight(entry.theme)??0;
      const b=this.action(panel,entry.name,()=>this.start({mode:'endless',theme:entry.theme,seed:randomSeed()}),
        entry.description+'  /  Best:\u00a0'+formatHeight(best));
      if(entry.theme==='synthwave')b.classList.add('app-synthwave');
      if(entry.theme==='lava')b.classList.add('app-lava');
    }
    this.action(panel,'Back',()=>this.play()).classList.add('app-back');
  }
  endlessResults(result:EndlessResult):void{
    const panel=this.panel('endless-results',result.newBest?'NEW HEIGHT RECORD':'RUN ENDED','',()=>this.endless());
    create(panel,'p',formatEventMessage(result.reason)).className='app-result-cause';
    const scores=create(panel,'dl');scores.className='app-result-scores';
    for(const [label,value] of [['Height',result.height],['Best',result.best]] as const){
      const score=create(scores,'div');
      create(score,'dt',label);create(score,'dd',formatHeight(value));
    }
    this.action(panel,'Retry seed',()=>this.start({mode:'endless',theme:result.theme,seed:result.seed}));
    this.action(panel,'New tower',()=>this.start({mode:'endless',theme:result.theme,seed:randomSeed()}));
    this.action(panel,'Select environment',()=>this.endless());
    this.action(panel,'Main menu',()=>this.home()).classList.add('app-back');
  }
  private seeds():void{
    const panel=this.panel('seeds','SELECT TOWER','',()=>this.play());
    for(const level of CAMPAIGN_SEEDS){
      const neon=isSynthwaveSeed(level.seed);
      const choice=this.action(panel,level.name,()=>this.start({mode:'finite',seed:level.seed}),
        neon?'Synthwave / '+level.seed:String(level.seed));
      if(neon)choice.classList.add('app-synthwave');
    }
    const form=create(panel,'form');form.className='app-seed-form';
    const input=create(form,'input');input.placeholder='Custom seed';input.inputMode='numeric';
    input.setAttribute('aria-label','Custom seed');
    create(form,'button','Play seed').type='submit';
    const error=create(panel,'p');error.className='app-error';error.setAttribute('role','alert');
    form.addEventListener('submit',event=>{
      event.preventDefault();
      try{this.start({mode:'finite',seed:parseSeed(input.value)});}
      catch(failure){error.textContent=String((failure as Error).message);}
    });
    this.action(panel,'Back',()=>this.play()).classList.add('app-back');
  }
  private options():void{
    const panel=this.panel('options','OPTIONS','Audio',()=>this.home());
    const channels = [['Music','music'], ['Fanfares','fanfare'], ['Sound effects','effects']] as const;
    for (const [label, channel] of channels) {
      const row=create(panel,'label',label);row.className='app-audio-row';
      const slider=create(row,'input');slider.type='range';slider.min='0';slider.max='100';
      slider.value=String(Math.round(this.audio.options[channel]*100));slider.setAttribute('aria-label',label+' volume');
      const readout=create(row,'span',slider.value+'%');
      slider.addEventListener('input',()=>{
        readout.textContent=slider.value+'%';this.audio.set({...this.audio.options,[channel]:Number(slider.value)/100});
      });
      if(channel==='effects')slider.addEventListener('change',()=>this.audio.cue('click'));
    }
    const mute=create(panel,'label','Mute audio');mute.className='app-audio-row';
    const checkbox=create(mute,'input');checkbox.type='checkbox';checkbox.checked=this.audio.options.muted;
    checkbox.addEventListener('change',()=>this.audio.set({...this.audio.options,muted:checkbox.checked}));
    const previews=create(panel,'div');previews.className='app-audio-previews';
    button(previews,'Test fanfare',()=>this.audio.fanfare('success'));
    button(previews,'Test effects',()=>this.audio.cue('boost'));
    this.action(panel,'Back',()=>this.home()).classList.add('app-back');
  }
  results(spec:RunSpec,milliseconds:number,actualSeed:number):void{
    const panel=this.panel('results','SUMMIT REACHED','',()=>this.home());
    create(panel,'p','Tower Seed '+actualSeed).className='app-result-seed';
    create(panel,'p',formatTime(milliseconds)).className='app-result-time';
    this.action(panel,'Retry tower',()=>this.start({...spec,seed:actualSeed}));
    this.action(panel,'Select tower',()=>this.seeds());
    this.action(panel,'Main menu',()=>this.home()).classList.add('app-back');
  }
  hide():void{this.root.hidden=true;this.back=null;}
  dispose():void{this.root.removeEventListener('keydown',this.navigate);this.root.remove();}
}
