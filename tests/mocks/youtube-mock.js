
window.YT={PlayerState:{ENDED:0,PLAYING:1,PAUSED:2},Player:function(el,o){
  const self=this; let st=-1,t0=0,tpause=0,vid='',vol=100; const D=3;
  const fire=s=>{st=s; o.events.onStateChange&&o.events.onStateChange({data:s});};
  this.loadVideoById=id=>{vid=id; window.__ytLoaded=(window.__ytLoaded||[]).concat(id); if(id.startsWith('BLOCKED')){ st=-1; setTimeout(()=>o.events.onError({data:150}),200); return;} t0=Date.now(); fire(1);
    clearTimeout(self.tm); self.tm=setTimeout(function chk(){ if(st===1&&(Date.now()-t0)/1000>=D){fire(0)} else self.tm=setTimeout(chk,200)},200)};
  this.playVideo=()=>{ if(st===2){t0=Date.now()-tpause*1000} fire(1)}; this.pauseVideo=()=>{tpause=(Date.now()-t0)/1000; fire(2)};
  this.stopVideo=()=>{st=5}; this.seekTo=s=>{t0=Date.now()-s*1000};
  this.setVolume=v=>{vol=v;window.__ytVol=v}; this.getPlayerState=()=>st;
  this.getCurrentTime=()=>st===1?Math.min(D,(Date.now()-t0)/1000):tpause; this.getDuration=()=>vid?D:0; this.getVideoData=()=>({title:'Vídeo '+vid});
  setTimeout(()=>o.events.onReady(),50);
}};
setTimeout(()=>window.onYouTubeIframeAPIReady&&window.onYouTubeIframeAPIReady(),30);
